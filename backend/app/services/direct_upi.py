"""Generate UPI payment intents, validate VPAs/URIs, store official QR images safely,
and provide a clean adapter contract for future official bank/provider webhook verification.

CareBridge never contacts Google Pay / PhonePe / Paytm / BHIM directly and never infers
that a payment succeeded from QR generation or a donor-entered UTR.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import io
import os
import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Mapping, Optional
from urllib.parse import parse_qs, quote, urlencode, urlparse

import qrcode
from qrcode.image.svg import SvgPathImage

from . import storage


MIN_PAISE = 100                                   # Rs 1
SUGGESTED_RUPEES = (100, 500, 1000, 2000)
DEFAULT_PENDING_EXPIRY_HOURS = 24
UPI_STATUS_MAP = {
    "pending": "PENDING",
    "submitted_for_verification": "PENDING",
    "verified": "SUCCESS",
    "rejected": "REJECTED",
    "expired": "EXPIRED",
    "failed": "REJECTED",
}


class PaymentError(ValueError):
    pass


def max_paise(env: Optional[Mapping[str, str]] = None) -> int:
    source = os.environ if env is None else env
    try:
        return int(max(1, min(1_000_000, Decimal(str(source.get("PAYMENT_MAX_RUPEES") or 50_000)))) * 100)
    except (InvalidOperation, ValueError):
        return 50_000 * 100


def rupees_to_paise(value: object, env: Optional[Mapping[str, str]] = None) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float, str, Decimal)):
        raise PaymentError("Enter an amount in rupees.")
    try:
        d = Decimal(str(value))
    except InvalidOperation:
        raise PaymentError("Enter an amount in rupees.") from None
    if not d.is_finite() or d != d.quantize(Decimal("0.01")):
        raise PaymentError("Enter an amount with at most two decimal places.")
    paise = int(d * 100)
    if paise < MIN_PAISE:
        raise PaymentError("The smallest amount is Rs 1.")
    limit = max_paise(env)
    if paise > limit:
        raise PaymentError(f"The largest single payment is Rs {limit // 100:,}.")
    return paise


def new_receipt() -> str:
    return "CB-UPI-" + uuid.uuid4().hex[:12].upper()


def pending_expiry_hours(env: Optional[Mapping[str, str]] = None) -> int:
    source = os.environ if env is None else env
    try:
        return max(1, min(720, int(source.get("UPI_PENDING_EXPIRY_HOURS") or DEFAULT_PENDING_EXPIRY_HOURS)))
    except ValueError:
        return DEFAULT_PENDING_EXPIRY_HOURS


def canonical_status(status: Optional[str]) -> str:
    """Map internal workflow status to the standardized public status: PENDING | SUCCESS | REJECTED | EXPIRED."""
    return UPI_STATUS_MAP.get((status or "").strip().lower(), "PENDING")


def expire_stale_pending_donations(db, *, max_age_hours: Optional[int] = None, actor: Optional[dict] = None) -> int:
    """Mark pending QR donations that never received a UTR/RRN within max_age_hours as expired."""
    from .. import models
    from . import audit

    hours = pending_expiry_hours() if max_age_hours is None else max(1, int(max_age_hours))
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    cutoff = now - timedelta(hours=hours)
    stale = (
        db.query(models.DirectUpiDonation)
        .filter(
            models.DirectUpiDonation.status == "pending",
            models.DirectUpiDonation.transaction_reference.is_(None),
            models.DirectUpiDonation.created_at < cutoff,
        )
        .limit(500)
        .all()
    )
    for donation in stale:
        donation.status = "expired"
        donation.verification_note = f"Expired automatically after {hours} hours without a submitted UTR/RRN."
        donation.updated_at = now
        db.add(
            models.DonationAuditLog(
                donation_id=donation.id,
                actor_id=(actor or {}).get("id"),
                actor_role=(actor or {}).get("role") or "system",
                previous_status="pending",
                new_status="expired",
                action="upi.donation_expired",
                remarks=donation.verification_note,
            )
        )
        audit.record(
            db,
            actor,
            "upi.donation_expired",
            "upi_donation",
            donation.id,
            {"previous_status": "pending", "new_status": "expired", "max_age_hours": hours},
        )
    return len(stale)


# Strict NPCI-style VPA pattern: local@handle (no spaces, no consecutive dots, alphanumeric boundaries).
UPI_ID_PATTERN = re.compile(
    r"^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,253}[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,61}[A-Za-z0-9])?$"
)
ALLOWED_QR_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}
MAX_QR_IMAGE_BYTES = 2 * 1024 * 1024  # 2 MB

_DEFAULT_QR_DIR = Path(__file__).resolve().parents[2] / ".private_uploads" / "upi_qr"


def valid_upi_id(value: str) -> bool:
    if not isinstance(value, str):
        return False
    cleaned = value.strip()
    if not cleaned or ".." in cleaned or any(ch.isspace() for ch in cleaned):
        return False
    if cleaned.count("@") != 1:
        return False
    local, handle = cleaned.split("@", 1)
    if len(local) < 2 or len(handle) < 2:
        return False
    return bool(UPI_ID_PATTERN.fullmatch(cleaned))


def payment_uri(
    upi_id: str,
    organization_name: str,
    amount_paise: Optional[int],
    receipt: str,
    purpose: Optional[str] = None,
) -> str:
    """Build a properly percent-encoded UPI deep-link URI.

    Format: upi://pay?pa=UPI_ID&pn=ORG_NAME&am=AMOUNT&cu=INR&tn=PURPOSE_REF&tr=REF
    Uses %20 for spaces (quote) for reliable parsing across Google Pay, PhonePe, Paytm, and BHIM.
    """
    cleaned_upi = upi_id.strip()
    if not valid_upi_id(cleaned_upi):
        raise ValueError("Invalid UPI ID.")
    clean_name = " ".join((organization_name or "CareBridge").split())[:50] or "CareBridge"
    clean_receipt = re.sub(r"[^A-Za-z0-9_-]", "", (receipt or "").strip())[:35]

    note_parts = []
    if purpose and purpose.strip():
        clean_purpose = " ".join(purpose.split())[:60]
        note_parts.append(clean_purpose)
    if clean_receipt:
        note_parts.append(f"Ref {clean_receipt}")
    else:
        note_parts.append("CareBridge donation")
    note = " | ".join(note_parts)[:80]

    parameters: dict[str, str] = {
        "pa": cleaned_upi,
        "pn": clean_name,
    }
    if amount_paise is not None:
        if not isinstance(amount_paise, int) or amount_paise < 100:
            raise ValueError("Donation amount must be at least Rs 1.00.")
        amount = Decimal(amount_paise) / Decimal(100)
        parameters["am"] = f"{amount:.2f}"
    parameters["cu"] = "INR"
    parameters["tn"] = note
    if clean_receipt:
        parameters["tr"] = clean_receipt

    return "upi://pay?" + urlencode(parameters, quote_via=quote)


def validate_payment_uri(uri: str, *, require_amount: bool = False) -> bool:
    """Verify a generated UPI URI has valid scheme, recipient VPA, currency, and amount."""
    try:
        parsed = urlparse(uri)
        if parsed.scheme != "upi" or parsed.netloc != "pay":
            return False
        params = parse_qs(parsed.query, strict_parsing=False)
        pa = (params.get("pa") or [""])[0]
        pn = (params.get("pn") or [""])[0]
        cu = (params.get("cu") or [""])[0]
        if not valid_upi_id(pa) or not pn.strip() or cu != "INR":
            return False
        am_list = params.get("am")
        if require_amount and not am_list:
            return False
        if am_list:
            amount = Decimal(am_list[0])
            if not amount.is_finite() or amount < Decimal("1.00") or amount != amount.quantize(Decimal("0.01")):
                return False
        return True
    except (ValueError, InvalidOperation):
        return False


def qr_svg_data_uri(uri: str) -> str:
    """Generate a crisp local SVG data URI QR code without requiring Pillow."""
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=6, border=4)
    qr.add_data(uri)
    qr.make(fit=True)
    image = qr.make_image(image_factory=SvgPathImage)
    buffer = io.BytesIO()
    image.save(buffer)
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


# ---------------------------------------------------------------------------
# Private local storage for organization-uploaded official UPI QR images
# (Never placed in public static directories; always served through authorized endpoints.)
# ---------------------------------------------------------------------------
def _qr_base_dir(env: Optional[Mapping[str, str]] = None) -> Path:
    configured = ((env or os.environ).get("UPI_QR_UPLOAD_DIR") or "").strip()
    base = Path(configured).resolve() if configured else _DEFAULT_QR_DIR.resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def _resolve_qr_path(rel_key: str, env: Optional[Mapping[str, str]] = None) -> Path:
    base = _qr_base_dir(env)
    candidate = (base / rel_key).resolve()
    if base not in candidate.parents:
        raise ValueError("Invalid QR image storage path.")
    return candidate


def validate_qr_image_bytes(filename: str, declared_type: str, data: bytes) -> tuple[str, str]:
    ctype, safe_name = storage.validate_upload(filename, declared_type, data, MAX_QR_IMAGE_BYTES)
    if ctype not in ALLOWED_QR_IMAGE_TYPES:
        raise storage.UploadError("Official UPI QR image must be a PNG, JPEG, or WebP image.")
    return ctype, safe_name


def save_qr_image(organization_id: int, filename: str, declared_type: str, data: bytes, env: Optional[Mapping[str, str]] = None) -> tuple[str, str]:
    """Validate and save an organization's official UPI QR image to private storage. Returns (rel_key, content_type)."""
    ctype, _ = validate_qr_image_bytes(filename, declared_type, data)
    ext = storage.EXT[ctype]
    rel_key = f"org_{int(organization_id)}_{uuid.uuid4().hex}{ext}"
    target = _resolve_qr_path(rel_key, env)
    target.write_bytes(bytes(data))
    return rel_key, ctype


