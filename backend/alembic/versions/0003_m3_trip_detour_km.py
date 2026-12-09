"""Add detour_km column to return_trips for accurate partial-accept economics.

Revision ID: 0003_m3_trip_detour_km
Revises: 0002_m2_m4_m11_m12_logistics
Create Date: 2026-12-10
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_m3_trip_detour_km"
down_revision: Union[str, Sequence[str], None] = "0002_m2_m4_m11_m12_logistics"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "return_trips",
        sa.Column("detour_km", sa.Float(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_column("return_trips", "detour_km")
