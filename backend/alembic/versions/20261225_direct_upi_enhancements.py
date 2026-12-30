"""Enhance Direct UPI settings, donations, and add donation_audit_logs (additive).

Revision ID: 20261225_direct_upi_enhancements
Revises: 20261224_direct_upi_donations
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261225_direct_upi_enhancements"
down_revision: Union[str, Sequence[str], None] = "20261224_direct_upi_donations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _cols(table: str) -> set[str]:
    return {col["name"] for col in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "organization_upi_settings" in tables:
        have = _cols("organization_upi_settings")
        if "organization_display_name" not in have:
            op.add_column("organization_upi_settings", sa.Column("organization_display_name", sa.String(200), nullable=True))
        if "qr_image_path" not in have:
            op.add_column("organization_upi_settings", sa.Column("qr_image_path", sa.String(256), nullable=True))
        if "qr_image_content_type" not in have:
            op.add_column("organization_upi_settings", sa.Column("qr_image_content_type", sa.String(60), nullable=True))
        if "qr_document_id" not in have:
            op.add_column("organization_upi_settings", sa.Column("qr_document_id", sa.Integer(), nullable=True))

    if "direct_upi_donations" in tables:
        have = _cols("direct_upi_donations")
        if "organization_display_name" not in have:
            op.add_column("direct_upi_donations", sa.Column("organization_display_name", sa.String(200), nullable=True))
        if "purpose" not in have:
            op.add_column("direct_upi_donations", sa.Column("purpose", sa.String(120), nullable=True))
        if "payment_date" not in have:
            op.add_column("direct_upi_donations", sa.Column("payment_date", sa.Date(), nullable=True))
        if "donor_remarks" not in have:
            op.add_column("direct_upi_donations", sa.Column("donor_remarks", sa.String(500), nullable=True))
        if "verification_mode" not in have:
            op.add_column(
                "direct_upi_donations",
                sa.Column("verification_mode", sa.String(20), nullable=False, server_default="manual"),
            )
        if "provider_transaction_id" not in have:
            op.add_column("direct_upi_donations", sa.Column("provider_transaction_id", sa.String(100), nullable=True))

    if "donation_audit_logs" not in tables:
        op.create_table(
            "donation_audit_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("donation_id", sa.Integer(), sa.ForeignKey("direct_upi_donations.id"), nullable=False),
            sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("actor_role", sa.String(32), nullable=True),
            sa.Column("previous_status", sa.String(32), nullable=True),
            sa.Column("new_status", sa.String(32), nullable=False),
            sa.Column("action", sa.String(64), nullable=False),
            sa.Column("remarks", sa.String(500), nullable=True),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_donation_audit_logs_donation_id", "donation_audit_logs", ["donation_id"])
        op.create_index("ix_donation_audit_logs_action", "donation_audit_logs", ["action"])
        op.create_index("ix_donation_audit_logs_created_at", "donation_audit_logs", ["created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())

    if "donation_audit_logs" in tables:
        op.drop_index("ix_donation_audit_logs_created_at", table_name="donation_audit_logs")
        op.drop_index("ix_donation_audit_logs_action", table_name="donation_audit_logs")
        op.drop_index("ix_donation_audit_logs_donation_id", table_name="donation_audit_logs")
        op.drop_table("donation_audit_logs")

    if "direct_upi_donations" in tables:
        have = _cols("direct_upi_donations")
        for col in (
            "provider_transaction_id",
            "verification_mode",
            "donor_remarks",
            "payment_date",
            "purpose",
            "organization_display_name",
        ):
            if col in have:
                op.drop_column("direct_upi_donations", col)

    if "organization_upi_settings" in tables:
        have = _cols("organization_upi_settings")
        for col in ("qr_document_id", "qr_image_content_type", "qr_image_path", "organization_display_name"):
            if col in have:
                op.drop_column("organization_upi_settings", col)
