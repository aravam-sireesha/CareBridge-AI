"""Add approved organization UPI settings and manually reconciled donations.

Revision ID: 20261224_direct_upi_donations
Revises: 20261221_payment_privacy
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261224_direct_upi_donations"
down_revision: Union[str, Sequence[str], None] = "20261221_payment_privacy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "organization_upi_settings" not in tables:
        op.create_table(
            "organization_upi_settings",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("upi_id", sa.String(256), nullable=False),
            sa.Column("status", sa.String(12), nullable=False, server_default="pending"),
            sa.Column("submitted_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("submitted_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("reviewed_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("review_note", sa.String(500), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("organization_id", name="uq_organization_upi_settings_organization_id"),
        )
        op.create_index("ix_organization_upi_settings_organization_id", "organization_upi_settings", ["organization_id"])
        op.create_index("ix_organization_upi_settings_status", "organization_upi_settings", ["status"])

    if "direct_upi_donations" not in tables:
        op.create_table(
            "direct_upi_donations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("need_id", sa.Integer(), sa.ForeignKey("needs.id"), nullable=True),
            sa.Column("amount_paise", sa.Integer(), nullable=False),
            sa.Column("upi_id", sa.String(256), nullable=False),
            sa.Column("currency", sa.String(3), nullable=False, server_default="INR"),
            sa.Column("receipt", sa.String(40), nullable=False),
            sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
            sa.Column("idempotency_key", sa.String(80), nullable=False),
            sa.Column("transaction_reference", sa.String(64), nullable=True),
            sa.Column("submitted_at", sa.DateTime(), nullable=True),
            sa.Column("reviewed_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("verification_note", sa.String(500), nullable=True),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("amount_paise >= 100", name="ck_direct_upi_donation_amount_positive"),
            sa.CheckConstraint(
                "status IN ('pending', 'submitted_for_verification', 'verified', 'rejected', 'failed')",
                name="ck_direct_upi_donation_status",
            ),
            sa.UniqueConstraint("receipt", name="uq_direct_upi_donations_receipt"),
            sa.UniqueConstraint("idempotency_key", name="uq_direct_upi_donations_idempotency_key"),
            sa.UniqueConstraint("transaction_reference", name="uq_direct_upi_donations_transaction_reference"),
        )
        for name, column in (
            ("user_id", "user_id"),
            ("organization_id", "organization_id"),
            ("need_id", "need_id"),
            ("status", "status"),
        ):
            op.create_index(f"ix_direct_upi_donations_{name}", "direct_upi_donations", [column])

    if "donation_allocations" not in tables:
        op.create_table(
            "donation_allocations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("donation_id", sa.Integer(), sa.ForeignKey("direct_upi_donations.id"), nullable=False),
            sa.Column("need_id", sa.Integer(), sa.ForeignKey("needs.id"), nullable=True),
            sa.Column("amount_paise", sa.Integer(), nullable=False),
            sa.Column("outcome", sa.Text(), nullable=False),
            sa.Column("status", sa.String(12), nullable=False, server_default="confirmed"),
            sa.Column("confirmed_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("confirmed_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.CheckConstraint("amount_paise > 0", name="ck_donation_allocation_amount_positive"),
            sa.CheckConstraint("status = 'confirmed'", name="ck_donation_allocation_status"),
        )
        op.create_index("ix_donation_allocations_donation_id", "donation_allocations", ["donation_id"])
        op.create_index("ix_donation_allocations_need_id", "donation_allocations", ["need_id"])


def downgrade() -> None:
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "donation_allocations" in tables:
        op.drop_index("ix_donation_allocations_need_id", table_name="donation_allocations")
        op.drop_index("ix_donation_allocations_donation_id", table_name="donation_allocations")
        op.drop_table("donation_allocations")
    if "direct_upi_donations" in tables:
        for name in ("status", "need_id", "organization_id", "user_id"):
            op.drop_index(f"ix_direct_upi_donations_{name}", table_name="direct_upi_donations")
        op.drop_table("direct_upi_donations")
    if "organization_upi_settings" in tables:
        op.drop_index("ix_organization_upi_settings_status", table_name="organization_upi_settings")
        op.drop_index("ix_organization_upi_settings_organization_id", table_name="organization_upi_settings")
        op.drop_table("organization_upi_settings")
