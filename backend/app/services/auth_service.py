"""Authentication and user account business logic."""

from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from typing import List, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.exceptions import (
    AuthenticationError,
    ConflictError,
    NotFoundError,
    ValidationError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.models.employee import Employee
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.auth import Token, UserCreate, UserRead, UserUpdate, role_display_label

logger = logging.getLogger(__name__)


class AuthService:
    """Owns every rule about accounts, credentials and tokens."""

    def __init__(self, db: Session) -> None:
        self.db = db

    @staticmethod
    def to_read(user: User) -> UserRead:
        employee = user.employee
        return UserRead(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            is_active=user.is_active,
            last_login_at=user.last_login_at,
            created_at=user.created_at,
            employee_id=employee.id if employee else None,
            employee_code=employee.employee_code if employee else None,
            job_role=employee.role if employee else None,
            department=employee.department if employee else None,
            phone=employee.phone if employee else None,
            hired_on=employee.hired_on if employee else None,
        )

    # -- queries ----------------------------------------------------------
    def get_by_email(self, email: str) -> Optional[User]:
        normalised = email.strip().lower()
        return self.db.execute(
            select(User)
            .options(selectinload(User.employee))
            .where(func.lower(User.email) == normalised)
        ).scalar_one_or_none()

    def get_by_id(self, user_id: int) -> User:
        user = self.db.execute(
            select(User)
            .options(selectinload(User.employee))
            .where(User.id == user_id)
        ).scalar_one_or_none()
        if user is None:
            raise NotFoundError(f"User {user_id} was not found.")
        return user

    def list_users(self) -> List[User]:
        return list(
            self.db.execute(
                select(User).options(selectinload(User.employee)).order_by(User.id)
            ).scalars()
        )

    def count_users(self) -> int:
        return int(self.db.execute(select(func.count(User.id))).scalar_one())

    # -- commands ---------------------------------------------------------
    def register(self, payload: UserCreate, *, allow_owner: bool = False) -> User:
        """Create a new account.

        The very first account created on a fresh installation always becomes
        the owner so the platform is usable immediately.
        """
        normalised_email = payload.email.strip().lower()
        if self.get_by_email(normalised_email):
            raise ConflictError("An account with this email address already exists.")

        role = payload.role
        if self.count_users() == 0:
            role = UserRole.OWNER
        elif role == UserRole.OWNER and not allow_owner:
            raise ValidationError("Only an existing owner can create another owner account.")

        user = User(
            email=normalised_email,
            full_name=payload.full_name,
            hashed_password=hash_password(payload.password),
            role=role,
            is_active=True,
        )
        self.db.add(user)
        self.db.flush()

        # When requested (e.g. owner adding a manager/employee from user management),
        # ensure a matching Employee record exists and is linked to this login.
        if payload.create_employee and role in {UserRole.MANAGER, UserRole.STAFF}:
            self._ensure_employee_for_user(
                user,
                job_role=payload.job_role,
                department=payload.department,
                phone=payload.phone,
                hired_on=payload.hired_on,
            )

        self.db.commit()
        self.db.refresh(user)
        logger.info("Registered user %s with role %s", user.email, user.role)
        return self.get_by_id(user.id)

    def authenticate(
        self,
        email: str,
        password: str,
        *,
        expected_role: Optional[UserRole] = None,
    ) -> User:
        """Validate credentials (and optional selected role) for an active user."""
        user = self.get_by_email(email)
        # Always run a hash comparison so timing does not reveal account existence.
        reference_hash = user.hashed_password if user else hash_password("invalid-placeholder-1")
        password_ok = verify_password(password, reference_hash)

        if user is None or not password_ok:
            raise AuthenticationError("Incorrect email or password.")
        if not user.is_active:
            raise AuthenticationError("This account has been deactivated.")
        if user.employee is not None and not user.employee.is_active:
            raise AuthenticationError("This employee profile has been deactivated.")
        if expected_role is not None and user.role != expected_role:
            selected_label = role_display_label(expected_role)
            raise AuthenticationError(
                f"This account is not registered as {selected_label}. "
                "Please select the correct role and try again."
            )

        user.last_login_at = datetime.now(timezone.utc).replace(tzinfo=None)
        self.db.commit()
        self.db.refresh(user)
        return self.get_by_id(user.id)

    def issue_token(self, user: User) -> Token:
        """Build the token response for an authenticated user."""
        access_token = create_access_token(subject=user.email, role=str(user.role))
        return Token(
            access_token=access_token,
            token_type="bearer",
            expires_in=settings.access_token_expire_minutes * 60,
            user=self.to_read(user),
        )

    def login(
        self,
        email: str,
        password: str,
        *,
        expected_role: Optional[UserRole] = None,
    ) -> Token:
        return self.issue_token(
            self.authenticate(email, password, expected_role=expected_role)
        )

    def update_user(self, user_id: int, payload: UserUpdate) -> User:
        user = self.get_by_id(user_id)
        data = payload.model_dump(exclude_unset=True)
        new_password = data.pop("new_password", None)
        if new_password:
            user.hashed_password = hash_password(new_password)
        for field, value in data.items():
            setattr(user, field, value)
        # Keep linked employee record in sync.
        if user.employee is not None:
            if "full_name" in data and data["full_name"] is not None:
                user.employee.name = data["full_name"]
            if "is_active" in data and data["is_active"] is not None:
                user.employee.is_active = bool(data["is_active"])
        self.db.commit()
        return self.get_by_id(user.id)

    def change_password(self, user: User, current_password: str, new_password: str) -> None:
        if not verify_password(current_password, user.hashed_password):
            raise AuthenticationError("The current password is incorrect.")
        if current_password == new_password:
            raise ValidationError("The new password must differ from the current password.")
        user.hashed_password = hash_password(new_password)
        self.db.commit()
        logger.info("Password changed for %s", user.email)

    def deactivate(self, user_id: int, acting_user: User) -> User:
        if user_id == acting_user.id:
            raise ValidationError("You cannot deactivate your own account.")
        user = self.get_by_id(user_id)
        user.is_active = False
        if user.employee is not None:
            user.employee.is_active = False
        self.db.commit()
        return self.get_by_id(user.id)

    def _ensure_employee_for_user(
        self,
        user: User,
        *,
        job_role: Optional[str] = None,
        department: Optional[str] = None,
        phone: Optional[str] = None,
        hired_on: Optional[date] = None,
    ) -> Employee:
        from app.repositories.employee_repository import EmployeeRepository

        emp_repo = EmployeeRepository(self.db)
        existing = emp_repo.get_by_user_id(user.id)
        if existing is not None:
            return existing
        by_email = emp_repo.get_by_email(user.email)
        if by_email is not None and by_email.user_id is None:
            by_email.user_id = user.id
            by_email.is_active = user.is_active
            return by_email
        is_manager = user.role == UserRole.MANAGER
        if phone:
            cleaned_phone = phone.strip()
            if cleaned_phone and emp_repo.get_by_phone(cleaned_phone):
                raise ConflictError(f"Phone number '{cleaned_phone}' is already in use.")
            phone = cleaned_phone or None
        employee = Employee(
            employee_code=f"EMP{emp_repo.next_code_sequence():04d}",
            name=user.full_name,
            role=(job_role or ("Store Manager" if is_manager else "Sales Executive")).strip(),
            department=(department or ("Operations" if is_manager else "Sales")).strip(),
            phone=phone,
            email=user.email,
            hired_on=hired_on or date.today(),
            is_active=user.is_active,
            user_id=user.id,
        )
        self.db.add(employee)
        self.db.flush()
        return employee
