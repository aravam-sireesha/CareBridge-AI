"""Donor display name, privacy flag, and organization index on payment transactions.

Revision ID: 20261221_payment_privacy
Revises: 20261219_org_payment_updated
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261221_payment_privacy"
down_revision: Union[str, Sequence[str], None] = "20261219_org_payment_updated"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "payment_transactions" not in set(inspector.get_table_names()):
        return
    columns = {column["name"] for column in inspector.get_columns("payment_transactions")}
    if "donor_name" not in columns:
        op.add_column("payment_transactions", sa.Column("donor_name", sa.String(120), nullable=True))
    if "share_donor_name" not in columns:
        op.add_column("payment_transactions", sa.Column("share_donor_name", sa.Boolean(), nullable=False, server_default=sa.true()))
    indexes = {index["name"] for index in inspector.get_indexes("payment_transactions")}
    if "ix_payment_transactions_organization_id" not in indexes:
        op.create_index("ix_payment_transactions_organization_id", "payment_transactions", ["organization_id"])
    if "ix_payment_transactions_status" not in indexes:
        op.create_index("ix_payment_transactions_status", "payment_transactions", ["status"])


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "payment_transactions" not in set(inspector.get_table_names()):
        return
    indexes = {index["name"] for index in inspector.get_indexes("payment_transactions")}
    if "ix_payment_transactions_status" in indexes:
        op.drop_index("ix_payment_transactions_status", table_name="payment_transactions")
    if "ix_payment_transactions_organization_id" in indexes:
        op.drop_index("ix_payment_transactions_organization_id", table_name="payment_transactions")
    columns = {column["name"] for column in inspector.get_columns("payment_transactions")}
    if "share_donor_name" in columns:
        op.drop_column("payment_transactions", "share_donor_name")
    if "donor_name" in columns:
        op.drop_column("payment_transactions", "donor_name")
