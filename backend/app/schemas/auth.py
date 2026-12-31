"""Authentication request and response schemas."""

from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.models.enums import UserRole
from app.schemas.common import ORMModel


def validate_password_strength(value: str) -> str:
    if value.strip() != value:
        raise ValueError("password must not start or end with whitespace")
    if not any(character.isalpha() for character in value):
        raise ValueError("password must contain at least one letter")
    if not any(character.isdigit() for character in value):
        raise ValueError("password must contain at least one digit")
    return value


def normalize_role_input(value: object) -> object:
    """Accept 'employee' as a friendly alias for the 'staff' role."""
    if isinstance(value, str):
        cleaned = value.strip().lower()
        if cleaned == "employee":
            return UserRole.STAFF.value
        return cleaned
    return value


def role_display_label(role: UserRole | str) -> str:
    value = str(role.value if isinstance(role, UserRole) else role).lower()
    if value == UserRole.STAFF.value:
        return "Employee"
    if value == UserRole.MANAGER.value:
        return "Manager"
    if value == UserRole.OWNER.value:
        return "Owner"
    return value.title()


class UserCreate(BaseModel):
    """Payload for registering a new account."""

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=72)
    role: UserRole = UserRole.STAFF
    # Optional linked employee profile fields when created by the owner
    job_role: Optional[str] = Field(default=None, max_length=60)
    department: Optional[str] = Field(default=None, max_length=60)
    phone: Optional[str] = Field(default=None, max_length=20)
    hired_on: Optional[date] = None
    create_employee: bool = False

    @field_validator("role", mode="before")
    @classmethod
    def _normalise_role(cls, value: object) -> object:
        return normalize_role_input(value)

    @field_validator("password")
    @classmethod
    def _password_strength(cls, value: str) -> str:
        return validate_password_strength(value)

    @field_validator("full_name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        return value.strip()


class UserLogin(BaseModel):
    """JSON login payload (the OAuth2 form flow is also supported)."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=72)
    role: Optional[UserRole] = Field(
        default=None,
        description="Expected account role (owner, manager, or staff/employee)",
    )

    @field_validator("role", mode="before")
    @classmethod
    def _normalise_role(cls, value: object) -> object:
        if value is None or (isinstance(value, str) and not value.strip()):
            return None
        return normalize_role_input(value)


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None
    new_password: Optional[str] = Field(default=None, min_length=8, max_length=72)

    @field_validator("role", mode="before")
    @classmethod
    def _normalise_role(cls, value: object) -> object:
        if value is None:
            return None
        return normalize_role_input(value)

    @field_validator("new_password")
    @classmethod
    def _password_strength(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return validate_password_strength(value)


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def _password_strength(cls, value: str) -> str:
        return validate_password_strength(value)


class UserRead(ORMModel):
    id: int
    email: EmailStr
    full_name: str
    role: UserRole
    is_active: bool
    last_login_at: Optional[datetime] = None
    created_at: datetime
    employee_id: Optional[int] = None
    employee_code: Optional[str] = None
    job_role: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    hired_on: Optional[date] = None


class Token(BaseModel):
    """Bearer token returned after a successful login."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int = Field(description="Token lifetime in seconds")
    user: UserRead
