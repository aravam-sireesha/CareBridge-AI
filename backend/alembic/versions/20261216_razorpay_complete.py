"""Complete Razorpay donation state fields for messages and explicit failed/cancelled support.

Revision ID: 20261216_razorpay_complete
Revises: 20261216_razorpay_direct
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_razorpay_complete"
down_revision: Union[str, Sequence[str], None] = "20261216_razorpay_direct"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    payment_columns = {column["name"] for column in inspector.get_columns("payment_transactions")}
    if "donation_message" not in payment_columns:
        op.add_column("payment_transactions", sa.Column("donation_message", sa.String(500), nullable=True))
    if "organization_transfers" in {table for table in inspector.get_table_names()}:
        transfer_columns = {column["name"] for column in inspector.get_columns("organization_transfers")}
        if "provider_event_id" not in transfer_columns:
            op.add_column("organization_transfers", sa.Column("provider_event_id", sa.String(80), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    payment_columns = {column["name"] for column in inspector.get_columns("payment_transactions")}
    if "donation_message" in payment_columns:
        op.drop_column("payment_transactions", "donation_message")
    if "organization_transfers" in {table for table in inspector.get_table_names()}:
        transfer_columns = {column["name"] for column in inspector.get_columns("organization_transfers")}
        if "provider_event_id" in transfer_columns:
            op.drop_column("organization_transfers", "provider_event_id")
