import base64
from datetime import date, timedelta
from urllib.parse import parse_qs, urlparse

from app import models
from app.services import direct_upi
from test_deliveries_api import env


# Valid minimal 1x1 PNG bytes for QR image upload tests.
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def _approved_upi(client, db, headers, ids, *, display_name="Hope Home Foundation", upi_id="hope.home@bank"):
    organization = db.get(models.Organization, ids["org"])
    organization.verification_status = "verified"
    db.commit()
    submitted = client.put(
        "/payments/upi/settings",
        headers=headers("org@x.org"),
        json={"upi_id": upi_id, "organization_display_name": display_name},
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["status"] == "pending"
    assert submitted.json()["organization_display_name"] == display_name
    # Unapproved details must NEVER be visible to donors
    assert client.get("/payments/upi/options", headers=headers("donor@x.org")).json()["organizations"] == []
    approved = client.post(
        f"/payments/upi/admin/settings/{ids['org']}/review",
        headers=headers("admin@x.org"),
        json={"decision": "approved"},
    )
    assert approved.status_code == 200, approved.text
    return approved.json()


def _create_donation(client, headers, ids, key, *, amount=250.5, purpose="School meal program"):
    return client.post(
        "/payments/upi/donations",
        headers=headers("donor@x.org"),
        json={
            "organization_id": ids["org"],
            "need_id": ids["need"],
            "amount_rupees": amount,
            "purpose": purpose,
            "idempotency_key": key,
        },
    )


def test_upi_ids_must_be_valid_and_only_admin_can_approve(env):
    client, db, headers, ids = env
    # Invalid UPI IDs
    for bad_vpa in ("not-a-vpa", "foo@bar@baz", "bad..name@bank", "has space@bank", "a@b"):
        assert client.put(
            "/payments/upi/settings",
            headers=headers("org@x.org"),
            json={"upi_id": bad_vpa, "organization_display_name": "Hope Home"},
        ).status_code == 422
    # Missing display name
    assert client.put(
        "/payments/upi/settings",
        headers=headers("org@x.org"),
        json={"upi_id": "hope.home@bank", "organization_display_name": " "},
    ).status_code == 422
    submitted = client.put(
        "/payments/upi/settings",
        headers=headers("org2@x.org"),
        json={"upi_id": "second.org@upi", "organization_display_name": "Second Org Trust"},
    )
    assert submitted.status_code == 200
    assert client.post(
        f"/payments/upi/admin/settings/{ids['org']}/review",
        headers=headers("org@x.org"),
        json={"decision": "approved"},
    ).status_code == 403
    assert client.get("/payments/upi/admin/settings", headers=headers("donor@x.org")).status_code == 403
    pending = client.get("/payments/upi/admin/settings", headers=headers("admin@x.org")).json()["settings"]
    assert {item["status"] for item in pending} == {"pending"}


def test_unapproved_organization_cannot_receive_upi_donations_or_expose_qr(env):
    client, db, headers, ids = env
    client.put(
        "/payments/upi/settings",
        headers=headers("org@x.org"),
        json={"upi_id": "pending.org@bank", "organization_display_name": "Pending Org"},
    )
    assert client.get("/payments/upi/options", headers=headers("donor@x.org")).json()["organizations"] == []
    resp = _create_donation(client, headers, ids, "upi-unapproved-key-1")
    assert resp.status_code == 404
    assert client.get(
        f"/payments/upi/options/{ids['org']}/qr-image",
        headers=headers("donor@x.org"),
    ).status_code == 404


def test_organization_qr_image_upload_validation_and_approval_reset(env, tmp_path, monkeypatch):
    monkeypatch.setenv("UPI_QR_UPLOAD_DIR", str(tmp_path / "qr_store"))
    client, db, headers, ids = env
    _approved_upi(client, db, headers, ids)

    # Reject spoofed content type
    bad = client.post(
        "/payments/upi/settings/qr-image",
        headers=headers("org@x.org"),
        json={
            "filename": "fake.png",
            "content_type": "image/png",
            "data_base64": base64.b64encode(b"not a real png").decode("ascii"),
        },
    )
    assert bad.status_code == 422

    # Accept valid PNG and reset approval status to pending
    uploaded = client.post(
        "/payments/upi/settings/qr-image",
        headers=headers("org@x.org"),
        json={
            "filename": "official-qr.png",
            "content_type": "image/png",
            "data_base64": base64.b64encode(TINY_PNG).decode("ascii"),
        },
    )
    assert uploaded.status_code == 200, uploaded.text
    assert uploaded.json()["has_qr_image"] is True
    assert uploaded.json()["status"] == "pending"

    # Donor cannot view unapproved QR image
    assert client.get(
        f"/payments/upi/options/{ids['org']}/qr-image",
        headers=headers("donor@x.org"),
    ).status_code == 404

    # Admin approves; donor can now fetch the QR image
    assert client.post(
        f"/payments/upi/admin/settings/{ids['org']}/review",
        headers=headers("admin@x.org"),
        json={"decision": "approved"},
    ).status_code == 200
    img = client.get(f"/payments/upi/options/{ids['org']}/qr-image", headers=headers("donor@x.org"))
    assert img.status_code == 200 and img.headers["content-type"].startswith("image/png")

    # Another org cannot access this org's QR image
    assert client.get("/payments/upi/settings/qr-image", headers=headers("org2@x.org")).status_code == 404


def test_direct_upi_creates_pending_donation_and_generates_exact_amount_qr(env):
    client, db, headers, ids = env
    setting = _approved_upi(client, db, headers, ids)
    assert setting["qr_svg_data_uri"].startswith("data:image/svg+xml;base64,")

    # Invalid amounts
    for bad_amount in (0, -100, 0.5, 999999):
        assert _create_donation(client, headers, ids, f"upi-bad-{bad_amount}", amount=bad_amount).status_code == 422

    # Valid creation
    response = _create_donation(client, headers, ids, "upi-donation-key-1")
    assert response.status_code == 200, response.text
    donation = response.json()
    assert donation["status"] == "pending"
    assert donation["amount_paise"] == 25050
    assert donation["currency"] == "INR"
    assert donation["upi_id"] == "hope.home@bank"
    assert donation["organization_display_name"] == "Hope Home Foundation"
    assert donation["purpose"] == "School meal program"
    assert donation["donation_reference"] == donation["receipt"]

    parameters = parse_qs(urlparse(donation["upi_uri"]).query)
    assert parameters["pa"] == ["hope.home@bank"]
    assert parameters["pn"] == ["Hope Home Foundation"]
    assert parameters["am"] == ["250.50"]
    assert parameters["cu"] == ["INR"]
    assert "School meal program" in parameters["tn"][0]
    assert donation["receipt"] in parameters["tn"][0]
    assert "%20" in donation["upi_uri"]
    assert donation["qr_svg_data_uri"].startswith("data:image/svg+xml;base64,")

    # Frontend cannot tamper with recipient UPI ID
    tampered = client.post(
        "/payments/upi/donations",
        headers=headers("donor@x.org"),
        json={
            "organization_id": ids["org"],
            "need_id": ids["need"],
            "amount_rupees": 100,
            "upi_id": "attacker@evil",
            "idempotency_key": "upi-tamper-key-1",
        },
    )
    assert tampered.status_code == 422

    # Idempotency prevents duplicate donation creation
    duplicate = _create_donation(client, headers, ids, "upi-donation-key-1")
    assert duplicate.status_code == 200 and duplicate.json()["id"] == donation["id"]
    assert db.query(models.DirectUpiDonation).count() == 1


def test_reference_submission_requires_reconciliation_and_blocks_duplicates(env):
    client, db, headers, ids = env
    _approved_upi(client, db, headers, ids)
    first = _create_donation(client, headers, ids, "upi-donation-key-2").json()
    today = date.today()
    future = today + timedelta(days=2)

    # Invalid reference
    assert client.post(
        f"/payments/upi/donations/{first['id']}/reference",
        headers=headers("donor@x.org"),
        json={"transaction_reference": "bad"},
    ).status_code == 422
    # Future payment date rejected
    assert client.post(
        f"/payments/upi/donations/{first['id']}/reference",
        headers=headers("donor@x.org"),
        json={"transaction_reference": "123456789012", "payment_date": future.isoformat()},
    ).status_code == 422
    # Mismatched amount rejected
    assert client.post(
        f"/payments/upi/donations/{first['id']}/reference",
        headers=headers("donor@x.org"),
        json={"transaction_reference": "123456789012", "amount_rupees": 100},
    ).status_code == 422

    submitted = client.post(
        f"/payments/upi/donations/{first['id']}/reference",
        headers=headers("donor@x.org"),
        json={
            "transaction_reference": "  123456789012  ",
            "payment_date": today.isoformat(),
            "amount_rupees": 250.5,
            "donor_remarks": "Paid via Google Pay",
        },
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["status"] == "submitted_for_verification"
    assert submitted.json()["payment_date"] == today.isoformat()
    assert db.query(models.DirectUpiDonation).one().status == "submitted_for_verification"

    # Receipt blocked before verification
    assert client.get(
        f"/payments/upi/donations/{first['id']}/receipt",
        headers=headers("donor@x.org"),
    ).status_code == 409

    # Unauthorized verification blocked (donor, other org, AND owning org — only ADMIN may verify)
    assert client.post(
        f"/payments/upi/donations/{first['id']}/reconcile",
        headers=headers("donor@x.org"),
        json={"decision": "verified", "reconciliation_note": "Checked authorized bank record"},
    ).status_code == 403
    assert client.post(
        f"/payments/upi/donations/{first['id']}/reconcile",
        headers=headers("org2@x.org"),
        json={"decision": "verified", "reconciliation_note": "Cross-org access attempt"},
    ).status_code == 403
    assert client.post(
        f"/payments/upi/donations/{first['id']}/reconcile",
        headers=headers("org@x.org"),
        json={"decision": "verified", "reconciliation_note": "Self-verification attempt"},
    ).status_code == 403

    # Duplicate UTR prevented
    second = _create_donation(client, headers, ids, "upi-donation-key-3").json()
    duplicate = client.post(
        f"/payments/upi/donations/{second['id']}/reference",
        headers=headers("donor@x.org"),
        json={"transaction_reference": "123456789012"},
    )
    assert duplicate.status_code == 409
    assert len(client.get("/payments/upi/admin/duplicates", headers=headers("admin@x.org")).json()["attempts"]) == 1

    # Manual verification succeeds (ADMIN only)
    verified = client.post(
        f"/payments/upi/donations/{first['id']}/reconcile",
        headers=headers("admin@x.org"),
        json={"decision": "verified", "reconciliation_note": "Matched authorized merchant ledger entry"},
    )
    assert verified.status_code == 200
    assert verified.json()["status"] == "verified"
    assert verified.json()["payment_status"] == "SUCCESS"
    assert verified.json()["upi_id"] == "hope.home@bank"
    assert verified.json()["verified_by"] is not None
    assert verified.json()["verified_at"] is not None

    # Receipt available after verification with explicit non-80G notice & Direct UPI method
    receipt = client.get(f"/payments/upi/donations/{first['id']}/receipt", headers=headers("donor@x.org"))
    assert receipt.status_code == 200
    assert receipt.json()["payment_method"] == "Direct UPI"
    assert receipt.json()["payment_status"] == "SUCCESS"
    assert "NOT a tax-exemption (80G) receipt" in receipt.json()["notice"]

    # Double verification blocked
    assert client.post(
        f"/payments/upi/donations/{first['id']}/reconcile",
        headers=headers("admin@x.org"),
        json={"decision": "verified", "reconciliation_note": "Duplicate verification"},
    ).status_code == 409

    # Donor history, org summary & audit trail reflect exact verified totals
    my = client.get("/payments/upi/my", headers=headers("donor@x.org")).json()
    assert my["summary"]["verified_count"] == 1
    assert my["summary"]["verified_amount_paise"] == 25050
    assert my["summary"]["pending_count"] == 1

    org = client.get("/payments/upi/organization", headers=headers("org@x.org")).json()
    assert org["counts"]["verified"] == 1
    assert org["verified_amount_paise"] == 25050
    assert len(org["need_breakdown"]) == 1

    # Structured per-donation audit trail
    trail = client.get(f"/payments/upi/donations/{first['id']}/audit", headers=headers("org@x.org")).json()
    statuses = [(e["previous_status"], e["new_status"]) for e in trail["entries"]]
    assert (None, "pending") in statuses
    assert ("pending", "submitted_for_verification") in statuses
    assert ("submitted_for_verification", "verified") in statuses


def test_rejected_submissions_and_confirmed_impact_are_audited(env):
    client, db, headers, ids = env
    _approved_upi(client, db, headers, ids)
    rejected = _create_donation(client, headers, ids, "upi-donation-key-4").json()
    client.post(
        f"/payments/upi/donations/{rejected['id']}/reference",
        headers=headers("donor@x.org"),
        json={"transaction_reference": "987654321012"},
    )
    decision = client.post(
        f"/payments/upi/donations/{rejected['id']}/reconcile",
        headers=headers("admin@x.org"),
        json={"decision": "rejected", "reconciliation_note": "No matching merchant record"},
    )
    assert decision.status_code == 200 and decision.json()["status"] == "rejected"
    assert client.get("/payments/upi/impact", headers=headers("donor@x.org")).json()["confirmed_allocation_count"] == 0

    verified = _create_donation(client, headers, ids, "upi-donation-key-5").json()
    client.post(
        f"/payments/upi/donations/{verified['id']}/reference",
        headers=headers("donor@x.org"),
        json={"transaction_reference": "111222333444"},
    )
    client.post(
        f"/payments/upi/donations/{verified['id']}/reconcile",
        headers=headers("admin@x.org"),
        json={"decision": "verified", "reconciliation_note": "Matched bank statement line 42"},
    )
    allocation = client.post(
        f"/payments/upi/donations/{verified['id']}/allocations",
        headers=headers("org@x.org"),
        json={"amount_paise": 25050, "need_id": ids["need"], "outcome": "Provided 10 meal kits for the open food need."},
    )
    assert allocation.status_code == 200
    impact = client.get("/payments/upi/impact", headers=headers("donor@x.org")).json()
    assert impact["confirmed_allocation_count"] == 1 and impact["confirmed_amount_paise"] == 25050
    assert impact["allocations"][0]["outcome"].startswith("Provided 10 meal kits")
    assert client.get("/payments/upi/audit", headers=headers("admin@x.org")).json()["events"]
    filtered = client.get(
        f"/payments/upi/admin/donations?organization_id={ids['org']}&status=rejected&min_amount_paise=25000",
        headers=headers("admin@x.org"),
    )
    assert filtered.status_code == 200 and len(filtered.json()["donations"]) == 1
    assert filtered.json()["summary"]["rejected_count"] == 1


def test_qr_service_validates_vpa_and_encodes_exact_paise_amount():
    assert direct_upi.valid_upi_id("person.name-1@bank.example")
    assert not direct_upi.valid_upi_id("person@")
    assert not direct_upi.valid_upi_id("bad..vpa@bank")
    uri = direct_upi.payment_uri("person@bank", "Community Org", 12345, "cb_receipt", purpose="Books & Bags")
    assert direct_upi.validate_payment_uri(uri, require_amount=True)
    params = parse_qs(urlparse(uri).query)
    assert params["am"] == ["123.45"]
    assert params["cu"] == ["INR"]
    assert "Books & Bags" in params["tn"][0]
    assert direct_upi.qr_svg_data_uri(uri).startswith("data:image/svg+xml;base64,")


def test_future_webhook_contract_helpers_match_strictly():
    secret = "wh_secret_test"
    body = b'{"event_id":"evt_1","amount_paise":25050}'
    import hashlib, hmac
    sig = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    assert direct_upi.verify_provider_hmac_signature(body, sig, secret)
    assert not direct_upi.verify_provider_hmac_signature(body, "wrong", secret)
    event = direct_upi.ProviderVerificationEvent(
        provider="authorized_bank_api",
        event_id="evt_1",
        provider_transaction_id="txn_999",
        donation_reference="cb_ref1",
        upi_transaction_reference="123456789012",
        recipient_upi_id="hope.home@bank",
        amount_paise=25050,
        currency="INR",
        status="credited",
    )
    assert direct_upi.match_provider_event_to_donation(
        event,
        expected_reference="cb_ref1",
        expected_upi_id="HOPE.HOME@bank",
        expected_amount_paise=25050,
    )
    assert not direct_upi.match_provider_event_to_donation(
        event,
        expected_reference="cb_ref1",
        expected_upi_id="hope.home@bank",
        expected_amount_paise=10000,
    )


def test_admin_can_deactivate_and_reactivate_organization_upi_and_expire_stale(env):
    client, db, headers, ids = env
    _approved_upi(client, db, headers, ids)
    assert len(client.get("/payments/upi/options", headers=headers("donor@x.org")).json()["organizations"]) == 1

    # Deactivate without reason fails
    assert client.post(
        f"/payments/upi/admin/settings/{ids['org']}/review",
        headers=headers("admin@x.org"),
        json={"decision": "inactive"},
    ).status_code == 422

    # Create a stale pending donation before deactivation
    created = _create_donation(client, headers, ids, "upi-stale-test-key", amount=100).json()
    row = db.get(models.DirectUpiDonation, created["id"])
    row.created_at = row.created_at - timedelta(hours=36)
    db.commit()

    # Deactivate hides org from donors and blocks new donations
    deactivated = client.post(
        f"/payments/upi/admin/settings/{ids['org']}/review",
        headers=headers("admin@x.org"),
        json={"decision": "inactive", "note": "Rotating bank VPA"},
    )
    assert deactivated.status_code == 200 and deactivated.json()["status"] == "inactive"
    assert client.get("/payments/upi/options", headers=headers("donor@x.org")).json()["organizations"] == []
    assert _create_donation(client, headers, ids, "upi-blocked-after-deact", amount=100).status_code == 404

    # Reactivate restores org eligibility
    reactivated = client.post(
        f"/payments/upi/admin/settings/{ids['org']}/review",
        headers=headers("admin@x.org"),
        json={"decision": "approved", "note": "Verified again"},
    )
    assert reactivated.status_code == 200 and reactivated.json()["status"] == "approved"
    assert len(client.get("/payments/upi/options", headers=headers("donor@x.org")).json()["organizations"]) == 1

    # Admin expires stale pending donation
    assert client.post("/payments/upi/admin/expire-stale", headers=headers("donor@x.org")).status_code == 403
    expired = client.post("/payments/upi/admin/expire-stale?max_age_hours=24", headers=headers("admin@x.org"))
    assert expired.status_code == 200 and expired.json()["expired_count"] == 1
    filtered = client.get("/payments/upi/admin/donations?status=expired", headers=headers("admin@x.org")).json()
    assert filtered["summary"]["expired_count"] == 1
    assert filtered["donations"][0]["payment_status"] == "EXPIRED"
    # Cannot submit UTR for expired donation
    assert client.post(
        f"/payments/upi/donations/{created['id']}/reference",
        headers=headers("donor@x.org"),
        json={"transaction_reference": "555666777888"},
    ).status_code == 409
