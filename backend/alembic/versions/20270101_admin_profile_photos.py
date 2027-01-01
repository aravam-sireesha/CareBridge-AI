"""Add contact, description, and private photo path fields to donor and volunteer profiles."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20270101_admin_profile_photos"
down_revision: Union[str, Sequence[str], None] = "72b186d1c390"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_COLUMNS = {
    "donors": (
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("profile_photo_path", sa.String(length=512), nullable=True),
    ),
    "volunteers": (
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("profile_photo_path", sa.String(length=512), nullable=True),
    ),
}


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    for table, columns in _COLUMNS.items():
        if table not in tables:
            continue
        existing = {column["name"] for column in inspector.get_columns(table)}
        for column in columns:
            if column.name not in existing:
                op.add_column(table, column)


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    for table, columns in reversed(tuple(_COLUMNS.items())):
        if table not in tables:
            continue
        existing = {column["name"] for column in inspector.get_columns(table)}
        for column in reversed(columns):
            if column.name in existing:
                op.drop_column(table, column.name)
