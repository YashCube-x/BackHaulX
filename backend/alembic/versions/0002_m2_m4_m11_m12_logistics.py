"""Create logistics tables (return_trips, consignments, trip_assignments, pod_records, escrow_ledger, hub_scans).

Revision ID: 0002_m2_m4_m11_m12_logistics
Revises: 0001_m1_users_driver_profiles
Create Date: 2026-12-09
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.types import geo_column

revision: str = "0002_m2_m4_m11_m12_logistics"
down_revision: Union[str, Sequence[str], None] = "0001_m1_users_driver_profiles"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"
    if is_pg:
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis")

    op.create_table(
        "return_trips",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("driver_id", sa.Integer(), nullable=False),
        sa.Column("origin_name", sa.String(length=200), nullable=False),
        sa.Column("origin_lat", sa.Float(), nullable=False),
        sa.Column("origin_lon", sa.Float(), nullable=False),
        sa.Column("dest_name", sa.String(length=200), nullable=False),
        sa.Column("dest_lat", sa.Float(), nullable=False),
        sa.Column("dest_lon", sa.Float(), nullable=False),
        sa.Column("vehicle_capacity_kg", sa.Integer(), nullable=False),
        sa.Column("deadline_minutes", sa.Integer(), nullable=False),
        sa.Column("buffer_meters", sa.Integer(), nullable=False, server_default="15000"),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("route_polyline", sa.Text(), nullable=True),
        sa.Column("route_geom", geo_column("LINESTRING", srid=4326), nullable=True),
        sa.Column("baseline_distance_km", sa.Float(), nullable=False, server_default="0"),
        sa.Column("baseline_duration_min", sa.Float(), nullable=False, server_default="0"),
        sa.Column("gross_billing_inr", sa.Float(), nullable=False, server_default="0"),
        sa.Column("detour_cost_inr", sa.Float(), nullable=False, server_default="0"),
        sa.Column("net_profit_inr", sa.Float(), nullable=False, server_default="0"),
        sa.Column("advance_60_pct_inr", sa.Float(), nullable=False, server_default="0"),
        sa.Column("route_steps_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("matched_consignment_ids_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("last_lat", sa.Float(), nullable=True),
        sa.Column("last_lon", sa.Float(), nullable=True),
        sa.Column("last_speed_kmh", sa.Float(), nullable=True),
        sa.Column("last_heading", sa.Float(), nullable=True),
        sa.Column("last_location_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("eta_minutes", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["driver_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_return_trips_driver_id", "return_trips", ["driver_id"])
    op.create_index("ix_return_trips_status", "return_trips", ["status"])

    op.create_table(
        "consignments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("shipper_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("weight_kg", sa.Integer(), nullable=False),
        sa.Column("pickup_name", sa.String(length=200), nullable=False),
        sa.Column("pickup_lat", sa.Float(), nullable=False),
        sa.Column("pickup_lon", sa.Float(), nullable=False),
        sa.Column("dropoff_name", sa.String(length=200), nullable=False),
        sa.Column("dropoff_lat", sa.Float(), nullable=False),
        sa.Column("dropoff_lon", sa.Float(), nullable=False),
        sa.Column("pickup_geom", geo_column("POINT", srid=4326), nullable=True),
        sa.Column("dropoff_geom", geo_column("POINT", srid=4326), nullable=True),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("window_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("market_rate_inr", sa.Float(), nullable=False),
        sa.Column("offered_rate", sa.Float(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("pickup_otp", sa.String(length=8), nullable=False),
        sa.Column("delivery_otp", sa.String(length=8), nullable=False),
        sa.Column("otp_failed_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("assigned_trip_id", sa.Integer(), nullable=True),
        sa.Column("settlement_status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["shipper_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["assigned_trip_id"], ["return_trips.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_consignments_shipper_id", "consignments", ["shipper_id"])
    op.create_index("ix_consignments_status", "consignments", ["status"])
    op.create_index("ix_consignments_assigned_trip_id", "consignments", ["assigned_trip_id"])

    if is_pg:
        op.execute("CREATE INDEX ix_return_trips_route_geom ON return_trips USING GIST (route_geom)")
        op.execute("CREATE INDEX ix_consignments_pickup_geom ON consignments USING GIST (pickup_geom)")
        op.execute("CREATE INDEX ix_consignments_dropoff_geom ON consignments USING GIST (dropoff_geom)")

    op.create_table(
        "trip_assignments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("trip_id", sa.Integer(), nullable=False),
        sa.Column("consignment_id", sa.Integer(), nullable=False),
        sa.Column("sequence_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("pickup_seq", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("dropoff_seq", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("detour_km", sa.Float(), nullable=False, server_default="0"),
        sa.Column("allocated_revenue_inr", sa.Float(), nullable=False, server_default="0"),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["trip_id"], ["return_trips.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["consignment_id"], ["consignments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("consignment_id"),
    )
    op.create_index("ix_trip_assignments_trip_id", "trip_assignments", ["trip_id"])
    op.create_index("ix_trip_assignments_consignment_id", "trip_assignments", ["consignment_id"], unique=True)

    op.create_table(
        "pod_records",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("consignment_id", sa.Integer(), nullable=False),
        sa.Column("trip_id", sa.Integer(), nullable=False),
        sa.Column("driver_id", sa.Integer(), nullable=False),
        sa.Column("pickup_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("pickup_lat", sa.Float(), nullable=True),
        sa.Column("pickup_lon", sa.Float(), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("delivery_lat", sa.Float(), nullable=True),
        sa.Column("delivery_lon", sa.Float(), nullable=True),
        sa.Column("pod_photo_url", sa.String(length=512), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["consignment_id"], ["consignments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["trip_id"], ["return_trips.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["driver_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("consignment_id"),
    )
    op.create_index("ix_pod_records_consignment_id", "pod_records", ["consignment_id"], unique=True)
    op.create_index("ix_pod_records_trip_id", "pod_records", ["trip_id"])
    op.create_index("ix_pod_records_driver_id", "pod_records", ["driver_id"])

    op.create_table(
        "escrow_ledger",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("consignment_id", sa.Integer(), nullable=True),
        sa.Column("trip_id", sa.Integer(), nullable=True),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("event_type", sa.String(length=32), nullable=False),
        sa.Column("amount_inr", sa.Float(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("gateway_ref", sa.String(length=128), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="COMPLETED"),
        sa.Column("metadata_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["consignment_id"], ["consignments.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["trip_id"], ["return_trips.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("idempotency_key"),
    )
    op.create_index("ix_escrow_ledger_consignment_id", "escrow_ledger", ["consignment_id"])
    op.create_index("ix_escrow_ledger_trip_id", "escrow_ledger", ["trip_id"])
    op.create_index("ix_escrow_ledger_user_id", "escrow_ledger", ["user_id"])

    op.create_table(
        "hub_scans",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("consignment_id", sa.Integer(), nullable=False),
        sa.Column("hub_staff_id", sa.Integer(), nullable=False),
        sa.Column("hub_name", sa.String(length=120), nullable=False),
        sa.Column("scan_type", sa.String(length=16), nullable=False),
        sa.Column("lat", sa.Float(), nullable=True),
        sa.Column("lon", sa.Float(), nullable=True),
        sa.Column("notes", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["consignment_id"], ["consignments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["hub_staff_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_hub_scans_consignment_id", "hub_scans", ["consignment_id"])
    op.create_index("ix_hub_scans_hub_staff_id", "hub_scans", ["hub_staff_id"])


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    op.drop_index("ix_hub_scans_hub_staff_id", table_name="hub_scans")
    op.drop_index("ix_hub_scans_consignment_id", table_name="hub_scans")
    op.drop_table("hub_scans")

    op.drop_index("ix_escrow_ledger_user_id", table_name="escrow_ledger")
    op.drop_index("ix_escrow_ledger_trip_id", table_name="escrow_ledger")
    op.drop_index("ix_escrow_ledger_consignment_id", table_name="escrow_ledger")
    op.drop_table("escrow_ledger")

    op.drop_index("ix_pod_records_driver_id", table_name="pod_records")
    op.drop_index("ix_pod_records_trip_id", table_name="pod_records")
    op.drop_index("ix_pod_records_consignment_id", table_name="pod_records")
    op.drop_table("pod_records")

    op.drop_index("ix_trip_assignments_consignment_id", table_name="trip_assignments")
    op.drop_index("ix_trip_assignments_trip_id", table_name="trip_assignments")
    op.drop_table("trip_assignments")

    if is_pg:
        op.execute("DROP INDEX IF EXISTS ix_consignments_dropoff_geom")
        op.execute("DROP INDEX IF EXISTS ix_consignments_pickup_geom")
        op.execute("DROP INDEX IF EXISTS ix_return_trips_route_geom")

    op.drop_index("ix_consignments_assigned_trip_id", table_name="consignments")
    op.drop_index("ix_consignments_status", table_name="consignments")
    op.drop_index("ix_consignments_shipper_id", table_name="consignments")
    op.drop_table("consignments")

    op.drop_index("ix_return_trips_status", table_name="return_trips")
    op.drop_index("ix_return_trips_driver_id", table_name="return_trips")
    op.drop_table("return_trips")
