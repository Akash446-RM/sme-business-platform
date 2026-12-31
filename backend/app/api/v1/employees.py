"""Employee and manager directory endpoints (owner only for full directory)."""

from __future__ import annotations

from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import CurrentUser, DbSession, require_owner
from app.core.pagination import Page, PageParams, page_params
from app.models.user import User
from app.schemas.common import Message
from app.schemas.employee import (
    EmployeeCreate,
    EmployeePerformance,
    EmployeeRead,
    EmployeeUpdate,
)
from app.services.employee_service import EmployeeService

router = APIRouter(prefix="/employees", tags=["employees"])

OwnerDep = Annotated[User, Depends(require_owner)]


@router.get(
    "/me",
    response_model=EmployeeRead,
    summary="Current user's linked employee profile",
)
def get_my_employee_profile(db: DbSession, current_user: CurrentUser) -> EmployeeRead:
    service = EmployeeService(db)
    return service.to_read(service.get_by_user_id(current_user.id))


@router.get(
    "/me/performance",
    response_model=EmployeePerformance,
    summary="Current user's own sales performance",
)
def my_employee_performance(
    db: DbSession, current_user: CurrentUser
) -> EmployeePerformance:
    service = EmployeeService(db)
    employee = service.get_by_user_id(current_user.id)
    return service.performance(employee.id)


@router.get("", response_model=Page[EmployeeRead], summary="List employees and managers (owner only)")
def list_employees(
    db: DbSession,
    _: OwnerDep,
    params: Annotated[PageParams, Depends(page_params)],
    search: Optional[str] = Query(None, max_length=100),
    role: Optional[str] = Query(None, max_length=60),
    department: Optional[str] = Query(None, max_length=60),
    account_role: Optional[str] = Query(
        None,
        pattern="^(owner|manager|staff|employee|unlinked)$",
        description="Filter by login access role",
    ),
    is_active: Optional[bool] = None,
    sort_by: str = Query("name", pattern="^(name|employee_code|role|hired_on|created_at)$"),
    sort_dir: str = Query("asc", pattern="^(asc|desc)$"),
) -> Page[EmployeeRead]:
    service = EmployeeService(db)
    employees, total = service.list_employees(
        params,
        search=search,
        role=role,
        department=department,
        account_role=account_role,
        is_active=is_active,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    return Page.create([service.to_read(employee) for employee in employees], total, params)


@router.get("/roles", response_model=List[str], summary="Distinct employee roles (owner only)")
def list_roles(db: DbSession, _: OwnerDep) -> List[str]:
    return EmployeeService(db).roles()


@router.post(
    "/sync-accounts",
    summary="Link or create employee records for existing manager/employee logins (owner only)",
)
def sync_accounts(db: DbSession, _: OwnerDep) -> dict:
    return EmployeeService(db).sync_user_accounts()


@router.get("/{employee_id}", response_model=EmployeeRead, summary="Get one employee (owner only)")
def get_employee(employee_id: int, db: DbSession, _: OwnerDep) -> EmployeeRead:
    service = EmployeeService(db)
    return service.to_read(service.get(employee_id))


@router.get(
    "/{employee_id}/performance",
    response_model=EmployeePerformance,
    summary="Sales performance for an employee (owner only)",
)
def employee_performance(
    employee_id: int, db: DbSession, _: OwnerDep
) -> EmployeePerformance:
    return EmployeeService(db).performance(employee_id)


@router.post(
    "",
    response_model=EmployeeRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create an employee or manager (owner only)",
)
def create_employee(payload: EmployeeCreate, db: DbSession, _: OwnerDep) -> EmployeeRead:
    service = EmployeeService(db)
    return service.to_read(service.create(payload))


@router.put("/{employee_id}", response_model=EmployeeRead, summary="Update an employee or manager (owner only)")
def update_employee(
    employee_id: int, payload: EmployeeUpdate, db: DbSession, _: OwnerDep
) -> EmployeeRead:
    service = EmployeeService(db)
    return service.to_read(service.update(employee_id, payload))


@router.post(
    "/{employee_id}/deactivate",
    response_model=EmployeeRead,
    summary="Deactivate an employee or manager and disable login (owner only)",
)
def deactivate_employee(employee_id: int, db: DbSession, _: OwnerDep) -> EmployeeRead:
    service = EmployeeService(db)
    return service.to_read(service.deactivate(employee_id))


@router.delete("/{employee_id}", response_model=Message, summary="Delete an employee (owner only)")
def delete_employee(employee_id: int, db: DbSession, _: OwnerDep) -> Message:
    EmployeeService(db).delete(employee_id)
    return Message(message="Employee deleted successfully.")
