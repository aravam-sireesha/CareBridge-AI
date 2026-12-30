"""Add organization payment onboarding and organization transfer tracking.

Revision ID: 20261216_razorpay_direct
Revises: 20261216_child_profiles
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_razorpay_direct"
down_revision: Union[str, Sequence[str], None] = "20261216_child_profiles"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


ORG_COLUMNS = (
    ("legal_name", sa.String(300), True),
    ("authorized_representative_name", sa.String(200), True),
    ("authorized_representative_contact", sa.String(200), True),
    ("payment_onboarding_status", sa.String(30), False),
    ("razorpay_account_id", sa.String(80), True),
    ("payment_enabled", sa.Boolean(), False),
    ("payment_disabled_reason", sa.Text(), True),
)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    org_columns = {c["name"] for c in inspector.get_columns("organizations")}
    for name, type_, nullable in ORG_COLUMNS:
        if name not in org_columns:
            if name == "payment_onboarding_status":
                op.add_column("organizations", sa.Column(name, type_, nullable=False, server_default="pending"))
            elif name == "payment_enabled":
                op.add_column("organizations", sa.Column(name, type_, nullable=False, server_default=sa.false()))
            else:
                op.add_column("organizations", sa.Column(name, type_, nullable=True))

    payment_columns = {c["name"] for c in sa.inspect(bind).get_columns("payment_transactions")}
    for name, type_, nullable, default in (
        ("support_request_id", sa.Integer(), True, None),
        ("donation_category", sa.String(40), True, None),
        ("payment_method", sa.String(30), True, None),
        ("refunded_amount_paise", sa.Integer(), False, "0"),
        ("dispute_status", sa.String(30), True, None),
        ("idempotency_key", sa.String(80), True, None),
    ):
        if name not in payment_columns:
            if nullable:
                op.add_column("payment_transactions", sa.Column(name, type_, nullable=True))
            else:
                op.add_column("payment_transactions", sa.Column(name, type_, nullable=False, server_default=default))
    if "support_request_id" not in payment_columns:
        if getattr(getattr(bind, "dialect", None), "name", "sqlite") != "sqlite":
            op.create_foreign_key("fk_payment_support_request_need", "payment_transactions", "needs", ["support_request_id"], ["id"])
        op.create_index("ix_payment_transactions_support_request_id", "payment_transactions", ["support_request_id"])
    if "idempotency_key" not in payment_columns:
        op.create_index("ix_payment_transactions_idempotency_key", "payment_transactions", ["idempotency_key"], unique=True)

    if "organization_transfers" not in {t for t in sa.inspect(bind).get_table_names()}:
        op.create_table(
            "organization_transfers",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("donation_id", sa.Integer(), sa.ForeignKey("payment_transactions.id"), nullable=False),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("razorpay_transfer_id", sa.String(40), nullable=True),
            sa.Column("transfer_amount_paise", sa.Integer(), nullable=False),
            sa.Column("transfer_status", sa.String(30), nullable=False, server_default="not_requested"),
            sa.Column("settlement_reference", sa.String(120), nullable=True),
            sa.Column("settlement_status", sa.String(30), nullable=False, server_default="not_settled"),
            sa.Column("failure_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("razorpay_transfer_id", name="uq_organization_transfers_razorpay_transfer_id"),
        )
        op.create_index("ix_organization_transfers_donation_id", "organization_transfers", ["donation_id"])
        op.create_index("ix_organization_transfers_organization_id", "organization_transfers", ["organization_id"])


def downgrade() -> None:
    if "organization_transfers" in {t for t in sa.inspect(op.get_bind()).get_table_names()}:
        op.drop_index("ix_organization_transfers_organization_id", table_name="organization_transfers")
        op.drop_index("ix_organization_transfers_donation_id", table_name="organization_transfers")
        op.drop_table("organization_transfers")
    payment_columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("payment_transactions")}
    if "support_request_id" in payment_columns:
        bind = op.get_bind()
        if getattr(getattr(bind, "dialect", None), "name", "sqlite") != "sqlite":
            op.drop_constraint("fk_payment_support_request_need", "payment_transactions", type="foreignkey")
        op.drop_index("ix_payment_transactions_support_request_id", table_name="payment_transactions")
    if "idempotency_key" in payment_columns:
        op.drop_index("ix_payment_transactions_idempotency_key", table_name="payment_transactions")
    for name in ("idempotency_key", "dispute_status", "refunded_amount_paise", "payment_method", "donation_category", "support_request_id"):
        if name in payment_columns:
            op.drop_column("payment_transactions", name)
    org_columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("organizations")}
    for name in ("payment_disabled_reason", "payment_enabled", "razorpay_account_id", "payment_onboarding_status", "authorized_representative_contact", "authorized_representative_name", "legal_name"):
        if name in org_columns:
            op.drop_column("organizations", name)
