"""Phase 5 through the real database: scheduled handlers and the e-mail/push/WhatsApp channels. Needs FastAPI + SQLAlchemy.
Run with:  python -m pytest tests/test_phase5_api.py -q"""
from datetime import timedelta

import pytest

from app import models
from app.jobs import handlers, jobqueue as q
from app.jobs.jobqueue import JobContext, PermanentError
from app.services import events as live, push_dispatch, tracking, webpush
from app.services.webpush import SendResult
from test_deliveries_api import _put_fix, _to_transit, do, env, journey_to  # noqa: F401  (env is a fixture)

VOL, ORG, DONOR, ADMIN, OUT = "vol@x.org", "org@x.org", "donor@x.org", "admin@x.org", "donor2@x.org"
CTX, FINAL = JobContext("j", 1, 5), JobContext("j", 5, 5)


def user(db, email):
    return db.query(models.User).filter_by(email=email).one()


@pytest.fixture
def worker_db(env, monkeypatch):
    """Handlers open their own session; point them at the test database and keep jobs in memory (no inline execution)."""
    client, db, h, ids = env
    monkeypatch.setattr(handlers, "_session", lambda: db)
    monkeypatch.setenv("JOBS_INLINE", "false"); monkeypatch.delenv("REDIS_URL", raising=False); q.reset_for_tests(); q.job_log = None
    yield env
    q.reset_for_tests()


def start(client, h, tid, retain=False):
    client.post(f"/deliveries/{tid}/tracking/start", headers=h(VOL), json={"retain_history": retain})
    return _put_fix(client, h, VOL, tid, seq=0)


# ---------------------------------------------------------------- retention
def test_location_purge_deletes_only_points_past_retention(worker_db):
    client, db, h, ids = worker_db
    tid = _to_transit(client, h, ids); start(client, h, tid, retain=True)
    sid = db.query(models.TrackingSession).one().id
    old = models.LocationHistory(session_id=sid, task_id=tid, seq=500, latitude=17.4, longitude=78.4, recorded_at=tracking_now() - timedelta(days=tracking.retention_days() + 1), flagged=False)
    db.add(old); db.commit()
    assert db.query(models.LocationHistory).count() == 2
    handlers.location_purge({}, CTX)
    assert [p.seq for p in db.query(models.LocationHistory).all()] == [0]                   # the fresh point stays


def tracking_now():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).replace(tzinfo=None)


# ---------------------------------------------------------------- stale GPS and expiry
def kinds(state):
    return [e for e in live._ring if e.type == "delivery.tracking" and e.payload["state"] == state]


def test_a_quiet_session_is_announced_stale_exactly_once(worker_db):
    client, db, h, ids = worker_db
    tid = _to_transit(client, h, ids); start(client, h, tid)
    row = db.query(models.DeliveryLocation).one(); row.recorded_at = row.recorded_at - timedelta(seconds=tracking.stale_after_seconds() + 60); db.commit()
    handlers.tracking_stale_scan({}, CTX)
    assert db.query(models.TrackingSession).one().stale_notified_at is not None and len(kinds("stale")) == 2           # viewers + the volunteer
    handlers.tracking_stale_scan({}, CTX)
    assert len(kinds("stale")) == 2                                                                              # not repeated every minute


def test_a_fresh_fix_re_arms_the_stale_notice(worker_db):
    client, db, h, ids = worker_db
    tid = _to_transit(client, h, ids); start(client, h, tid)
    row = db.query(models.DeliveryLocation).one(); row.recorded_at = row.recorded_at - timedelta(seconds=600); db.commit()
    handlers.tracking_stale_scan({}, CTX)
    row = db.query(models.DeliveryLocation).one(); row.recorded_at = row.recorded_at - timedelta(seconds=10); db.commit()
    _put_fix(client, h, VOL, tid, seq=1)
    assert db.query(models.TrackingSession).one().stale_notified_at is None


def test_an_expired_session_is_stopped_and_the_position_erased(worker_db):
    client, db, h, ids = worker_db
    tid = _to_transit(client, h, ids); start(client, h, tid)
    s = db.query(models.TrackingSession).one(); s.expires_at = tracking_now() - timedelta(minutes=1); db.commit()
    handlers.tracking_stale_scan({}, CTX)
    db.expire_all()
    assert db.query(models.TrackingSession).one().status == "expired"
    loc = db.query(models.DeliveryLocation).one()
    assert loc.latitude is None and loc.stopped_at is not None and kinds("stopped")


def test_a_healthy_session_is_left_alone(worker_db):
    client, db, h, ids = worker_db
    tid = _to_transit(client, h, ids); start(client, h, tid)
    before = len(live._ring)
    handlers.tracking_stale_scan({}, CTX)
    assert len(live._ring) == before and db.query(models.TrackingSession).one().status == "active"


# ---------------------------------------------------------------- reminders
def deliver(client, h, ids):
    tid = _to_transit(client, h, ids)
    assert do(client, h, VOL, tid, "deliver", note="Handed to the warden").status_code == 200
    return tid


