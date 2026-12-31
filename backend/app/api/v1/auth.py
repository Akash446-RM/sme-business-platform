"""Authentication endpoints."""

from __future__ import annotations

from typing import Annotated, List

from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm

from app.core.deps import (
    CurrentUser,
    DbSession,
    get_current_user,
    oauth2_scheme,
    require_owner,
)
from app.core.exceptions import AuthorizationError
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.auth import (
    PasswordChange,
    Token,
    UserCreate,
    UserLogin,
    UserRead,
    UserUpdate,
)
from app.schemas.common import Message
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["authentication"])


@router.post(
    "/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register an account (first account becomes owner; owner-only thereafter)",
)
def register(
    payload: UserCreate,
    db: DbSession,
    token: Annotated[str | None, Depends(oauth2_scheme)] = None,
) -> UserRead:
    service = AuthService(db)
    if service.count_users() > 0:
        acting_user = get_current_user(db=db, token=token)
        if acting_user.role != UserRole.OWNER:
            raise AuthorizationError(
                "Only the business owner can register new accounts."
            )
    user = service.register(payload)
    return AuthService.to_read(user)


@router.post(
    "/login",
    response_model=Token,
    summary="Login with email, password and optional role check",
)
def login(payload: UserLogin, db: DbSession) -> Token:
    return AuthService(db).login(
        payload.email, payload.password, expected_role=payload.role
    )


@router.post(
    "/token",
    response_model=Token,
    summary="OAuth2 password flow (used by the interactive docs)",
)
def login_oauth2(
    db: DbSession,
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
) -> Token:
    return AuthService(db).login(form_data.username, form_data.password)


@router.get("/me", response_model=UserRead, summary="Current authenticated user")
def read_me(db: DbSession, current_user: CurrentUser) -> UserRead:
    return AuthService.to_read(AuthService(db).get_by_id(current_user.id))


@router.post("/change-password", response_model=Message, summary="Change own password")
def change_password(
    payload: PasswordChange, db: DbSession, current_user: CurrentUser
) -> Message:
    AuthService(db).change_password(
        current_user, payload.current_password, payload.new_password
    )
    return Message(message="Password updated successfully.")


@router.get(
    "/users",
    response_model=List[UserRead],
    dependencies=[Depends(require_owner)],
    summary="List platform users (owner only)",
)
def list_users(db: DbSession) -> List[UserRead]:
    return [AuthService.to_read(user) for user in AuthService(db).list_users()]


@router.post(
    "/users",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a user account (owner only)",
)
def create_user(
    payload: UserCreate,
    db: DbSession,
    _: Annotated[User, Depends(require_owner)],
) -> UserRead:
    return AuthService.to_read(AuthService(db).register(payload, allow_owner=True))


@router.patch(
    "/users/{user_id}",
    response_model=UserRead,
    summary="Update a user account (owner only)",
)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: DbSession,
    _: Annotated[User, Depends(require_owner)],
) -> UserRead:
    return AuthService.to_read(AuthService(db).update_user(user_id, payload))


@router.delete(
    "/users/{user_id}",
    response_model=UserRead,
    summary="Deactivate a user account (owner only)",
)
def deactivate_user(
    user_id: int,
    db: DbSession,
    current_user: Annotated[User, Depends(require_owner)],
) -> UserRead:
    return AuthService.to_read(AuthService(db).deactivate(user_id, current_user))
