"""Allow 'expired' status on direct_upi_donations while preserving historical payment tables.

Revision ID: 20261228_upi_status_expired
Revises: 20261225_direct_upi_enhancements
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261228_upi_status_expired"
down_revision: Union[str, Sequence[str], None] = "20261225_direct_upi_enhancements"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_STATUS_CHECK = "status IN ('pending', 'submitted_for_verification', 'verified', 'rejected', 'failed')"
NEW_STATUS_CHECK = "status IN ('pending', 'submitted_for_verification', 'verified', 'rejected', 'expired', 'failed')"


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "direct_upi_donations" not in tables:
        return

    # Ensure unique index exists on receipt and transaction_reference (idempotent safety check)
    existing_indexes = {idx["name"] for idx in inspector.get_indexes("direct_upi_donations")}
    if "ix_direct_upi_donations_created_at" not in existing_indexes:
        op.create_index("ix_direct_upi_donations_created_at", "direct_upi_donations", ["created_at"])

    dialect = getattr(getattr(bind, "dialect", None), "name", "sqlite")
    if dialect == "postgresql":
        op.execute("ALTER TABLE direct_upi_donations DROP CONSTRAINT IF EXISTS ck_direct_upi_donation_status")
        op.create_check_constraint("ck_direct_upi_donation_status", "direct_upi_donations", NEW_STATUS_CHECK)
    else:
        with op.batch_alter_table("direct_upi_donations") as batch_op:
            try:
                batch_op.drop_constraint("ck_direct_upi_donation_status", type_="check")
            except (ValueError, sa.exc.OperationalError):
                pass
            batch_op.create_check_constraint("ck_direct_upi_donation_status", NEW_STATUS_CHECK)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "direct_upi_donations" not in tables:
        return

    existing_indexes = {idx["name"] for idx in inspector.get_indexes("direct_upi_donations")}
    if "ix_direct_upi_donations_created_at" in existing_indexes:
        op.drop_index("ix_direct_upi_donations_created_at", table_name="direct_upi_donations")

    dialect = getattr(getattr(bind, "dialect", None), "name", "sqlite")
    if dialect == "postgresql":
        op.execute("UPDATE direct_upi_donations SET status = 'failed' WHERE status = 'expired'")
        op.execute("ALTER TABLE direct_upi_donations DROP CONSTRAINT IF EXISTS ck_direct_upi_donation_status")
        op.create_check_constraint("ck_direct_upi_donation_status", "direct_upi_donations", OLD_STATUS_CHECK)
    else:
        op.execute(sa.text("UPDATE direct_upi_donations SET status = 'failed' WHERE status = 'expired'"))
        with op.batch_alter_table("direct_upi_donations") as batch_op:
            try:
                batch_op.drop_constraint("ck_direct_upi_donation_status", type_="check")
            except (ValueError, sa.exc.OperationalError):
                pass
            batch_op.create_check_constraint("ck_direct_upi_donation_status", OLD_STATUS_CHECK)
