"""Add volumetric dimensions, cargo category, geofence override, disputes, ratings, and audit_logs.

Revision ID: 0005_v2_features
Revises: 0004_m2_tracking_code
Create Date: 2026-12-10
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_v2_features"
down_revision: Union[str, Sequence[str], None] = "0004_m2_tracking_code"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "driver_profiles",
        sa.Column("capacity_cbm", sa.Float(), nullable=False, server_default="36.0"),
    )
    op.add_column(
        "driver_profiles",
        sa.Column("reliability_score", sa.Float(), nullable=False, server_default="5.0"),
    )
    op.add_column(
        "driver_profiles",
        sa.Column("rating_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "driver_profiles",
        sa.Column("completed_trips_count", sa.Integer(), nullable=False, server_default="0"),
    )

    op.add_column(
        "return_trips",
        sa.Column("vehicle_capacity_cbm", sa.Float(), nullable=False, server_default="36.0"),
    )

    op.add_column("consignments", sa.Column("length_cm", sa.Float(), nullable=True))
    op.add_column("consignments", sa.Column("width_cm", sa.Float(), nullable=True))
    op.add_column("consignments", sa.Column("height_cm", sa.Float(), nullable=True))
    op.add_column(
        "consignments",
        sa.Column("volume_cbm", sa.Float(), nullable=False, server_default="1.0"),
    )
    op.add_column(
        "consignments",
        sa.Column(
            "cargo_category",
            sa.String(length=32),
            nullable=False,
            server_default="GENERAL",
        ),
    )
    op.add_column(
        "consignments",
        sa.Column("geofence_override_code", sa.String(length=16), nullable=True),
    )

    op.create_table(
        "dispute_claims",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("consignment_id", sa.Integer(), nullable=False),
        sa.Column("trip_id", sa.Integer(), nullable=True),
        sa.Column("raised_by_user_id", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(length=32), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("evidence_url", sa.String(length=512), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="OPEN"),
        sa.Column("resolution_notes", sa.Text(), nullable=True),
        sa.Column("resolved_by_admin_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["consignment_id"], ["consignments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["trip_id"], ["return_trips.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["raised_by_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resolved_by_admin_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_dispute_claims_consignment_id", "dispute_claims", ["consignment_id"])
    op.create_index("ix_dispute_claims_trip_id", "dispute_claims", ["trip_id"])
    op.create_index("ix_dispute_claims_raised_by_user_id", "dispute_claims", ["raised_by_user_id"])
    op.create_index("ix_dispute_claims_status", "dispute_claims", ["status"])

    op.create_table(
        "driver_ratings",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("consignment_id", sa.Integer(), nullable=False),
        sa.Column("trip_id", sa.Integer(), nullable=True),
        sa.Column("driver_id", sa.Integer(), nullable=False),
        sa.Column("rater_user_id", sa.Integer(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("comment", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["consignment_id"], ["consignments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["trip_id"], ["return_trips.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["driver_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["rater_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("consignment_id"),
    )
    op.create_index("ix_driver_ratings_consignment_id", "driver_ratings", ["consignment_id"], unique=True)
    op.create_index("ix_driver_ratings_trip_id", "driver_ratings", ["trip_id"])
    op.create_index("ix_driver_ratings_driver_id", "driver_ratings", ["driver_id"])
    op.create_index("ix_driver_ratings_rater_user_id", "driver_ratings", ["rater_user_id"])

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("actor_role", sa.String(length=32), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("target_type", sa.String(length=64), nullable=False),
        sa.Column("target_id", sa.String(length=64), nullable=False),
        sa.Column("details_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_audit_logs_actor_user_id", "audit_logs", ["actor_user_id"])
    op.create_index("ix_audit_logs_action", "audit_logs", ["action"])
    op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_audit_logs_created_at", table_name="audit_logs")
    op.drop_index("ix_audit_logs_action", table_name="audit_logs")
    op.drop_index("ix_audit_logs_actor_user_id", table_name="audit_logs")
    op.drop_table("audit_logs")

    op.drop_index("ix_driver_ratings_rater_user_id", table_name="driver_ratings")
    op.drop_index("ix_driver_ratings_driver_id", table_name="driver_ratings")
    op.drop_index("ix_driver_ratings_trip_id", table_name="driver_ratings")
    op.drop_index("ix_driver_ratings_consignment_id", table_name="driver_ratings")
    op.drop_table("driver_ratings")

    op.drop_index("ix_dispute_claims_status", table_name="dispute_claims")
    op.drop_index("ix_dispute_claims_raised_by_user_id", table_name="dispute_claims")
    op.drop_index("ix_dispute_claims_trip_id", table_name="dispute_claims")
    op.drop_index("ix_dispute_claims_consignment_id", table_name="dispute_claims")
    op.drop_table("dispute_claims")

    with op.batch_alter_table("consignments") as batch_op:
        batch_op.drop_column("geofence_override_code")
        batch_op.drop_column("cargo_category")
        batch_op.drop_column("volume_cbm")
        batch_op.drop_column("height_cm")
        batch_op.drop_column("width_cm")
        batch_op.drop_column("length_cm")

    with op.batch_alter_table("return_trips") as batch_op:
        batch_op.drop_column("vehicle_capacity_cbm")

    with op.batch_alter_table("driver_profiles") as batch_op:
        batch_op.drop_column("completed_trips_count")
        batch_op.drop_column("rating_count")
        batch_op.drop_column("reliability_score")
        batch_op.drop_column("capacity_cbm")
