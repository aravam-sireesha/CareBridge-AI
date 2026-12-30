"""Track organization payment and verification changes for admin review.

Revision ID: 20261219_org_payment_updated
Revises: 20261216_career_recommendations
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261219_org_payment_updated"
down_revision: Union[str, Sequence[str], None] = "20261216_career_recommendations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("organizations")}
    if "updated_at" not in columns:
        op.add_column(
            "organizations",
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("organizations")}
    if "updated_at" in columns:
        op.drop_column("organizations", "updated_at")