def test_the_scan_enqueues_one_reminder_per_delivery_per_day(worker_db):
    client, db, h, ids = worker_db
    tid = deliver(client, h, ids)
    t = db.get(models.DeliveryTask, tid); t.delivered_at = tracking_now() - timedelta(hours=30); db.commit()
    handlers.delivery_scan({}, CTX); handlers.delivery_scan({}, CTX)
    assert q._memory.stats()["ready"] == 1 and list(q._memory.ready.values())[0][1].payload == {"task_id": tid, "kind": "receipt"}


def test_a_receipt_reminder_notifies_the_receiving_organization_only(worker_db):
    client, db, h, ids = worker_db
    tid = deliver(client, h, ids)
    handlers.delivery_remind({"task_id": tid, "kind": "receipt"}, CTX)
    got = db.query(models.Notification).filter(models.Notification.title.like("Please confirm what you received%")).all()
    assert got and {n.user_id for n in got} == {user(db, ORG).id}


def test_an_overdue_reminder_alerts_administrators_and_emits_a_risk_alert(worker_db):
    client, db, h, ids = worker_db
    tid = _to_transit(client, h, ids)
    handlers.delivery_remind({"task_id": tid, "kind": "overdue"}, CTX)
    assert db.query(models.Notification).filter_by(user_id=user(db, ADMIN).id, kind="admin").count() == 1
    alert = [e for e in live._ring if e.type == "risk.alert"]
    assert alert and alert[0].payload["kind"] == "delayed" and alert[0].audience.roles == frozenset({"admin"})


def test_a_reminder_for_a_delivery_that_has_moved_on_sends_nothing(worker_db):
    client, db, h, ids = worker_db
    tid = _to_transit(client, h, ids)
    handlers.delivery_remind({"task_id": tid, "kind": "receipt"}, CTX)                      # still in transit: not "delivered"
    handlers.delivery_remind({"task_id": 99999, "kind": "overdue"}, CTX)                    # no such delivery: harmless
    assert db.query(models.Notification).filter(models.Notification.title.like("Please confirm%")).count() == 0


# ---------------------------------------------------------------- e-mail channel
def email_jobs():
    return [j for _, j in q._memory.ready.values() if j.name == "email.send"]


def opt_in(db, email, **prefs):
    u = user(db, email); u.notification_prefs = {"email": True, **prefs}
    from datetime import datetime
    u.email_verified_at = u.email_verified_at or datetime(2026, 1, 1); db.commit()


def test_an_opted_in_verified_person_gets_an_email_job_after_commit(worker_db, monkeypatch):
    client, db, h, ids = worker_db
    monkeypatch.setenv("EMAIL_NOTIFICATIONS_ENABLED", "true"); monkeypatch.setenv("APP_BASE_URL", "https://app.example.org")
    opt_in(db, VOL)
    journey_to(client, h, ids, "offer")
    jobs = email_jobs()
    assert jobs and all(j.payload["to"] == VOL and j.payload["template"] == "generic" and j.payload["base_url"] == "https://app.example.org" for j in jobs)


@pytest.mark.parametrize("setup", ["flag_off", "not_opted_in", "unverified", "category_muted", "inactive"])
def test_no_email_job_unless_every_condition_holds(worker_db, monkeypatch, setup):
    client, db, h, ids = worker_db
    monkeypatch.setenv("EMAIL_NOTIFICATIONS_ENABLED", "false" if setup == "flag_off" else "true")
    opt_in(db, VOL)
    u = user(db, VOL)
    if setup == "not_opted_in": u.notification_prefs = {"email": False}
    if setup == "unverified": u.email_verified_at = None
    if setup == "category_muted": u.notification_prefs = {"email": True, "donation": False, "volunteer": False, "need": False}
    if setup == "inactive": u.is_active = False
    db.commit()
    journey_to(client, h, ids, "offer")
    assert email_jobs() == []


# ---------------------------------------------------------------- push retry semantics
KEYS = {"p256dh": "B" + "x" * 86, "auth": "a" * 22}


def device(db, email):
    row = models.PushSubscription(user_id=user(db, email).id, endpoint_hash=webpush.endpoint_hash("https://fcm.googleapis.com/x"), endpoint="https://fcm.googleapis.com/x", failure_count=0, **KEYS)
    ev = models.NotificationEvent(user_id=row.user_id, channel="push", kind="donation", title="t", link="/x", status="queued", attempts=0, accepted_count=0)
    db.add_all([row, ev]); db.commit()
    return row.id, ev.id


def run(db, eid, result, final):
    out = push_dispatch.deliver(eid, session_factory=lambda: db, send=lambda *a: result, env={}, final=final)
    db.expire_all(); return out


def test_a_temporary_push_failure_leaves_the_notification_queued_for_a_retry(worker_db):
    client, db, h, ids = worker_db
    sid, eid = device(db, ORG)
    assert run(db, eid, SendResult("retry", "503"), final=False) == "retry"
    assert db.get(models.NotificationEvent, eid).status == "queued" and db.get(models.PushSubscription, sid).failure_count == 0       # nothing recorded yet


