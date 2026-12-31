"""Employee schemas."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.enums import UserRole
from app.schemas.auth import normalize_role_input, validate_password_strength
from app.schemas.common import ORMModel
from app.schemas.customer import PHONE_PATTERN


class EmployeeBase(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    role: str = Field(min_length=2, max_length=60)
    phone: Optional[str] = Field(default=None, max_length=20)
    email: Optional[EmailStr] = None
    department: Optional[str] = Field(default=None, max_length=60)
    hired_on: Optional[date] = None

    @field_validator("name", "role", "department")
    @classmethod
    def _strip(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if isinstance(value, str) else value

    @field_validator("phone")
    @classmethod
    def _validate_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        cleaned = value.strip()
        if not PHONE_PATTERN.match(cleaned):
            raise ValueError("phone must contain 7-20 digits and may include + - ( ) spaces")
        return cleaned

    @field_validator("hired_on")
    @classmethod
    def _not_future(cls, value: Optional[date]) -> Optional[date]:
        if value and value > date.today():
            raise ValueError("hired_on cannot be in the future")
        return value


class EmployeeCreate(EmployeeBase):
    employee_code: Optional[str] = Field(
        default=None, max_length=20, description="Auto-generated when omitted"
    )
    create_login: bool = Field(
        default=False,
        description="When true, also create login credentials for this manager/employee",
    )
    account_role: Optional[UserRole] = Field(
        default=None,
        description="Login access role: manager or staff (employee)",
    )
    password: Optional[str] = Field(default=None, min_length=8, max_length=72)

    @field_validator("account_role", mode="before")
    @classmethod
    def _normalise_account_role(cls, value: object) -> object:
        if value is None or (isinstance(value, str) and not value.strip()):
            return None
        return normalize_role_input(value)

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value == "":
            return None
        return validate_password_strength(value)

    @model_validator(mode="after")
    def _validate_login_fields(self) -> "EmployeeCreate":
        if self.create_login or self.password:
            if not self.email:
                raise ValueError("An email address is required to create login credentials.")
            if not self.password:
                raise ValueError("A password is required to create login credentials.")
            if self.account_role == UserRole.OWNER:
                raise ValueError("Owner accounts cannot be created from the employee form.")
        return self


class EmployeeUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    role: Optional[str] = Field(default=None, min_length=2, max_length=60)
    phone: Optional[str] = Field(default=None, max_length=20)
    email: Optional[EmailStr] = None
    department: Optional[str] = Field(default=None, max_length=60)
    hired_on: Optional[date] = None
    is_active: Optional[bool] = None
    create_login: bool = False
    account_role: Optional[UserRole] = None
    password: Optional[str] = Field(default=None, min_length=8, max_length=72)

    @field_validator("name", "role", "department")
    @classmethod
    def _strip(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if isinstance(value, str) else value

    @field_validator("phone")
    @classmethod
    def _validate_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        cleaned = value.strip()
        if not PHONE_PATTERN.match(cleaned):
            raise ValueError("phone must contain 7-20 digits and may include + - ( ) spaces")
        return cleaned

    @field_validator("hired_on")
    @classmethod
    def _not_future(cls, value: Optional[date]) -> Optional[date]:
        if value and value > date.today():
            raise ValueError("hired_on cannot be in the future")
        return value

    @field_validator("account_role", mode="before")
    @classmethod
    def _normalise_account_role(cls, value: object) -> object:
        if value is None or (isinstance(value, str) and not value.strip()):
            return None
        return normalize_role_input(value)

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value == "":
            return None
        return validate_password_strength(value)


class EmployeeRead(ORMModel):
    id: int
    employee_code: str
    name: str
    role: str
    phone: Optional[str]
    email: Optional[str]
    department: Optional[str]
    hired_on: Optional[date]
    is_active: bool
    user_id: Optional[int] = None
    account_role: Optional[UserRole] = None
    has_login: bool = False
    account_active: Optional[bool] = None
    last_login_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class EmployeePerformance(BaseModel):
    """Sales performance attributed to an employee."""

    employee_id: int
    employee_code: str
    name: str
    role: str
    total_sales: int
    total_revenue: Decimal
    average_order_value: Decimal
    last_sale_at: Optional[datetime]
