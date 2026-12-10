"""Add non-enumerable tracking_code column to consignments and backfill existing rows.

Revision ID: 0004_m2_tracking_code
Revises: 0003_m3_trip_detour_km
Create Date: 2026-12-10
"""

import secrets
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_m2_tracking_code"
down_revision: Union[str, Sequence[str], None] = "0003_m3_trip_detour_km"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


def _new_code(used: set[str]) -> str:
    while True:
        code = "BHX-" + "".join(secrets.choice(_ALPHABET) for _ in range(8))
        if code not in used:
            used.add(code)
            return code


def upgrade() -> None:
    op.add_column(
        "consignments",
        sa.Column("tracking_code", sa.String(length=20), nullable=True),
    )

    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id FROM consignments WHERE tracking_code IS NULL")).fetchall()
    used: set[str] = set()
    for (cid,) in rows:
        code = _new_code(used)
        bind.execute(
            sa.text("UPDATE consignments SET tracking_code = :code WHERE id = :cid"),
            {"code": code, "cid": cid},
        )

    with op.batch_alter_table("consignments") as batch_op:
        batch_op.alter_column("tracking_code", existing_type=sa.String(length=20), nullable=False)

    op.create_index(
        "ix_consignments_tracking_code",
        "consignments",
        ["tracking_code"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("ix_consignments_tracking_code", table_name="consignments")
    with op.batch_alter_table("consignments") as batch_op:
        batch_op.drop_column("tracking_code")
