"""User and DriverProfile ORM models."""

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Integer, String, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, KycStatus, UserRole


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """Registered platform user across all 5 BackHaulX roles."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    phone_normalized: Mapped[str] = mapped_column(
        String(32), unique=True, nullable=False, index=True
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role_enum", native_enum=False),
        nullable=False,
    )
    notification_opt_in: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    driver_profile: Mapped["DriverProfile | None"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )


class DriverProfile(Base):
    """Driver vehicle details and KYC verification state."""

    __tablename__ = "driver_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    license_no: Mapped[str | None] = mapped_column(String(64), nullable=True)
    vehicle_reg: Mapped[str | None] = mapped_column(String(32), nullable=True)
    vehicle_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    capacity_kg: Mapped[int | None] = mapped_column(Integer, nullable=True)
    capacity_cbm: Mapped[float] = mapped_column(Float, default=36.0, nullable=False)
    reliability_score: Mapped[float] = mapped_column(Float, default=5.0, nullable=False)
    rating_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completed_trips_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    doc_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    kyc_status: Mapped[KycStatus] = mapped_column(
        Enum(KycStatus, name="kyc_status_enum", native_enum=False),
        default=KycStatus.PENDING,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    user: Mapped[User] = relationship(back_populates="driver_profile")
