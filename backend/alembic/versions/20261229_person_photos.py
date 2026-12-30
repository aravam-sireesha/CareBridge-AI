"""photos for donors and volunteers"""
from alembic import op
import sqlalchemy as sa

revision = "20261229_person_photos"
down_revision = "20261029_email_verification"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "person_photos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.UniqueConstraint("kind", "person_id", name="uq_person_photo"),
    )


def downgrade():
    op.drop_table("person_photos")
