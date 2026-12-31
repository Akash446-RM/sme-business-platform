"""Employee management business logic."""

from __future__ import annotations

import logging
from datetime import date
from decimal import Decimal
from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.core.pagination import PageParams
from app.core.security import hash_password
from app.models.employee import Employee
from app.models.enums import UserRole
from app.models.user import User
from app.repositories.employee_repository import EmployeeRepository
from app.schemas.employee import (
    EmployeeCreate,
    EmployeePerformance,
    EmployeeRead,
    EmployeeUpdate,
)

logger = logging.getLogger(__name__)

CODE_PREFIX = "EMP"


class EmployeeService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = EmployeeRepository(db)

    @staticmethod
    def to_read(employee: Employee) -> EmployeeRead:
        user = employee.user
        return EmployeeRead(
            id=employee.id,
            employee_code=employee.employee_code,
            name=employee.name,
            role=employee.role,
            phone=employee.phone,
            email=employee.email,
            department=employee.department,
            hired_on=employee.hired_on,
            is_active=employee.is_active,
            user_id=employee.user_id,
            account_role=user.role if user else None,
            has_login=user is not None,
            account_active=user.is_active if user else None,
            last_login_at=user.last_login_at if user else None,
            created_at=employee.created_at,
            updated_at=employee.updated_at,
        )

    def get(self, employee_id: int) -> Employee:
        employee = self.repo.get(employee_id)
        if employee is None:
            raise NotFoundError(f"Employee {employee_id} was not found.")
        return employee

    def get_by_user_id(self, user_id: int) -> Employee:
        employee = self.repo.get_by_user_id(user_id)
        if employee is None:
            raise NotFoundError("No employee profile is linked to this account.")
        return employee

    def list_employees(self, params: PageParams, **filters) -> Tuple[List[Employee], int]:
        return self.repo.paginate(self.repo.build_query(**filters), params)

    def roles(self) -> List[str]:
        return self.repo.roles()

    def _find_user_by_email(self, email: str) -> Optional[User]:
        return self.db.execute(
            select(User).where(func.lower(User.email) == email.strip().lower())
        ).scalar_one_or_none()

    def create(self, payload: EmployeeCreate) -> Employee:
        code = (payload.employee_code or self._generate_code()).strip().upper()
        if self.repo.get_by_code(code):
            raise ConflictError(f"Employee code '{code}' is already in use.")

        if payload.phone and self.repo.get_by_phone(payload.phone):
            raise ConflictError(f"Phone number '{payload.phone}' is already in use.")

        data = payload.model_dump(
            exclude={"employee_code", "create_login", "account_role", "password"}
        )
        if data.get("email"):
            data["email"] = str(data["email"]).strip().lower()

        wants_login = bool(payload.create_login or payload.password)
        linked_user: Optional[User] = None
        if wants_login:
            if not data.get("email") or not payload.password:
                raise ValidationError(
                    "Email address and password are required to create login credentials."
                )
            account_role = payload.account_role or (
                UserRole.MANAGER
                if "manager" in payload.role.lower()
                else UserRole.STAFF
            )
            if account_role == UserRole.OWNER:
                raise ValidationError("Owner accounts cannot be created as employees.")
            if self._find_user_by_email(data["email"]):
                raise ConflictError("A login account with this email address already exists.")
            linked_user = User(
                email=data["email"],
                full_name=data["name"],
                hashed_password=hash_password(payload.password),
                role=account_role,
                is_active=True,
            )
            self.db.add(linked_user)
            self.db.flush()

        employee = self.repo.create(
            **data,
            employee_code=code,
            is_active=True,
            user_id=linked_user.id if linked_user else None,
        )
        self.db.commit()
        logger.info(
            "Created employee %s (%s)%s",
            employee.employee_code,
            employee.name,
            f" with {linked_user.role} login" if linked_user else "",
        )
        return self.get(employee.id)

    def update(self, employee_id: int, payload: EmployeeUpdate) -> Employee:
        employee = self.get(employee_id)
        values = payload.model_dump(
            exclude_unset=True,
            exclude={"create_login", "account_role", "password"},
        )
        if values.get("email"):
            values["email"] = str(values["email"]).strip().lower()
        if values.get("phone"):
            other = self.repo.get_by_phone(values["phone"])
            if other and other.id != employee.id:
                raise ConflictError(f"Phone number '{values['phone']}' is already in use.")

        if payload.account_role == UserRole.OWNER:
            raise ValidationError("Cannot assign the owner role from employee management.")

        new_email = values.get("email", employee.email)
        new_name = values.get("name", employee.name)
        new_active = values.get("is_active", employee.is_active)

        user = employee.user
        wants_login = bool(payload.create_login or payload.password)

        if user is not None:
            # Validate email uniqueness before changing linked login email
            if new_email and new_email.strip().lower() != user.email.strip().lower():
                existing_user = self._find_user_by_email(new_email)
                if existing_user and existing_user.id != user.id:
                    raise ConflictError(
                        "Another login account already uses this email address."
                    )
                user.email = new_email.strip().lower()
            if "name" in values and new_name:
                user.full_name = new_name
            if payload.account_role is not None:
                user.role = payload.account_role
            if payload.password:
                user.hashed_password = hash_password(payload.password)
            if "is_active" in values:
                user.is_active = bool(new_active)
        elif wants_login:
            if not new_email or not payload.password:
                raise ValidationError(
                    "Email address and password are required to create login credentials."
                )
            normalised_email = new_email.strip().lower()
            existing_user = self._find_user_by_email(normalised_email)
            if existing_user is not None:
                raise ConflictError("A login account with this email address already exists.")
            account_role = payload.account_role or (
                UserRole.MANAGER
                if "manager" in (values.get("role") or employee.role).lower()
                else UserRole.STAFF
            )
            user = User(
                email=normalised_email,
                full_name=new_name,
                hashed_password=hash_password(payload.password),
                role=account_role,
                is_active=bool(new_active),
            )
            self.db.add(user)
            self.db.flush()
            employee.user_id = user.id

        self.repo.update(employee, values)
        self.db.commit()
        return self.get(employee.id)

    def delete(self, employee_id: int) -> None:
        employee = self.get(employee_id)
        if self.repo.has_sales(employee_id):
            raise ConflictError(
                "This employee is linked to recorded sales and cannot be deleted. "
                "Deactivate the record instead."
            )
        if employee.user is not None:
            employee.user.is_active = False
        self.repo.delete(employee)
        self.db.commit()

    def deactivate(self, employee_id: int) -> Employee:
        employee = self.get(employee_id)
        employee.is_active = False
        if employee.user is not None:
            employee.user.is_active = False
        self.db.commit()
        return self.get(employee.id)

    def sync_user_accounts(self) -> dict:
        """Ensure every manager and employee login has a linked Employee record."""
        users = list(
            self.db.execute(
                select(User).where(User.role.in_([UserRole.MANAGER, UserRole.STAFF]))
            ).scalars()
        )
        linked = 0
        created = 0
        for user in users:
            if self.repo.get_by_user_id(user.id) is not None:
                continue
            by_email = self.repo.get_by_email(user.email)
            if by_email is not None and by_email.user_id is None:
                by_email.user_id = user.id
                by_email.is_active = user.is_active
                linked += 1
            else:
                is_manager = user.role == UserRole.MANAGER
                employee = Employee(
                    employee_code=self._generate_code(),
                    name=user.full_name,
                    role="Store Manager" if is_manager else "Sales Executive",
                    email=user.email,
                    department="Operations" if is_manager else "Sales",
                    hired_on=date.today(),
                    is_active=user.is_active,
                    user_id=user.id,
                )
                self.db.add(employee)
                self.db.flush()
                created += 1
        self.db.commit()
        return {"linked": linked, "created": created}

    def performance(self, employee_id: int) -> EmployeePerformance:
        employee = self.get(employee_id)
        row = self.repo.performance(employee_id)
        total_sales = int(row[0] or 0) if row else 0
        total_revenue = Decimal(str(row[1] or 0)) if row else Decimal("0")
        average = (
            (total_revenue / total_sales).quantize(Decimal("0.01"))
            if total_sales
            else Decimal("0.00")
        )
        return EmployeePerformance(
            employee_id=employee.id,
            employee_code=employee.employee_code,
            name=employee.name,
            role=employee.role,
            total_sales=total_sales,
            total_revenue=total_revenue,
            average_order_value=average,
            last_sale_at=row[2] if row else None,
        )

    def _generate_code(self) -> str:
        seq = self.repo.next_code_sequence()
        while self.repo.get_by_code(f"{CODE_PREFIX}{seq:04d}") is not None:
            seq += 1
        return f"{CODE_PREFIX}{seq:04d}"