def load_qr_image(rel_key: Optional[str], env: Optional[Mapping[str, str]] = None) -> Optional[bytes]:
    if not rel_key:
        return None
    try:
        path = _resolve_qr_path(rel_key, env)
        if not path.is_file():
            return None
        return path.read_bytes()
    except (ValueError, OSError):
        return None


def delete_qr_image(rel_key: Optional[str], env: Optional[Mapping[str, str]] = None) -> None:
    if not rel_key:
        return
    try:
        path = _resolve_qr_path(rel_key, env)
        if path.is_file():
            path.unlink()
    except (ValueError, OSError):
        pass


# ---------------------------------------------------------------------------
# Future automatic verification extension contract (NOT active until an official
# bank or payment-provider merchant API / webhook is configured and signed).
# Note: Google Pay, PhonePe, Paytm, and BHIM do NOT expose general public
# personal-payment-confirmation APIs.
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class ProviderVerificationEvent:
    provider: str
    event_id: str
    provider_transaction_id: str
    donation_reference: str
    upi_transaction_reference: str
    recipient_upi_id: str
    amount_paise: int
    currency: str
    status: str  # "credited" | "failed"


def verify_provider_hmac_signature(raw_body: bytes, signature: Optional[str], secret: str) -> bool:
    """Constant-time HMAC-SHA256 verification helper for future official bank/provider webhooks."""
    if not raw_body or not signature or not secret:
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature.strip().lower())


def match_provider_event_to_donation(
    event: ProviderVerificationEvent,
    *,
    expected_reference: str,
    expected_upi_id: str,
    expected_amount_paise: int,
    expected_currency: str = "INR",
) -> bool:
    """Strict match check before any future automated reconciliation marks a donation verified."""
    return (
        event.status == "credited"
        and event.currency.upper() == expected_currency.upper()
        and event.donation_reference == expected_reference
        and event.recipient_upi_id.strip().lower() == expected_upi_id.strip().lower()
        and event.amount_paise == expected_amount_paise
        and bool(event.provider_transaction_id.strip())
    )
