"""Extend child records with organization-managed profile fields.

Revision ID: 20261216_child_profiles
Revises: 20261127_career_guidance
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_child_profiles"
down_revision: Union[str, Sequence[str], None] = "20261127_career_guidance"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


CHILD_COLUMNS = (
    ("full_name", sa.String(200), True, None),
    ("preferred_name", sa.String(100), True, None),
    ("date_of_birth", sa.Date(), True, None),
    ("gender", sa.String(30), True, None),
    ("admission_date", sa.Date(), True, None),
    ("guardian_name", sa.String(200), True, None),
    ("guardian_contact", sa.String(50), True, None),
    ("city", sa.String(100), True, None),
    ("district", sa.String(100), True, None),
    ("state", sa.String(100), True, None),
    ("education_level", sa.String(100), True, None),
    ("school_name", sa.String(200), True, None),
    ("grade", sa.String(80), True, None),
    ("learning_strengths", sa.Text(), True, None),
    ("subjects_requiring_support", sa.Text(), True, None),
    ("educational_requirements", sa.Text(), True, None),
    ("special_talents", sa.Text(), True, None),
    ("technical_skills", sa.Text(), True, None),
    ("sports_creative_skills", sa.Text(), True, None),
    ("career_interests", sa.Text(), True, None),
    ("health_status", sa.Text(), True, None),
    ("dietary_requirements", sa.Text(), True, None),
    ("allergies", sa.Text(), True, None),
    ("accessibility_requirements", sa.Text(), True, None),
    ("special_support_requirements", sa.Text(), True, None),
    ("support_categories", sa.JSON(), True, None),
    ("support_description", sa.Text(), True, None),
    ("required_resources", sa.Text(), True, None),
    ("additional_notes", sa.Text(), True, None),
)


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("children")}
    for name, type_, _, _ in CHILD_COLUMNS:
        if name not in columns:
            op.add_column("children", sa.Column(name, type_, nullable=True))
    if "status" not in columns:
        op.add_column("children", sa.Column("status", sa.String(20), nullable=False, server_default="active"))
    if "priority" not in columns:
        op.add_column("children", sa.Column("priority", sa.String(16), nullable=False, server_default="medium"))


def downgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("children")}
    for name in ("priority", "status"):
        if name in columns:
            op.drop_column("children", name)
    for name, _, _, _ in reversed(CHILD_COLUMNS):
        if name in columns:
            op.drop_column("children", name)
