"""Persist organization career assessments, progress, resources, mentors and sessions.

Revision ID: 20261127_career_guidance
Revises: 20261108_jobs_storage_payments
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261127_career_guidance"
down_revision: Union[str, Sequence[str], None] = "20261108_jobs_storage_payments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    have = set(sa.inspect(op.get_bind()).get_table_names())
    if "career_assessments" not in have:
        op.create_table(
            "career_assessments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
            sa.Column("interests", sa.JSON(), nullable=False),
            sa.Column("strengths", sa.JSON(), nullable=False),
            sa.Column("preferred_activities", sa.JSON(), nullable=False),
            sa.Column("education_level", sa.String(100), nullable=True),
            sa.Column("aspirations", sa.Text(), nullable=True),
            sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_career_assessments_organization_id", "career_assessments", ["organization_id"])
        op.create_index("ix_career_assessments_child_id", "career_assessments", ["child_id"])

    if "career_progress" not in have:
        op.create_table(
            "career_progress",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
            sa.Column("skill", sa.String(100), nullable=False),
            sa.Column("goal", sa.String(300), nullable=False),
            sa.Column("status", sa.String(20), nullable=False),
            sa.Column("progress_percent", sa.Integer(), nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("updated_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_career_progress_organization_id", "career_progress", ["organization_id"])
        op.create_index("ix_career_progress_child_id", "career_progress", ["child_id"])

    if "career_mentor_assignments" not in have:
        op.create_table(
            "career_mentor_assignments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
            sa.Column("volunteer_id", sa.Integer(), sa.ForeignKey("volunteers.id"), nullable=False),
            sa.Column("assigned_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("assigned_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("child_id", name="uq_career_mentor_assignment_child"),
        )
        op.create_index("ix_career_mentor_assignments_organization_id", "career_mentor_assignments", ["organization_id"])
        op.create_index("ix_career_mentor_assignments_child_id", "career_mentor_assignments", ["child_id"])
        op.create_index("ix_career_mentor_assignments_volunteer_id", "career_mentor_assignments", ["volunteer_id"])

    if "career_learning_resources" not in have:
        op.create_table(
            "career_learning_resources",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("url", sa.String(2048), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("skill_tags", sa.JSON(), nullable=False),
            sa.Column("added_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_career_learning_resources_organization_id", "career_learning_resources", ["organization_id"])

    if "career_mentor_sessions" not in have:
        op.create_table(
            "career_mentor_sessions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
            sa.Column("volunteer_id", sa.Integer(), sa.ForeignKey("volunteers.id"), nullable=False),
            sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("duration_minutes", sa.Integer(), nullable=False),
            sa.Column("agenda", sa.String(500), nullable=True),
            sa.Column("status", sa.String(20), nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_career_mentor_sessions_organization_id", "career_mentor_sessions", ["organization_id"])
        op.create_index("ix_career_mentor_sessions_child_id", "career_mentor_sessions", ["child_id"])
        op.create_index("ix_career_mentor_sessions_volunteer_id", "career_mentor_sessions", ["volunteer_id"])


def downgrade() -> None:
    op.drop_index("ix_career_mentor_sessions_volunteer_id", table_name="career_mentor_sessions")
    op.drop_index("ix_career_mentor_sessions_child_id", table_name="career_mentor_sessions")
    op.drop_index("ix_career_mentor_sessions_organization_id", table_name="career_mentor_sessions")
    op.drop_table("career_mentor_sessions")
    op.drop_index("ix_career_learning_resources_organization_id", table_name="career_learning_resources")
    op.drop_table("career_learning_resources")
    op.drop_index("ix_career_mentor_assignments_volunteer_id", table_name="career_mentor_assignments")
    op.drop_index("ix_career_mentor_assignments_child_id", table_name="career_mentor_assignments")
    op.drop_index("ix_career_mentor_assignments_organization_id", table_name="career_mentor_assignments")
    op.drop_table("career_mentor_assignments")
    op.drop_index("ix_career_progress_child_id", table_name="career_progress")
    op.drop_index("ix_career_progress_organization_id", table_name="career_progress")
    op.drop_table("career_progress")
    op.drop_index("ix_career_assessments_child_id", table_name="career_assessments")
    op.drop_index("ix_career_assessments_organization_id", table_name="career_assessments")
    op.drop_table("career_assessments")
