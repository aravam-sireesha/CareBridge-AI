"""merge direct UPI and person photos migrations

Revision ID: 72b186d1c390
Revises: 20261228_upi_status_expired, 20261229_person_photos
Create Date: 2026-12-30 10:43:31.932427

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '72b186d1c390'
down_revision: Union[str, Sequence[str], None] = ('20261228_upi_status_expired', '20261229_person_photos')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
