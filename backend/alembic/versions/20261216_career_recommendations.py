"""Persist rule-based, organization-reviewed career pathway recommendations.

Revision ID: 20261216_career_recommendations
Revises: 20261216_razorpay_complete
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_career_recommendations"
down_revision: Union[str, Sequence[str], None] = "20261216_razorpay_complete"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    if "career_pathway_recommendations" not in tables:
        op.create_table(
            "career_pathway_recommendations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
            sa.Column("child_id", sa.Integer(), sa.ForeignKey("children.id"), nullable=False),
            sa.Column("assessment_id", sa.Integer(), sa.ForeignKey("career_assessments.id"), nullable=False),
            sa.Column("career_key", sa.String(100), nullable=False),
            sa.Column("career_title", sa.String(200), nullable=False),
            sa.Column("category", sa.String(100), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("required_skills", sa.JSON(), nullable=False),
            sa.Column("education_pathways", sa.JSON(), nullable=False),
            sa.Column("beginner_roadmap", sa.JSON(), nullable=False),
            sa.Column("learning_resources", sa.JSON(), nullable=False),
            sa.Column("official_information_sources", sa.JSON(), nullable=False),
            sa.Column("matching_factors", sa.JSON(), nullable=False),
            sa.Column("match_explanation", sa.Text(), nullable=False),
            sa.Column("skills_to_develop", sa.JSON(), nullable=False),
            sa.Column("alternative_careers", sa.JSON(), nullable=False),
            sa.Column("score", sa.Integer(), nullable=False),
            sa.Column("engine_version", sa.String(40), nullable=False),
            sa.Column("review_status", sa.String(20), nullable=False, server_default="pending"),
            sa.Column("review_notes", sa.Text(), nullable=True),
            sa.Column("reviewed_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("assessment_id", "career_key", name="uq_career_pathway_assessment_career"),
            sa.CheckConstraint(
                "review_status IN ('pending', 'approved', 'rejected')",
                name="ck_career_pathway_review_status",
            ),
        )
        op.create_index(
            "ix_career_pathway_recommendations_organization_id",
            "career_pathway_recommendations",
            ["organization_id"],
        )
        op.create_index(
            "ix_career_pathway_recommendations_child_id",
            "career_pathway_recommendations",
            ["child_id"],
        )
        op.create_index(
            "ix_career_pathway_recommendations_assessment_id",
            "career_pathway_recommendations",
            ["assessment_id"],
        )

    progress_columns = {column["name"] for column in inspector.get_columns("career_progress")}
    if "source_recommendation_id" not in progress_columns:
        op.add_column(
            "career_progress",
            sa.Column("source_recommendation_id", sa.Integer(), nullable=True),
        )
        bind = op.get_bind()
        if getattr(getattr(bind, "dialect", None), "name", None) != "sqlite":
            op.create_foreign_key(
                "fk_career_progress_source_recommendation",
                "career_progress",
                "career_pathway_recommendations",
                ["source_recommendation_id"],
                ["id"],
            )
    if "source_step_index" not in progress_columns:
        op.add_column("career_progress", sa.Column("source_step_index", sa.Integer(), nullable=True))
    indexes = {index["name"] for index in sa.inspect(op.get_bind()).get_indexes("career_progress")}
    if "uq_career_progress_recommendation_step" not in indexes:
        op.create_index(
            "uq_career_progress_recommendation_step",
            "career_progress",
            ["source_recommendation_id", "source_step_index"],
            unique=True,
        )


def downgrade() -> None:
    op.drop_index("uq_career_progress_recommendation_step", table_name="career_progress")
    op.drop_column("career_progress", "source_step_index")
    op.drop_column("career_progress", "source_recommendation_id")
    op.drop_index("ix_career_pathway_recommendations_assessment_id", table_name="career_pathway_recommendations")
    op.drop_index("ix_career_pathway_recommendations_child_id", table_name="career_pathway_recommendations")
    op.drop_index("ix_career_pathway_recommendations_organization_id", table_name="career_pathway_recommendations")
    op.drop_table("career_pathway_recommendations")
