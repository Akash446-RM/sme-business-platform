"""link employees to user accounts and backfill manager/staff records

Revision ID: 0002_link_employees_users
Revises: f6fa7e2489ed
Create Date: 2026-12-30 12:35:00.000000

"""
from datetime import date
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0002_link_employees_users"
down_revision: Union[str, None] = "f6fa7e2489ed"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _next_code(bind, existing_codes: set[str]) -> str:
    seq = 1
    for code in existing_codes:
        digits = "".join(ch for ch in code if ch.isdigit())
        if digits:
            seq = max(seq, int(digits) + 1)
    candidate = f"EMP{seq:04d}"
    while candidate in existing_codes:
        seq += 1
        candidate = f"EMP{seq:04d}"
    existing_codes.add(candidate)
    return candidate


def upgrade() -> None:
    with op.batch_alter_table("employees") as batch_op:
        batch_op.add_column(sa.Column("user_id", sa.Integer(), nullable=True))
        batch_op.create_index("ix_employees_user_id", ["user_id"], unique=True)
        batch_op.create_foreign_key(
            "fk_employees_user_id_users",
            "users",
            ["user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    bind = op.get_bind()
    users = sa.table(
        "users",
        sa.column("id", sa.Integer),
        sa.column("email", sa.String),
        sa.column("full_name", sa.String),
        sa.column("role", sa.String),
        sa.column("is_active", sa.Boolean),
    )
    employees = sa.table(
        "employees",
        sa.column("id", sa.Integer),
        sa.column("employee_code", sa.String),
        sa.column("name", sa.String),
        sa.column("role", sa.String),
        sa.column("email", sa.String),
        sa.column("department", sa.String),
        sa.column("hired_on", sa.Date),
        sa.column("is_active", sa.Boolean),
        sa.column("user_id", sa.Integer),
    )

    user_rows = bind.execute(
        sa.select(users.c.id, users.c.email, users.c.full_name, users.c.role, users.c.is_active)
    ).all()
    emp_rows = bind.execute(
        sa.select(employees.c.id, employees.c.employee_code, employees.c.email, employees.c.user_id)
    ).all()

    linked_user_ids = {r.user_id for r in emp_rows if r.user_id is not None}
    existing_codes = {r.employee_code for r in emp_rows if r.employee_code}
    unlinked_by_email = {
        r.email.strip().lower(): r.id
        for r in emp_rows
        if r.user_id is None and r.email
    }

    for user in user_rows:
        role_val = str(user.role).lower()
        if role_val not in {"manager", "staff"}:
            continue
        if user.id in linked_user_ids:
            continue
        email_key = (user.email or "").strip().lower()
        matched_emp_id = unlinked_by_email.pop(email_key, None)
        if matched_emp_id is not None:
            bind.execute(
                employees.update()
                .where(employees.c.id == matched_emp_id)
                .values(user_id=user.id)
            )
            linked_user_ids.add(user.id)
        else:
            is_manager = role_val == "manager"
            code = _next_code(bind, existing_codes)
            bind.execute(
                employees.insert().values(
                    employee_code=code,
                    name=user.full_name,
                    role="Store Manager" if is_manager else "Sales Executive",
                    email=email_key or None,
                    department="Operations" if is_manager else "Sales",
                    hired_on=date.today(),
                    is_active=bool(user.is_active),
                    user_id=user.id,
                )
            )
            linked_user_ids.add(user.id)


def downgrade() -> None:
    with op.batch_alter_table("employees") as batch_op:
        batch_op.drop_constraint("fk_employees_user_id_users", type_="foreignkey")
        batch_op.drop_index("ix_employees_user_id")
        batch_op.drop_column("user_id")
