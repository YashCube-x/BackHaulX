"""Pydantic schemas for authentication and user creation."""

from pydantic import BaseModel, EmailStr, Field

from app.db.base import KycStatus, UserRole


class RegisterRequest(BaseModel):
    """Public registration request body."""

    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=8, max_length=32)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    role: UserRole


class RegisterResponse(BaseModel):
    """Response returned after successful registration."""

    user_id: int
    role: UserRole
    access_token: str


class LoginRequest(BaseModel):
    """Login credentials using phone or email."""

    phone_or_email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class AuthUserSchema(BaseModel):
    """Authenticated user summary returned by /auth/login."""

    id: int
    name: str
    phone: str
    email: str
    role: UserRole
    kyc_status: KycStatus | None = None


class LoginResponse(BaseModel):
    """Response returned by /auth/login."""

    access_token: str
    refresh_token: str
    user: AuthUserSchema


class RefreshRequest(BaseModel):
    """Refresh token rotation request (optional in cookie mode)."""

    refresh_token: str | None = Field(default=None, min_length=10)


class LogoutRequest(BaseModel):
    """Optional refresh token to revoke alongside the active access token."""

    refresh_token: str | None = None


class AdminCreateUserRequest(BaseModel):
    """Admin-only user creation request (e.g. ADMIN, HUB_STAFF, CUSTOMER)."""

    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=8, max_length=32)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    role: UserRole
