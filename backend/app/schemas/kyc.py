"""Pydantic schemas for Driver KYC submission and admin approval."""

from typing import Literal

from pydantic import BaseModel, Field

from app.db.base import KycStatus


class DriverKycRequest(BaseModel):
    """Driver KYC submission body."""

    license_no: str = Field(..., min_length=5, max_length=64)
    vehicle_reg: str = Field(..., min_length=5, max_length=32)
    capacity_kg: int = Field(..., gt=0, le=100000)
    capacity_cbm: float = Field(default=36.0, gt=0, le=200.0)
    doc_url: str = Field(..., min_length=1, max_length=512)


class DriverKycResponse(BaseModel):
    """Driver KYC submission response."""

    kyc_status: KycStatus


class AdminDriverKycPatchRequest(BaseModel):
    """Admin KYC approval/rejection request."""

    status: Literal["VERIFIED", "REJECTED"]


class AdminDriverKycPatchResponse(BaseModel):
    """Admin KYC approval/rejection response."""

    driver_id: int
    kyc_status: KycStatus
