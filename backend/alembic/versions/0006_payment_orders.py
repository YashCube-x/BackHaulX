"""Add payment_orders table binding Razorpay order IDs to consignments and amounts.

Revision ID: 0006_payment_orders
Revises: 0005_v2_features
Create Date: 2026-12-10
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_payment_orders"
down_revision: Union[str, Sequence[str], None] = "0005_v2_features"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "payment_orders",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("order_id", sa.String(length=128), nullable=False),
        sa.Column("consignment_id", sa.Integer(), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=8), nullable=False, server_default="INR"),
        sa.Column("mode", sa.String(length=16), nullable=False, server_default="sandbox"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="CREATED"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["consignment_id"], ["consignments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("order_id"),
    )
    op.create_index("ix_payment_orders_order_id", "payment_orders", ["order_id"], unique=True)
    op.create_index("ix_payment_orders_consignment_id", "payment_orders", ["consignment_id"])


def downgrade() -> None:
    op.drop_index("ix_payment_orders_consignment_id", table_name="payment_orders")
    op.drop_index("ix_payment_orders_order_id", table_name="payment_orders")
    op.drop_table("payment_orders")
