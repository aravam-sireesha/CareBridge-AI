"""Direct UPI donations with explicit human reconciliation; no bank/provider status is inferred.

Money flows directly from the donor's bank account to the admin-approved organization's
authorized UPI-linked bank account. CareBridge does not collect, hold, or distribute funds.
"""
from __future__ import annotations

import base64
import binascii
import os
import re
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..dependencies import get_current_user
from ..services import audit, direct_upi, ratelimit, storage


router = APIRouter(prefix="/payments/upi", tags=["direct-upi"])
_REFERENCE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{5,63}$")


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class UpiSettingBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    upi_id: str = Field(min_length=3, max_length=256)
    organization_display_name: str = Field(min_length=2, max_length=200)

    @field_validator("upi_id")
    @classmethod
    def validate_upi_id(cls, value: str) -> str:
        value = value.strip()
        if not direct_upi.valid_upi_id(value):
            raise ValueError("Enter a valid UPI ID, such as organization@bank.")
        return value

    @field_validator("organization_display_name")
    @classmethod
    def validate_display_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Enter the organization display name shown to donors.")
        return cleaned


class UpiQrUploadBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filename: str = Field(min_length=1, max_length=200)
    content_type: str = Field(min_length=3, max_length=80)
    data_base64: str = Field(min_length=8, max_length=4_000_000)


class UpiReviewBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["approved", "rejected", "inactive"]
    note: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def require_rejection_reason(self):
        if self.decision in ("rejected", "inactive") and not (self.note or "").strip():
            raise ValueError("A reason is required when rejecting or deactivating UPI details.")
        return self


class UpiDonationBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    organization_id: int = Field(ge=1)
    need_id: Optional[int] = Field(default=None, ge=1)
    amount_rupees: float = Field(gt=0)
    purpose: Optional[str] = Field(default=None, max_length=120)
    idempotency_key: str = Field(min_length=8, max_length=80)

    @field_validator("purpose")
    @classmethod
    def clean_purpose(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = " ".join(value.split())
        return cleaned or None


class UpiReferenceBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transaction_reference: str = Field(min_length=6, max_length=64)
    payment_date: Optional[date] = None
    amount_rupees: Optional[float] = Field(default=None, gt=0)
    donor_remarks: Optional[str] = Field(default=None, max_length=500)

    @field_validator("transaction_reference")
    @classmethod
    def validate_reference(cls, value: str) -> str:
        normalized = value.strip().upper()
        if not _REFERENCE.fullmatch(normalized):
            raise ValueError("Enter the UPI transaction reference / UTR shown by your payment app.")
        return normalized

    @field_validator("payment_date")
    @classmethod
    def reject_future_date(cls, value: Optional[date]) -> Optional[date]:
        if value is not None and value > datetime.now(timezone.utc).date():
            raise ValueError("Payment date cannot be in the future.")
        return value

    @field_validator("donor_remarks")
    @classmethod
    def clean_remarks(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UpiReconcileBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["verified", "rejected", "failed"]
    reconciliation_note: str = Field(min_length=3, max_length=500)

    @field_validator("reconciliation_note")
    @classmethod
    def clean_note(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Enter verification remarks based on authorized bank or merchant records.")
        return cleaned


class AllocationBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount_paise: int = Field(gt=0)
    need_id: Optional[int] = Field(default=None, ge=1)
    outcome: str = Field(min_length=3, max_length=2000)

    @field_validator("outcome")
    @classmethod
    def clean_outcome(cls, value: str) -> str:
        return value.strip()


def _organization_user(user: dict) -> int:
    if user.get("role") != "organization" or not user.get("organization_id"):
        raise HTTPException(status_code=403, detail="Organization access required.")
    return int(user["organization_id"])


def _record_donation_audit(
    db: Session,
    donation_id: int,
    actor: dict | None,
    previous_status: Optional[str],
    new_status: str,
    action: str,
    remarks: Optional[str] = None,
    extra_detail: Optional[dict] = None,
) -> None:
    """Append to both structured DonationAuditLog and platform-wide AuditLog."""
    db.add(
        models.DonationAuditLog(
            donation_id=donation_id,
            actor_id=(actor or {}).get("id"),
            actor_role=(actor or {}).get("role"),
            previous_status=previous_status,
            new_status=new_status,
            action=action,
            remarks=(remarks or "")[:500] or None,
        )
    )
    detail = {
        "previous_status": previous_status,
        "new_status": new_status,
        **(extra_detail or {}),
    }
    if remarks:
        detail["remarks"] = remarks[:500]
    audit.record(db, actor, action, "upi_donation", donation_id, detail)


def _display_name(setting: models.OrganizationUpiSetting, organization: Optional[models.Organization]) -> str:
    return (
        (setting.organization_display_name or "").strip()
        or (organization.name if organization else "")
        or "CareBridge Organization"
    )


def _setting_view(
    setting: models.OrganizationUpiSetting,
    organization: Optional[models.Organization] = None,
    *,
    include_qr: bool = True,
    qr_endpoint_prefix: str = "/payments/upi/settings/qr-image",
) -> dict:
    display_name = _display_name(setting, organization)
    has_qr = bool(setting.qr_image_path)
    result = {
        "id": setting.id,
        "organization_id": setting.organization_id,
        "upi_id": setting.upi_id,
        "organization_display_name": display_name,
        "status": setting.status,
        "has_qr_image": has_qr,
        "qr_image_url": qr_endpoint_prefix if has_qr else None,
        "submitted_at": setting.submitted_at.isoformat() if setting.submitted_at else None,
        "submitted_by": setting.submitted_by,
        "reviewed_by": setting.reviewed_by,
        "reviewed_at": setting.reviewed_at.isoformat() if setting.reviewed_at else None,
        "review_note": setting.review_note,
    }
    if organization is not None:
        result["organization_name"] = organization.name
        result["organization_verified"] = bool(organization.verified and organization.verification_status == "verified")
    if include_qr:
        uri = direct_upi.payment_uri(setting.upi_id, display_name, None, "")
        result["upi_uri"] = uri
        result["qr_svg_data_uri"] = direct_upi.qr_svg_data_uri(uri)
    return result


def _donation_view(
    donation: models.DirectUpiDonation,
    organization: Optional[models.Organization] = None,
    *,
    need: Optional[models.Need] = None,
    donor_email: Optional[str] = None,
    donor_name: Optional[str] = None,
    verified_by_email: Optional[str] = None,
    include_reference: bool = True,
    viewer_role: str = "donor",
) -> dict:
    display_name = (
        (donation.organization_display_name or "").strip()
        or (organization.name if organization else None)
    )
    return {
        "id": donation.id,
        "receipt": donation.receipt,
        "donation_reference": donation.receipt,
        "user_id": donation.user_id,
        "donor_name": donor_name or donor_email,
        "donor_email": donor_email,
        "organization_id": donation.organization_id,
        "organization_name": organization.name if organization else None,
        "organization_display_name": display_name,
        "need_id": donation.need_id,
        "need_title": (need.title or need.category) if need else None,
        "purpose": donation.purpose,
        "amount_paise": donation.amount_paise,
        "currency": donation.currency,
        "payment_method": "direct_upi",
        "status": donation.status,
        "payment_status": direct_upi.canonical_status(donation.status),
        "upi_id": donation.upi_id if (donation.status == "pending" or viewer_role in ("admin", "organization")) else None,
        "transaction_reference": donation.transaction_reference if include_reference else None,
        "upi_transaction_reference": donation.transaction_reference if include_reference else None,
        "payment_date": donation.payment_date.isoformat() if donation.payment_date else None,
        "donor_remarks": donation.donor_remarks,
        "submitted_at": donation.submitted_at.isoformat() if donation.submitted_at else None,
        "reviewed_by": donation.reviewed_by,
        "verified_by": donation.reviewed_by if donation.status == "verified" else None,
        "verified_by_email": verified_by_email,
        "reviewed_at": donation.reviewed_at.isoformat() if donation.reviewed_at else None,
        "verified_at": donation.reviewed_at.isoformat() if donation.status == "verified" and donation.reviewed_at else None,
        "verification_note": donation.verification_note,
        "verification_mode": donation.verification_mode or "manual",
        "provider_transaction_id": donation.provider_transaction_id,
        "created_at": donation.created_at.isoformat() if donation.created_at else None,
        "updated_at": donation.updated_at.isoformat() if donation.updated_at else None,
    }


def _build_qr_payload(donation: models.DirectUpiDonation, organization: Optional[models.Organization]) -> dict:
    display_name = (
        (donation.organization_display_name or "").strip()
        or (organization.name if organization else "CareBridge")
    )
    uri = direct_upi.payment_uri(
        donation.upi_id,
        display_name,
        donation.amount_paise,
        donation.receipt,
        purpose=donation.purpose,
    )
    if not direct_upi.validate_payment_uri(uri, require_amount=True):
        raise HTTPException(status_code=500, detail="Could not construct a valid UPI payment URI.")
    return {
        "upi_id": donation.upi_id,
        "organization_display_name": display_name,
        "upi_uri": uri,
        "qr_svg_data_uri": direct_upi.qr_svg_data_uri(uri),
    }


def _get_donation(db: Session, donation_id: int, user: dict, *, lock: bool = False) -> models.DirectUpiDonation:
    query = db.query(models.DirectUpiDonation).filter(models.DirectUpiDonation.id == donation_id)
    if lock:
        query = query.with_for_update()
    donation = query.first()
    if donation is None:
        raise HTTPException(status_code=404, detail="Donation not found.")
    if user["role"] == "donor" and donation.user_id != user["id"]:
        raise HTTPException(status_code=404, detail="Donation not found.")
    if user["role"] == "organization" and donation.organization_id != user.get("organization_id"):
        raise HTTPException(status_code=404, detail="Donation not found.")
    if user["role"] not in ("donor", "organization", "admin"):
        raise HTTPException(status_code=403, detail="Donation access is not available for this role.")
    return donation


def _qr_image_response(setting: models.OrganizationUpiSetting) -> Response:
    data = direct_upi.load_qr_image(setting.qr_image_path)
    if data is None:
        raise HTTPException(status_code=404, detail="Uploaded QR image not found.")
    return Response(
        content=data,
        media_type=setting.qr_image_content_type or "image/png",
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=300",
            "Content-Disposition": 'inline; filename="upi-qr"',
        },
    )


def _users_info_map(db: Session, rows: list[models.DirectUpiDonation]) -> tuple[dict[int, str], dict[int, str]]:
    """Return (emails_by_user_id, donor_names_by_user_id) for donors and reviewers referenced in rows."""
    user_ids = {r.user_id for r in rows if r.user_id} | {r.reviewed_by for r in rows if r.reviewed_by}
    if not user_ids:
        return {}, {}
    users = db.query(models.User).filter(models.User.id.in_(user_ids)).all()
    emails = {u.id: u.email for u in users}
    donor_ids = {u.donor_id for u in users if u.donor_id}
    donor_by_id = {
        d.id: d.name for d in db.query(models.Donor).filter(models.Donor.id.in_(donor_ids)).all()
    } if donor_ids else {}
    names = {u.id: (donor_by_id.get(u.donor_id) or u.email) for u in users}
    return emails, names


def _needs_map(db: Session, rows: list[models.DirectUpiDonation]) -> dict[int, models.Need]:
    need_ids = {row.need_id for row in rows if row.need_id}
    if not need_ids:
        return {}
    return {n.id: n for n in db.query(models.Need).filter(models.Need.id.in_(need_ids)).all()}


def _orgs_map(db: Session, rows: list[models.DirectUpiDonation]) -> dict[int, models.Organization]:
    org_ids = {row.organization_id for row in rows if row.organization_id}
    if not org_ids:
        return {}
    return {o.id: o for o in db.query(models.Organization).filter(models.Organization.id.in_(org_ids)).all()}


def _has_approved_qr(db: Session, org_id: int) -> bool:
    row = db.query(models.OrganizationUpiSetting.qr_image_path).filter_by(
        organization_id=org_id, status="approved"
    ).first()
    return bool(row and row[0])


# ---------------------------------------------------------------------------
# Organization UPI registration & QR image upload
# ---------------------------------------------------------------------------
@router.get("/settings")
def get_organization_upi_settings(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    organization_id = _organization_user(user)
    setting = db.query(models.OrganizationUpiSetting).filter_by(organization_id=organization_id).first()
    if setting is None:
        return {"status": "not_submitted"}
    organization = db.get(models.Organization, organization_id)
    return _setting_view(setting, organization, include_qr=True)


@router.put("/settings", dependencies=[Depends(ratelimit.rate_limit("upi_settings", 10, 3600))])
def submit_organization_upi_settings(body: UpiSettingBody, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    organization_id = _organization_user(user)
    organization = db.get(models.Organization, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="Organization not found.")
    setting = db.query(models.OrganizationUpiSetting).filter_by(organization_id=organization_id).with_for_update().first()
    previous_upi = setting.upi_id if setting else None
    previous_status = setting.status if setting else None
    if setting is None:
        setting = models.OrganizationUpiSetting(
            organization_id=organization_id,
            submitted_by=user["id"],
            upi_id=body.upi_id,
            organization_display_name=body.organization_display_name,
            status="pending",
        )
        db.add(setting)
    else:
        setting.upi_id = body.upi_id
        setting.organization_display_name = body.organization_display_name
        setting.status = "pending"
        setting.submitted_by = user["id"]
        setting.submitted_at = _now()
        setting.reviewed_by = None
        setting.reviewed_at = None
        setting.review_note = None
        setting.updated_at = _now()
    db.flush()
    audit.record(
        db,
        user,
        "upi.settings_submitted",
        "upi_settings",
        setting.id,
        {
            "organization_id": organization_id,
            "previous_status": previous_status,
            "new_status": "pending",
            "upi_changed": previous_upi != body.upi_id,
            "display_name": body.organization_display_name,
        },
    )
    db.commit()
    db.refresh(setting)
    return _setting_view(setting, organization, include_qr=True)


@router.post("/settings/qr-image", dependencies=[Depends(ratelimit.rate_limit("upi_qr_upload", 10, 3600))])
def upload_organization_upi_qr_image(
    body: UpiQrUploadBody,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_user(user)
    setting = db.query(models.OrganizationUpiSetting).filter_by(organization_id=organization_id).with_for_update().first()
    if setting is None:
        raise HTTPException(
            status_code=409,
            detail="Submit your UPI ID and organization display name before uploading an official QR image.",
        )
    try:
        raw = base64.b64decode(body.data_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=422, detail="The QR image file could not be read.") from None
    try:
        rel_key, ctype = direct_upi.save_qr_image(organization_id, body.filename, body.content_type, raw)
    except storage.UploadError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    old_key = setting.qr_image_path
    previous_status = setting.status
    setting.qr_image_path = rel_key
    setting.qr_image_content_type = ctype
    setting.status = "pending"
    setting.reviewed_by = None
    setting.reviewed_at = None
    setting.review_note = None
    setting.updated_at = _now()
    audit.record(
        db,
        user,
        "upi.qr_image_uploaded",
        "upi_settings",
        setting.id,
        {"organization_id": organization_id, "content_type": ctype, "previous_status": previous_status, "new_status": "pending"},
    )
    db.commit()
    direct_upi.delete_qr_image(old_key)
    db.refresh(setting)
    return _setting_view(setting, db.get(models.Organization, organization_id), include_qr=True)


@router.get("/settings/qr-image")
def get_own_upi_qr_image(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    organization_id = _organization_user(user)
    setting = db.query(models.OrganizationUpiSetting).filter_by(organization_id=organization_id).first()
    if setting is None or not setting.qr_image_path:
        raise HTTPException(status_code=404, detail="No uploaded QR image found.")
    return _qr_image_response(setting)


@router.delete("/settings/qr-image")
def delete_own_upi_qr_image(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    organization_id = _organization_user(user)
    setting = db.query(models.OrganizationUpiSetting).filter_by(organization_id=organization_id).with_for_update().first()
    if setting is None or not setting.qr_image_path:
        raise HTTPException(status_code=404, detail="No uploaded QR image found.")
    old_key = setting.qr_image_path
    setting.qr_image_path = None
    setting.qr_image_content_type = None
    setting.updated_at = _now()
    audit.record(db, user, "upi.qr_image_removed", "upi_settings", setting.id, {"organization_id": organization_id})
    db.commit()
    direct_upi.delete_qr_image(old_key)
    return _setting_view(setting, db.get(models.Organization, organization_id), include_qr=True)


# ---------------------------------------------------------------------------
# Admin review of organization UPI registrations
# ---------------------------------------------------------------------------
@router.get("/admin/settings")
def admin_upi_settings(
    status: Optional[Literal["pending", "approved", "rejected", "inactive"]] = Query(default=None),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    query = (
        db.query(models.OrganizationUpiSetting, models.Organization)
        .join(models.Organization, models.Organization.id == models.OrganizationUpiSetting.organization_id)
    )
    if status:
        query = query.filter(models.OrganizationUpiSetting.status == status)
    rows = (
        query.order_by(models.OrganizationUpiSetting.updated_at.desc(), models.OrganizationUpiSetting.submitted_at.desc())
        .limit(500)
        .all()
    )
    return {
        "settings": [
            _setting_view(
                setting,
                organization,
                include_qr=True,
                qr_endpoint_prefix=f"/payments/upi/admin/settings/{organization.id}/qr-image",
            )
            for setting, organization in rows
        ]
    }


@router.get("/admin/settings/{organization_id}/qr-image")
def admin_get_upi_qr_image(
    organization_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    setting = db.query(models.OrganizationUpiSetting).filter_by(organization_id=organization_id).first()
    if setting is None or not setting.qr_image_path:
        raise HTTPException(status_code=404, detail="No uploaded QR image found.")
    return _qr_image_response(setting)


@router.post("/admin/settings/{organization_id}/review")
def review_organization_upi_settings(
    organization_id: int,
    body: UpiReviewBody,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    setting = (
        db.query(models.OrganizationUpiSetting)
        .filter_by(organization_id=organization_id)
        .with_for_update()
        .first()
    )
    if setting is None:
        raise HTTPException(status_code=404, detail="UPI payment settings not found.")
    allowed_transitions = {
        "pending": ("approved", "rejected"),
        "approved": ("inactive", "rejected"),
        "inactive": ("approved", "rejected"),
    }
    if body.decision not in allowed_transitions.get(setting.status, ()):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot change UPI settings from '{setting.status}' to '{body.decision}'.",
        )
    organization = db.get(models.Organization, organization_id)
    if body.decision == "approved" and not (
        organization and organization.verified is True and organization.verification_status == "verified"
    ):
        raise HTTPException(status_code=409, detail="The organization must be verified before its UPI ID can be approved.")
    previous_status = setting.status
    setting.status = body.decision
    setting.reviewed_by = user["id"]
    setting.reviewed_at = _now()
    setting.review_note = (body.note or "").strip() or None
    setting.updated_at = _now()
    audit.record(
        db,
        user,
        f"upi.settings_{body.decision}",
        "upi_settings",
        setting.id,
        {
            "organization_id": organization_id,
            "previous_status": previous_status,
            "new_status": body.decision,
            "note": setting.review_note,
        },
    )
    db.commit()
    db.refresh(setting)
    return _setting_view(setting, organization, include_qr=True)


# ---------------------------------------------------------------------------
# Donor discovery & donation creation
# ---------------------------------------------------------------------------
@router.get("/options")
def upi_donation_options(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if user["role"] != "donor":
        raise HTTPException(status_code=403, detail="Donation options are available to donors.")
    rows = (
        db.query(models.Organization, models.OrganizationUpiSetting)
        .join(models.OrganizationUpiSetting, models.OrganizationUpiSetting.organization_id == models.Organization.id)
        .filter(
            models.Organization.verified.is_(True),
            models.Organization.verification_status == "verified",
            models.OrganizationUpiSetting.status == "approved",
        )
        .order_by(models.Organization.name)
        .all()
    )
    organizations = []
    for organization, setting in rows:
        needs = (
            db.query(models.Need)
            .filter(models.Need.org_id == organization.id, models.Need.status.in_(("open", "pending")))
            .order_by(models.Need.id.desc())
            .all()
        )
        has_qr = bool(setting.qr_image_path)
        organizations.append({
            "id": organization.id,
            "name": organization.name,
            "organization_display_name": _display_name(setting, organization),
            "description": organization.description,
            "upi_id": setting.upi_id,
            "has_qr_image": has_qr,
            "qr_image_url": f"/payments/upi/options/{organization.id}/qr-image" if has_qr else None,
            "needs": [
                {"id": need.id, "title": need.title or need.category, "category": need.category, "urgency": need.urgency}
                for need in needs
            ],
        })
    return {"organizations": organizations, "suggested_amounts_rupees": list(direct_upi.SUGGESTED_RUPEES)}


@router.get("/options/{organization_id}/qr-image")
def donor_get_approved_upi_qr_image(
    organization_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] not in ("donor", "admin"):
        raise HTTPException(status_code=403, detail="Access denied.")
    row = (
        db.query(models.OrganizationUpiSetting, models.Organization)
        .join(models.Organization, models.Organization.id == models.OrganizationUpiSetting.organization_id)
        .filter(
            models.Organization.id == organization_id,
            models.Organization.verified.is_(True),
            models.Organization.verification_status == "verified",
            models.OrganizationUpiSetting.status == "approved",
        )
        .first()
    )
    if row is None or not row[0].qr_image_path:
        raise HTTPException(status_code=404, detail="No approved QR image found.")
    return _qr_image_response(row[0])


@router.post("/donations", dependencies=[Depends(ratelimit.rate_limit("upi_donation_create", 20, 3600))])
def create_upi_donation(body: UpiDonationBody, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if user["role"] != "donor":
        raise HTTPException(status_code=403, detail="Only donors can create UPI donations.")
    try:
        amount_paise = direct_upi.rupees_to_paise(body.amount_rupees, os.environ)
    except direct_upi.PaymentError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    existing = db.query(models.DirectUpiDonation).filter_by(idempotency_key=body.idempotency_key).first()
    if existing:
        if (
            existing.user_id != user["id"]
            or existing.organization_id != body.organization_id
            or existing.need_id != body.need_id
            or existing.amount_paise != amount_paise
        ):
            raise HTTPException(status_code=409, detail="This idempotency key was already used for another donation.")
        organization = db.get(models.Organization, existing.organization_id)
        need = db.get(models.Need, existing.need_id) if existing.need_id else None
        qr_payload = _build_qr_payload(existing, organization)
        return {
            **_donation_view(existing, organization, need=need),
            **qr_payload,
            "has_uploaded_qr": _has_approved_qr(db, existing.organization_id),
        }

    organization = db.get(models.Organization, body.organization_id)
    setting = db.query(models.OrganizationUpiSetting).filter_by(
        organization_id=body.organization_id, status="approved",
    ).first()
    if not organization or not organization.verified or organization.verification_status != "verified" or not setting:
        raise HTTPException(status_code=404, detail="This organization is not approved to accept Direct UPI donations.")
    need = db.get(models.Need, body.need_id) if body.need_id else None
    if body.need_id and (need is None or need.org_id != organization.id or need.status not in ("open", "pending")):
        raise HTTPException(status_code=404, detail="The selected need is not available for this organization.")

    display_name = _display_name(setting, organization)
    purpose = body.purpose or ((need.title or need.category) if need else "General support")
    receipt = direct_upi.new_receipt()
    donation = models.DirectUpiDonation(
        user_id=user["id"],
        organization_id=organization.id,
        need_id=need.id if need else None,
        amount_paise=amount_paise,
        upi_id=setting.upi_id,
        organization_display_name=display_name,
        purpose=purpose[:120],
        receipt=receipt,
        status="pending",
        idempotency_key=body.idempotency_key,
        verification_mode="manual",
    )
    db.add(donation)
    try:
        db.flush()
        _record_donation_audit(
            db,
            donation.id,
            user,
            None,
            "pending",
            "upi.donation_created",
            remarks=f"Created pending Direct UPI donation for {purpose[:80]}",
            extra_detail={"organization_id": organization.id, "amount_paise": amount_paise, "need_id": donation.need_id},
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.query(models.DirectUpiDonation).filter_by(idempotency_key=body.idempotency_key).first()
        if (
            existing
            and existing.user_id == user["id"]
            and existing.organization_id == body.organization_id
            and existing.need_id == body.need_id
            and existing.amount_paise == amount_paise
        ):
            organization = db.get(models.Organization, existing.organization_id)
            need = db.get(models.Need, existing.need_id) if existing.need_id else None
            qr_payload = _build_qr_payload(existing, organization)
            return {
                **_donation_view(existing, organization, need=need),
                **qr_payload,
                "has_uploaded_qr": _has_approved_qr(db, existing.organization_id),
            }
        raise HTTPException(
            status_code=409, detail="This donation could not be created because it conflicts with an existing request."
        ) from None
    db.refresh(donation)
    qr_payload = _build_qr_payload(donation, organization)
    return {
        **_donation_view(donation, organization, need=need),
        **qr_payload,
        "has_uploaded_qr": bool(setting.qr_image_path),
    }


# ---------------------------------------------------------------------------
# Donor UTR submission & manual verification
# ---------------------------------------------------------------------------
@router.post("/donations/{donation_id}/reference", dependencies=[Depends(ratelimit.rate_limit("upi_ref_submit", 20, 3600))])
def submit_upi_reference(
    donation_id: int,
    body: UpiReferenceBody,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    donation = _get_donation(db, donation_id, user, lock=True)
    if user["role"] != "donor":
        raise HTTPException(status_code=403, detail="Only the donor can submit a UPI transaction reference.")
    if body.amount_rupees is not None:
        try:
            submitted_paise = direct_upi.rupees_to_paise(body.amount_rupees, os.environ)
        except direct_upi.PaymentError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        if submitted_paise != donation.amount_paise:
            raise HTTPException(
                status_code=422,
                detail=f"Submitted amount must match the donation amount (Rs {donation.amount_paise / 100:.2f}).",
            )
    if donation.status == "submitted_for_verification" and donation.transaction_reference == body.transaction_reference:
        return _donation_view(
            donation,
            db.get(models.Organization, donation.organization_id),
            need=db.get(models.Need, donation.need_id) if donation.need_id else None,
        )
    if donation.status != "pending":
        raise HTTPException(status_code=409, detail="This donation is no longer awaiting a transaction reference.")
    duplicate = db.query(models.DirectUpiDonation.id).filter(
        func.upper(models.DirectUpiDonation.transaction_reference) == body.transaction_reference,
        models.DirectUpiDonation.id != donation.id,
    ).first()
    if duplicate:
        _record_donation_audit(
            db,
            donation.id,
            user,
            donation.status,
            donation.status,
            "upi.reference_duplicate_rejected",
            remarks="Rejected duplicate UPI transaction reference / UTR.",
            extra_detail={"transaction_reference_suffix": body.transaction_reference[-4:]},
        )
        db.commit()
        raise HTTPException(status_code=409, detail="That transaction reference / UTR has already been submitted.")
    previous_status = donation.status
    donation.transaction_reference = body.transaction_reference
    donation.payment_date = body.payment_date or datetime.now(timezone.utc).date()
    donation.donor_remarks = body.donor_remarks
    donation.status = "submitted_for_verification"
    donation.submitted_at = _now()
    donation.updated_at = _now()
    _record_donation_audit(
        db,
        donation.id,
        user,
        previous_status,
        "submitted_for_verification",
        "upi.reference_submitted",
        remarks=body.donor_remarks or f"Submitted UTR ending {body.transaction_reference[-4:]}",
        extra_detail={
            "transaction_reference_suffix": body.transaction_reference[-4:],
            "payment_date": donation.payment_date.isoformat() if donation.payment_date else None,
        },
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        audit.record_now(
            db,
            user,
            "upi.reference_duplicate_rejected",
            "upi_donation",
            donation_id,
            {"transaction_reference_suffix": body.transaction_reference[-4:]},
        )
        raise HTTPException(status_code=409, detail="That transaction reference / UTR has already been submitted.") from None
    db.refresh(donation)
    return _donation_view(
        donation,
        db.get(models.Organization, donation.organization_id),
        need=db.get(models.Need, donation.need_id) if donation.need_id else None,
    )


@router.post("/donations/{donation_id}/reconcile", dependencies=[Depends(ratelimit.rate_limit("upi_reconcile", 60, 3600))])
def reconcile_upi_donation(
    donation_id: int,
    body: UpiReconcileBody,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "admin":
        raise HTTPException(
            status_code=403,
            detail="Only authorized administrators can verify or reject Direct UPI payments.",
        )
    donation = _get_donation(db, donation_id, user, lock=True)
    if body.decision == "failed":
        if donation.status not in ("pending", "submitted_for_verification"):
            raise HTTPException(status_code=409, detail="Only pending or submitted payments can be marked failed.")
    else:
        if donation.status != "submitted_for_verification":
            raise HTTPException(status_code=409, detail="Only submitted payments can be verified or rejected.")
        if not donation.transaction_reference:
            raise HTTPException(status_code=409, detail="A transaction reference is required before reconciliation.")

    previous_status = donation.status
    donation.status = body.decision
    donation.reviewed_by = user["id"]
    donation.reviewed_at = _now()
    donation.verification_note = body.reconciliation_note
    donation.verification_mode = "manual"
    donation.updated_at = _now()
    _record_donation_audit(
        db,
        donation.id,
        user,
        previous_status,
        body.decision,
        f"upi.payment_{body.decision}",
        remarks=body.reconciliation_note,
        extra_detail={
            "organization_id": donation.organization_id,
            "amount_paise": donation.amount_paise,
            "transaction_reference_suffix": donation.transaction_reference[-4:] if donation.transaction_reference else None,
            "note": body.reconciliation_note,
        },
    )
    db.commit()
    db.refresh(donation)
    emails, names = _users_info_map(db, [donation])
    return _donation_view(
        donation,
        db.get(models.Organization, donation.organization_id),
        need=db.get(models.Need, donation.need_id) if donation.need_id else None,
        donor_email=emails.get(donation.user_id),
        donor_name=names.get(donation.user_id),
        verified_by_email=emails.get(donation.reviewed_by) if donation.reviewed_by else None,
        viewer_role="admin",
    )


@router.get("/donations/{donation_id}/audit")
def donation_audit_trail(donation_id: int, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    donation = _get_donation(db, donation_id, user)
    rows = (
        db.query(models.DonationAuditLog)
        .filter_by(donation_id=donation.id)
        .order_by(models.DonationAuditLog.created_at.desc(), models.DonationAuditLog.id.desc())
        .limit(200)
        .all()
    )
    return {
        "donation_id": donation.id,
        "entries": [
            {
                "id": row.id,
                "donation_id": row.donation_id,
                "actor_id": row.actor_id,
                "actor_role": row.actor_role,
                "previous_status": row.previous_status,
                "new_status": row.new_status,
                "action": row.action,
                "remarks": row.remarks,
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }
            for row in rows
        ],
    }


@router.get("/my")
def my_upi_donations(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if user["role"] != "donor":
        raise HTTPException(status_code=403, detail="Donor history is available to donors.")
    rows = (
        db.query(models.DirectUpiDonation)
        .filter_by(user_id=user["id"])
        .order_by(models.DirectUpiDonation.created_at.desc(), models.DirectUpiDonation.id.desc())
        .limit(100)
        .all()
    )
    organizations = _orgs_map(db, rows)
    needs = _needs_map(db, rows)
    return {
        "donations": [
            _donation_view(row, organizations.get(row.organization_id), need=needs.get(row.need_id))
            for row in rows
        ],
        "summary": {
            "total_count": len(rows),
            "pending_count": sum(r.status in ("pending", "submitted_for_verification") for r in rows),
            "submitted_count": sum(r.status == "submitted_for_verification" for r in rows),
            "verified_count": sum(r.status == "verified" for r in rows),
            "rejected_count": sum(r.status == "rejected" for r in rows),
            "expired_count": sum(r.status == "expired" for r in rows),
            "failed_count": sum(r.status == "failed" for r in rows),
            "verified_amount_paise": sum(r.amount_paise for r in rows if r.status == "verified"),
        },
    }


@router.get("/donations/{donation_id}/qr")
def resume_upi_qr(donation_id: int, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    donation = _get_donation(db, donation_id, user)
    if user["role"] != "donor" or donation.status != "pending":
        raise HTTPException(status_code=409, detail="A payment QR is available only to its donor while payment is pending.")
    organization = db.get(models.Organization, donation.organization_id)
    need = db.get(models.Need, donation.need_id) if donation.need_id else None
    qr_payload = _build_qr_payload(donation, organization)
    return {
        **_donation_view(donation, organization, need=need),
        **qr_payload,
        "has_uploaded_qr": _has_approved_qr(db, donation.organization_id),
    }


@router.get("/impact")
def donor_upi_impact(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if user["role"] != "donor":
        raise HTTPException(status_code=403, detail="Impact summaries are available to donors.")
    rows = (
        db.query(models.DonationAllocation, models.DirectUpiDonation, models.Need, models.Organization)
        .join(models.DirectUpiDonation, models.DirectUpiDonation.id == models.DonationAllocation.donation_id)
        .outerjoin(models.Need, models.Need.id == models.DonationAllocation.need_id)
        .join(models.Organization, models.Organization.id == models.DirectUpiDonation.organization_id)
        .filter(
            models.DirectUpiDonation.user_id == user["id"],
            models.DirectUpiDonation.status == "verified",
            models.DonationAllocation.status == "confirmed",
            func.length(func.trim(models.DonationAllocation.outcome)) > 0,
        )
        .order_by(models.DonationAllocation.confirmed_at.desc())
        .all()
    )
    allocations = [{
        "amount_paise": allocation.amount_paise,
        "need_id": allocation.need_id,
        "need_name": (need.title or need.category) if need else None,
        "outcome": allocation.outcome,
        "organization_name": organization.name,
        "confirmed_at": allocation.confirmed_at.isoformat() if allocation.confirmed_at else None,
    } for allocation, _, need, organization in rows]
    return {
        "confirmed_allocation_count": len(allocations),
        "confirmed_amount_paise": sum(row["amount_paise"] for row in allocations),
        "allocations": allocations,
    }


@router.get("/organization")
def organization_upi_donations(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    organization_id = _organization_user(user)
    organization = db.get(models.Organization, organization_id)
    rows = (
        db.query(models.DirectUpiDonation)
        .filter_by(organization_id=organization_id)
        .order_by(models.DirectUpiDonation.created_at.desc(), models.DirectUpiDonation.id.desc())
        .limit(500)
        .all()
    )
    needs = _needs_map(db, rows)
    emails, names = _users_info_map(db, rows)
    donations = [
        _donation_view(
            row,
            organization,
            need=needs.get(row.need_id),
            donor_email=emails.get(row.user_id),
            donor_name=names.get(row.user_id),
            verified_by_email=emails.get(row.reviewed_by) if row.reviewed_by else None,
            viewer_role="organization",
        )
        for row in rows
    ]
    allocations = (
        db.query(models.DonationAllocation, models.Need)
        .outerjoin(models.Need, models.Need.id == models.DonationAllocation.need_id)
        .join(models.DirectUpiDonation, models.DirectUpiDonation.id == models.DonationAllocation.donation_id)
        .filter(models.DirectUpiDonation.organization_id == organization_id)
        .order_by(models.DonationAllocation.confirmed_at.desc())
        .limit(500)
        .all()
    )
    need_totals: dict[str, dict] = {}
    for row in rows:
        if row.status != "verified":
            continue
        key = str(row.need_id) if row.need_id else "general"
        if key not in need_totals:
            need_obj = needs.get(row.need_id) if row.need_id else None
            need_totals[key] = {
                "need_id": row.need_id,
                "need_title": (need_obj.title or need_obj.category) if need_obj else "General support",
                "verified_count": 0,
                "verified_amount_paise": 0,
            }
        need_totals[key]["verified_count"] += 1
        need_totals[key]["verified_amount_paise"] += row.amount_paise

    setting = db.query(models.OrganizationUpiSetting).filter_by(organization_id=organization_id).first()
    return {
        "donations": donations,
        "upi_setting_status": setting.status if setting else "not_submitted",
        "counts": {
            "pending": sum(row.status == "pending" for row in rows),
            "submitted_for_verification": sum(row.status == "submitted_for_verification" for row in rows),
            "verified": sum(row.status == "verified" for row in rows),
            "rejected": sum(row.status == "rejected" for row in rows),
            "expired": sum(row.status == "expired" for row in rows),
            "failed": sum(row.status == "failed" for row in rows),
        },
        "verified_amount_paise": sum(row.amount_paise for row in rows if row.status == "verified"),
        "pending_amount_paise": sum(
            row.amount_paise for row in rows if row.status in ("pending", "submitted_for_verification")
        ),
        "need_breakdown": list(need_totals.values()),
        "allocations": [{
            "donation_id": allocation.donation_id,
            "amount_paise": allocation.amount_paise,
            "need_id": allocation.need_id,
            "need_name": (need.title or need.category) if need else None,
            "outcome": allocation.outcome,
            "confirmed_at": allocation.confirmed_at.isoformat() if allocation.confirmed_at else None,
        } for allocation, need in allocations],
    }


@router.post("/donations/{donation_id}/allocations")
def create_confirmed_allocation(
    donation_id: int,
    body: AllocationBody,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    donation = _get_donation(db, donation_id, user, lock=True)
    if user["role"] == "donor":
        raise HTTPException(status_code=403, detail="Only the organization or an administrator can confirm allocations.")
    if donation.status != "verified":
        raise HTTPException(status_code=409, detail="Only verified donations can be allocated.")
    need = db.get(models.Need, body.need_id) if body.need_id else None
    if body.need_id and (need is None or need.org_id != donation.organization_id):
        raise HTTPException(status_code=404, detail="Need not found for this organization.")
    allocated = (
        db.query(func.coalesce(func.sum(models.DonationAllocation.amount_paise), 0))
        .filter_by(donation_id=donation.id)
        .scalar()
    )
    if allocated + body.amount_paise > donation.amount_paise:
        raise HTTPException(status_code=409, detail="Confirmed allocations cannot exceed the verified donation amount.")
    allocation = models.DonationAllocation(
        donation_id=donation.id,
        need_id=need.id if need else None,
        amount_paise=body.amount_paise,
        outcome=body.outcome,
        status="confirmed",
        confirmed_by=user["id"],
        confirmed_at=_now(),
    )
    db.add(allocation)
    db.flush()
    _record_donation_audit(
        db,
        donation.id,
        user,
        donation.status,
        donation.status,
        "upi.allocation_confirmed",
        remarks=body.outcome[:500],
        extra_detail={
            "allocation_id": allocation.id,
            "need_id": allocation.need_id,
            "amount_paise": allocation.amount_paise,
        },
    )
    db.commit()
    return {
        "id": allocation.id,
        "donation_id": donation.id,
        "amount_paise": allocation.amount_paise,
        "need_id": allocation.need_id,
        "outcome": allocation.outcome,
        "status": allocation.status,
    }


@router.get("/admin/donations")
def admin_upi_donations(
    organization_id: Optional[int] = Query(default=None, ge=1),
    donor_id: Optional[int] = Query(default=None, ge=1),
    need_id: Optional[int] = Query(default=None, ge=1),
    status: Optional[Literal["pending", "submitted_for_verification", "verified", "successful", "success", "rejected", "expired", "failed"]] = None,
    min_amount_paise: Optional[int] = Query(default=None, ge=0),
    max_amount_paise: Optional[int] = Query(default=None, ge=0),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    query = db.query(models.DirectUpiDonation)
    if organization_id is not None:
        query = query.filter(models.DirectUpiDonation.organization_id == organization_id)
    if donor_id is not None:
        query = query.filter(models.DirectUpiDonation.user_id == donor_id)
    if need_id is not None:
        query = query.filter(models.DirectUpiDonation.need_id == need_id)
    if status:
        canonical_status = "verified" if status in ("successful", "success") else status
        query = query.filter(models.DirectUpiDonation.status == canonical_status)
    if min_amount_paise is not None:
        query = query.filter(models.DirectUpiDonation.amount_paise >= min_amount_paise)
    if max_amount_paise is not None:
        query = query.filter(models.DirectUpiDonation.amount_paise <= max_amount_paise)
    if min_amount_paise is not None and max_amount_paise is not None and min_amount_paise > max_amount_paise:
        raise HTTPException(status_code=422, detail="Minimum amount cannot exceed maximum amount.")
    rows = query.order_by(models.DirectUpiDonation.created_at.desc()).limit(1000).all()
    organizations = _orgs_map(db, rows)
    needs = _needs_map(db, rows)
    emails, names = _users_info_map(db, rows)
    org_reports: dict[int, dict] = {}
    for row in rows:
        org_obj = organizations.get(row.organization_id)
        entry = org_reports.setdefault(
            row.organization_id,
            {
                "organization_id": row.organization_id,
                "organization_name": org_obj.name if org_obj else f"Organization #{row.organization_id}",
                "verified_count": 0,
                "verified_amount_paise": 0,
                "pending_count": 0,
                "submitted_count": 0,
                "rejected_count": 0,
                "expired_count": 0,
            },
        )
        if row.status == "verified":
            entry["verified_count"] += 1
            entry["verified_amount_paise"] += row.amount_paise
        elif row.status == "pending":
            entry["pending_count"] += 1
        elif row.status == "submitted_for_verification":
            entry["submitted_count"] += 1
        elif row.status == "rejected":
            entry["rejected_count"] += 1
        elif row.status == "expired":
            entry["expired_count"] += 1
    return {
        "donations": [
            _donation_view(
                row,
                organizations.get(row.organization_id),
                need=needs.get(row.need_id),
                donor_email=emails.get(row.user_id),
                donor_name=names.get(row.user_id),
                verified_by_email=emails.get(row.reviewed_by) if row.reviewed_by else None,
                viewer_role="admin",
            )
            for row in rows
        ],
        "organization_reports": sorted(
            org_reports.values(), key=lambda x: (-x["verified_amount_paise"], x["organization_name"])
        ),
        "summary": {
            "total_count": len(rows),
            "pending_count": sum(r.status == "pending" for r in rows),
            "submitted_count": sum(r.status == "submitted_for_verification" for r in rows),
            "verified_count": sum(r.status == "verified" for r in rows),
            "rejected_count": sum(r.status == "rejected" for r in rows),
            "expired_count": sum(r.status == "expired" for r in rows),
            "failed_count": sum(r.status == "failed" for r in rows),
            "verified_amount_paise": sum(r.amount_paise for r in rows if r.status == "verified"),
        },
    }


@router.post("/admin/expire-stale")
def admin_expire_stale_upi_donations(
    max_age_hours: Optional[int] = Query(default=None, ge=1, le=720),
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    expired_count = direct_upi.expire_stale_pending_donations(db, max_age_hours=max_age_hours, actor=user)
    db.commit()
    return {
        "expired_count": expired_count,
        "max_age_hours": max_age_hours or direct_upi.pending_expiry_hours(),
    }


@router.get("/admin/duplicates")
def duplicate_upi_reference_attempts(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    rows = (
        db.query(models.AuditLog)
        .filter(models.AuditLog.action == "upi.reference_duplicate_rejected")
        .order_by(models.AuditLog.created_at.desc())
        .limit(200)
        .all()
    )
    return {
        "attempts": [{
            "id": row.id,
            "donation_id": row.entity_id,
            "actor_user_id": row.actor_user_id,
            "transaction_reference_suffix": (row.detail or {}).get("transaction_reference_suffix"),
            "created_at": row.created_at.isoformat() if row.created_at else None,
        } for row in rows]
    }


@router.get("/audit")
def upi_audit_history(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(models.AuditLog).filter(models.AuditLog.action.like("upi.%"))
    if user["role"] == "organization":
        organization_id = _organization_user(user)
        donation_ids = db.query(models.DirectUpiDonation.id).filter_by(organization_id=organization_id)
        setting_ids = db.query(models.OrganizationUpiSetting.id).filter_by(organization_id=organization_id)
        allocation_ids = (
            db.query(models.DonationAllocation.id)
            .join(models.DirectUpiDonation, models.DirectUpiDonation.id == models.DonationAllocation.donation_id)
            .filter(models.DirectUpiDonation.organization_id == organization_id)
        )
        query = query.filter(
            ((models.AuditLog.entity_type == "upi_donation") & models.AuditLog.entity_id.in_(donation_ids))
            | ((models.AuditLog.entity_type == "upi_settings") & models.AuditLog.entity_id.in_(setting_ids))
            | ((models.AuditLog.entity_type == "donation_allocation") & models.AuditLog.entity_id.in_(allocation_ids))
        )
    elif user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Payment audit history is not available for this role.")
    rows = query.order_by(models.AuditLog.created_at.desc()).limit(500).all()
    return {
        "events": [{
            "id": row.id,
            "actor_user_id": row.actor_user_id,
            "actor_role": row.actor_role,
            "action": row.action,
            "entity_type": row.entity_type,
            "entity_id": row.entity_id,
            "detail": row.detail,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        } for row in rows]
    }


@router.get("/donations/{donation_id}/receipt")
def upi_receipt(donation_id: int, user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    donation = _get_donation(db, donation_id, user)
    if donation.status != "verified":
        raise HTTPException(
            status_code=409,
            detail="A verified donation receipt is available only after an administrator verifies the transaction.",
        )
    organization = db.get(models.Organization, donation.organization_id)
    need = db.get(models.Need, donation.need_id) if donation.need_id else None
    emails, names = _users_info_map(db, [donation])
    return {
        "platform_name": "CareBridge AI",
        "receipt_type": "VERIFIED_DONATION_RECEIPT",
        "receipt_number": donation.receipt,
        "donation_reference": donation.receipt,
        "donor_name": names.get(donation.user_id) or emails.get(donation.user_id) or f"Donor #{donation.user_id}",
        "amount_rupees": donation.amount_paise / 100,
        "currency": donation.currency,
        "status": donation.status,
        "payment_status": "SUCCESS",
        "payment_method": "Direct UPI",
        "upi_id": donation.upi_id,
        "organization": (donation.organization_display_name or (organization.name if organization else None)),
        "need": (need.title or need.category) if need else "General support",
        "purpose": donation.purpose or "General support",
        "utr_number": donation.transaction_reference,
        "payment_reference": donation.transaction_reference,
        "payment_date": donation.payment_date.isoformat() if donation.payment_date else None,
        "verified_date": (donation.reviewed_at or donation.created_at).date().isoformat() if (donation.reviewed_at or donation.created_at) else None,
        "verified_at": donation.reviewed_at.isoformat() if donation.reviewed_at else None,
        "verified_by_email": emails.get(donation.reviewed_by) if donation.reviewed_by else None,
        "date": (donation.reviewed_at or donation.created_at).date().isoformat() if (donation.reviewed_at or donation.created_at) else None,
        "verification_note": donation.verification_note,
        "notice": "This verified donation receipt confirms a manually verified Direct UPI payment sent directly to the organization's authorized bank account. It is NOT a tax-exemption (80G) receipt unless the organization separately satisfies applicable statutory requirements.",
    }