def test_the_final_attempt_records_the_failure(worker_db):
    client, db, h, ids = worker_db
    sid, eid = device(db, ORG)
    assert run(db, eid, SendResult("retry", "503"), final=True) == "done"
    ev = db.get(models.NotificationEvent, eid)
    assert (ev.status, ev.error_code, ev.attempts) == ("failed", "503", 1) and db.get(models.PushSubscription, sid).failure_count == 1


def test_a_success_on_a_retry_is_recorded_and_a_gone_device_does_not_trigger_a_retry(worker_db):
    client, db, h, ids = worker_db
    sid, eid = device(db, ORG)
    assert run(db, eid, SendResult("accepted", "201"), final=False) == "done" and db.get(models.NotificationEvent, eid).status == "accepted_by_provider"
    row = db.get(models.PushSubscription, sid); ev = models.NotificationEvent(user_id=row.user_id, channel="push", kind="x", status="queued", attempts=0, accepted_count=0); db.add(ev); db.commit()
    assert run(db, ev.id, SendResult("gone", "410"), final=False) == "done" and db.query(models.PushSubscription).count() == 0


# ---------------------------------------------------------------- WhatsApp consent
WA_ENV = {"WHATSAPP_ENABLED": "true", "WHATSAPP_PHONE_NUMBER_ID": "123456", "WHATSAPP_ACCESS_TOKEN": "tok", "WHATSAPP_TEMPLATE_DELIVERY_UPDATE": "delivery_update_v1"}


class WaFake:
    def __init__(self): self.calls = []
    def __call__(self, method, url, **kw): self.calls.append(kw["json"]); return 200, {"messages": [{"id": "wamid"}]}


def test_whatsapp_needs_opt_in_and_a_verified_number(worker_db):
    client, db, h, ids = worker_db
    from datetime import datetime
    u = user(db, VOL); payload = {"user_id": u.id, "purpose": "delivery_update", "params": ["Rice"], "kind": "volunteer"}; fake = WaFake()
    for prefs, phone, verified in (({}, "+919999999999", datetime(2026, 1, 1)), ({"whatsapp": True}, None, datetime(2026, 1, 1)), ({"whatsapp": True}, "+919999999999", None), ({"whatsapp": True, "volunteer": False}, "+919999999999", datetime(2026, 1, 1))):
        u.notification_prefs, u.phone_e164, u.phone_verified_at = prefs, phone, verified; db.commit()
        with pytest.raises(PermanentError) as e:
            handlers.whatsapp_send(payload, CTX, transport=fake, env=WA_ENV)
        assert e.value.code == "no_consent_or_phone"
    assert fake.calls == []
    u.notification_prefs, u.phone_e164, u.phone_verified_at = {"whatsapp": True}, "+919999999999", datetime(2026, 1, 1); db.commit()
    handlers.whatsapp_send(payload, CTX, transport=fake, env=WA_ENV)
    assert fake.calls and fake.calls[0]["template"]["name"] == "delivery_update_v1"


# ---------------------------------------------------------------- Direct UPI expiry job
def test_upi_expire_stale_marks_only_abandoned_pending_donations(worker_db):
    client, db, h, ids = worker_db
    donor = user(db, DONOR)
    org_id = user(db, ORG).organization_id
    stale = models.DirectUpiDonation(
        user_id=donor.id,
        organization_id=org_id,
        amount_paise=50000,
        upi_id="hope@bank",
        receipt="CB-UPI-STALE1",
        status="pending",
        idempotency_key="stale-key-1",
        created_at=tracking_now() - timedelta(hours=30),
    )
    submitted = models.DirectUpiDonation(
        user_id=donor.id,
        organization_id=org_id,
        amount_paise=50000,
        upi_id="hope@bank",
        receipt="CB-UPI-SUBM1",
        status="submitted_for_verification",
        transaction_reference="123456789012",
        idempotency_key="subm-key-1",
        created_at=tracking_now() - timedelta(hours=30),
    )
    fresh = models.DirectUpiDonation(
        user_id=donor.id,
        organization_id=org_id,
        amount_paise=50000,
        upi_id="hope@bank",
        receipt="CB-UPI-FRESH1",
        status="pending",
        idempotency_key="fresh-key-1",
        created_at=tracking_now() - timedelta(hours=2),
    )
    db.add_all([stale, submitted, fresh])
    db.commit()
    stale_id, submitted_id, fresh_id = stale.id, submitted.id, fresh.id
    handlers.upi_expire_stale({}, CTX, env={"UPI_PENDING_EXPIRY_HOURS": "24"})
    assert db.get(models.DirectUpiDonation, stale_id).status == "expired"
    assert db.get(models.DirectUpiDonation, submitted_id).status == "submitted_for_verification"
    assert db.get(models.DirectUpiDonation, fresh_id).status == "pending"
