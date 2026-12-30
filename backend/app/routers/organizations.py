import os
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..services import audit
from ..dependencies import get_current_user, require_admin

router = APIRouter()


@router.post("/", response_model=schemas.OrganizationOut)
def create_organization(
    organization: schemas.OrganizationCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Only administrators can create organizations")
    db_organization = models.Organization(**organization.model_dump())
    db.add(db_organization)
    db.commit()
    db.refresh(db_organization)
    return db_organization


@router.get("/", response_model=List[schemas.OrganizationOut])
def list_organizations(user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(models.Organization)
    if user["role"] == "organization":
        query = query.filter(models.Organization.id == user.get("organization_id"))
    elif user["role"] in ("donor", "volunteer"):
        query = query.filter(models.Organization.verified.is_(True))
    elif user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Organization directory is unavailable")
    return query.all()


@router.put("/{organization_id}", response_model=schemas.OrganizationOut)
def update_organization(
    organization_id: int,
    payload: schemas.OrganizationCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] not in ("admin", "organization"):
        raise HTTPException(status_code=403, detail="Organization profile updates are not available for this account")
    if user["role"] == "organization" and user.get("organization_id") != organization_id:
        raise HTTPException(status_code=404, detail="Organization not found")
    organization = db.get(models.Organization, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    organization.name = payload.name
    organization.contact = payload.contact
    if payload.legal_name is not None:
        organization.legal_name = payload.legal_name
    if payload.authorized_representative_name is not None:
        organization.authorized_representative_name = payload.authorized_representative_name
    if payload.authorized_representative_contact is not None:
        organization.authorized_representative_contact = payload.authorized_representative_contact
    db.commit()
    db.refresh(organization)
    return organization


@router.patch("/{organization_id}/verification", response_model=schemas.OrganizationOut)
def verify_organization(
    organization_id: int,
    body: schemas.OrganizationVerification,
    admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    organization = db.get(models.Organization, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    organization.verified = body.verified
    organization.verification_status = "verified" if body.verified else "pending"
    if not body.verified:
        organization.payment_enabled = False
        organization.payment_disabled_reason = "Organization verification was removed."
    organization.verified_at = datetime.now(timezone.utc).replace(tzinfo=None) if body.verified else None
    audit.record(db, admin, "organization.verified" if body.verified else "organization.unverified", "organization", organization_id, {"name": organization.name})
    db.commit()
    db.refresh(organization)
    return organization


@router.put("/{organization_id}/payment-onboarding", response_model=schemas.OrganizationOut)
def submit_payment_onboarding(
    organization_id: int,
    body: schemas.OrganizationPaymentOnboarding,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user["role"] != "organization" or user.get("organization_id") != organization_id:
        raise HTTPException(status_code=404, detail="Organization not found")
    organization = db.get(models.Organization, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    organization.legal_name = body.legal_name
    organization.authorized_representative_name = body.authorized_representative_name
    organization.authorized_representative_contact = body.authorized_representative_contact
    organization.payment_onboarding_status = "submitted"
    organization.payment_enabled = False
    organization.payment_disabled_reason = "Payment activation is pending administrator and Direct UPI verification approval."
    audit.record(db, user, "organization.payment_onboarding_submitted", "organization", organization.id,
                 {"payment_onboarding_status": organization.payment_onboarding_status})
    db.commit()
    db.refresh(organization)
    return organization


@router.patch("/{organization_id}/payment", response_model=schemas.OrganizationOut)
def control_payment(
    organization_id: int,
    body: schemas.OrganizationPaymentControl,
    admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    organization = db.get(models.Organization, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    next_onboarding_status = body.payment_onboarding_status or organization.payment_onboarding_status
    if body.payment_onboarding_status in ("approved", "completed"):
        current_status = (organization.payment_onboarding_status or "").lower()
        if current_status not in ("submitted", "approved", "completed"):
            raise HTTPException(status_code=409, detail="Payment onboarding can only be completed after the organization submits its required details.")
        if current_status == "submitted" and not all((
            (organization.legal_name or "").strip(),
            (organization.authorized_representative_name or "").strip(),
            (organization.authorized_representative_contact or "").strip(),
        )):
            raise HTTPException(status_code=409, detail="Payment onboarding cannot be completed until the organization submits all required details.")
    if body.payment_enabled and (organization.verified is not True or organization.verification_status != "verified"):
        raise HTTPException(status_code=409, detail="The organization must be verified before payments can be enabled.")
    if body.payment_enabled and next_onboarding_status.lower() not in ("approved", "completed"):
        raise HTTPException(status_code=409, detail="The organization payment onboarding must be completed before activation.")
    if body.payment_onboarding_status is not None:
        organization.payment_onboarding_status = body.payment_onboarding_status
    organization.payment_enabled = body.payment_enabled
    if body.payment_enabled:
        organization.payment_disabled_reason = None
    elif body.reason and body.reason.strip():
        organization.payment_disabled_reason = body.reason.strip()
    elif body.payment_onboarding_status in ("pending", "submitted", "rejected", "completed"):
        organization.payment_disabled_reason = (
            body.reason.strip() if body.reason and body.reason.strip()
            else "Payment onboarding was rejected." if body.payment_onboarding_status == "rejected"
            else "Payment onboarding is complete; administrator activation is pending." if body.payment_onboarding_status == "completed"
            else "Payment onboarding is awaiting administrator review."
        )
    audit.record(db, admin, "organization.payment_enabled" if body.payment_enabled else "organization.payment_disabled",
                 "organization", organization.id,
                 {"payment_enabled": body.payment_enabled, "payment_onboarding_status": organization.payment_onboarding_status})
    db.commit()
    db.refresh(organization)
    return organization
