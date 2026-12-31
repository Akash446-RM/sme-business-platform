"""Role-based login validation and owner-only team/employee access tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from tests.conftest_helpers import API, create_product

pytestmark = pytest.mark.api


def _login(client: TestClient, email: str, password: str, role: str | None = None):
    payload: dict = {"email": email, "password": password}
    if role is not None:
        payload["role"] = role
    return client.post(f"{API}/auth/login", json=payload)


def test_role_validation_and_owner_managed_manager_and_employee(
    client: TestClient, auth_headers: dict
) -> None:
    # Owner can log in with owner role, blocked when selecting wrong role.
    assert _login(client, "owner@smedemo.com", "OwnerPass123", "owner").status_code == 200
    mismatch = _login(client, "owner@smedemo.com", "OwnerPass123", "manager")
    assert mismatch.status_code == 401
    assert "not registered as Manager" in mismatch.json()["error"]["message"]

    # Owner adds a new manager WITH login credentials.
    mgr_res = client.post(
        f"{API}/employees",
        headers=auth_headers,
        json={
            "name": "Priya Manager",
            "role": "Store Manager",
            "department": "Operations",
            "email": "priya.mgr@smedemo.com",
            "create_login": True,
            "account_role": "manager",
            "password": "ManagerPass123",
        },
    )
    assert mgr_res.status_code == 201, mgr_res.text
    mgr_emp = mgr_res.json()
    assert mgr_emp["has_login"] is True
    assert mgr_emp["account_role"] == "manager"

    # Owner adds a new employee WITH login credentials.
    emp_res = client.post(
        f"{API}/employees",
        headers=auth_headers,
        json={
            "name": "Arun Clerk",
            "role": "Sales Executive",
            "department": "Sales",
            "email": "arun.emp@smedemo.com",
            "create_login": True,
            "account_role": "staff",
            "password": "EmployeePass123",
        },
    )
    assert emp_res.status_code == 201, emp_res.text
    staff_emp = emp_res.json()
    assert staff_emp["has_login"] is True
    assert staff_emp["account_role"] == "staff"

    # Owner can filter Managers vs Employees.
    managers_page = client.get(
        f"{API}/employees", headers=auth_headers, params={"account_role": "manager"}
    ).json()
    assert [row["email"] for row in managers_page["items"]] == ["priya.mgr@smedemo.com"]

    employees_page = client.get(
        f"{API}/employees", headers=auth_headers, params={"account_role": "staff"}
    ).json()
    assert [row["email"] for row in employees_page["items"]] == ["arun.emp@smedemo.com"]

    # Manager login enforces selected role.
    assert _login(client, "priya.mgr@smedemo.com", "ManagerPass123", "owner").status_code == 401
    assert _login(client, "priya.mgr@smedemo.com", "ManagerPass123", "staff").status_code == 401
    mgr_login = _login(client, "priya.mgr@smedemo.com", "ManagerPass123", "manager")
    assert mgr_login.status_code == 200
    mgr_headers = {"Authorization": f"Bearer {mgr_login.json()['access_token']}"}
    assert mgr_login.json()["user"]["employee_id"] == mgr_emp["id"]

    # Employee login enforces selected role (accepts both 'staff' and 'employee').
    assert _login(client, "arun.emp@smedemo.com", "EmployeePass123", "owner").status_code == 401
    assert _login(client, "arun.emp@smedemo.com", "EmployeePass123", "manager").status_code == 401
    emp_login = _login(client, "arun.emp@smedemo.com", "EmployeePass123", "employee")
    assert emp_login.status_code == 200
    emp_headers = {"Authorization": f"Bearer {emp_login.json()['access_token']}"}
    assert emp_login.json()["user"]["employee_id"] == staff_emp["id"]

    # Neither manager nor employee can view other employees, leaderboard, or user accounts.
    for role_headers in (mgr_headers, emp_headers):
        assert client.get(f"{API}/employees", headers=role_headers).status_code == 403
        assert client.get(f"{API}/employees/{mgr_emp['id']}", headers=role_headers).status_code == 403
        assert client.get(f"{API}/auth/users", headers=role_headers).status_code == 403
        assert client.get(f"{API}/analytics/employees", headers=role_headers).status_code == 403

    # Manager can still do business work (e.g. create product).
    product = create_product(client, mgr_headers, sku="SKU-RBAC-001", stock=10)

    # Employee can view own profile & record a sale (auto-attributed to self).
    me_emp = client.get(f"{API}/employees/me", headers=emp_headers)
    assert me_emp.status_code == 200
    assert me_emp.json()["id"] == staff_emp["id"]

    # Record a manager sale that the employee must NOT be able to see.
    mgr_sale = client.post(
        f"{API}/sales",
        headers=mgr_headers,
        json={"items": [{"product_id": product["id"], "quantity": 1}], "payment_method": "cash"},
    )
    assert mgr_sale.status_code == 201, mgr_sale.text
    mgr_sale_id = mgr_sale.json()["sale"]["id"]

    sale = client.post(
        f"{API}/sales",
        headers=emp_headers,
        json={"items": [{"product_id": product["id"], "quantity": 2}], "payment_method": "cash"},
    )
    assert sale.status_code == 201, sale.text
    assert sale.json()["sale"]["employee_name"] == "Arun Clerk"

    # Employee sees only their own sales, blocked from viewing manager's sale.
    emp_sales = client.get(f"{API}/sales", headers=emp_headers).json()
    assert emp_sales["total"] == 1
    assert emp_sales["items"][0]["employee_name"] == "Arun Clerk"
    assert client.get(f"{API}/sales/{mgr_sale_id}", headers=emp_headers).status_code == 403
    assert len(client.get(f"{API}/sales/recent", headers=emp_headers).json()) == 1

    # Public self-registration is closed once an owner exists.
    anon_reg = client.post(
        f"{API}/auth/register",
        json={"email": "rogue@smedemo.com", "full_name": "Rogue", "password": "Password123", "role": "manager"},
    )
    assert anon_reg.status_code == 401
    emp_reg = client.post(
        f"{API}/auth/register",
        headers=emp_headers,
        json={"email": "rogue2@smedemo.com", "full_name": "Rogue2", "password": "Password123", "role": "staff"},
    )
    assert emp_reg.status_code == 403

    # Reports, forecasting demand-summary, and inventory valuation/ledger/recommendations
    # are blocked for employees, allowed for manager.
    assert client.get(f"{API}/forecasting/sales", headers=emp_headers).status_code == 403
    for path in (
        "/reports/sales",
        "/reports/revenue",
        "/reports/inventory",
        "/reports/business-summary",
        "/forecasting/demand-summary",
        "/inventory/valuation",
        "/inventory/recommendations",
        "/inventory/transactions",
    ):
        assert client.get(f"{API}{path}", headers=emp_headers).status_code == 403, path
        assert client.get(f"{API}{path}", headers=mgr_headers).status_code == 200, path

    # AI Assistant blocks employee leaderboard for non-owners & financials for employees.
    for non_owner_headers in (mgr_headers, emp_headers):
        ai_emp = client.post(
            f"{API}/ai/chat",
            headers=non_owner_headers,
            json={"question": "Who is the best employee?"},
        ).json()
        assert ai_emp["data_available"] is False
        assert "restricted to the business owner" in ai_emp["answer"]

    ai_rev = client.post(
        f"{API}/ai/chat",
        headers=emp_headers,
        json={"question": "What is our total revenue this month?"},
    ).json()
    assert ai_rev["data_available"] is False
    assert "only to the owner and managers" in ai_rev["answer"]

    # Alerts PATCH is blocked for employees.
    client.post(f"{API}/alerts/scan", headers=mgr_headers)
    open_alerts = client.get(f"{API}/alerts", headers=emp_headers).json()["items"]
    if open_alerts:
        assert (
            client.patch(
                f"{API}/alerts/{open_alerts[0]['id']}",
                headers=emp_headers,
                json={"status": "dismissed"},
            ).status_code
            == 403
        )

    my_perf = client.get(f"{API}/employees/me/performance", headers=emp_headers)
    assert my_perf.status_code == 200
    assert my_perf.json()["total_sales"] == 1

    # Deactivating an employee immediately blocks their login.
    deact = client.post(f"{API}/employees/{staff_emp['id']}/deactivate", headers=auth_headers)
    assert deact.status_code == 200
    assert deact.json()["account_active"] is False
    assert _login(client, "arun.emp@smedemo.com", "EmployeePass123", "staff").status_code == 401


def test_sync_accounts_creates_missing_manager_and_staff_records(
    client: TestClient, auth_headers: dict
) -> None:
    # Create unlinked manager & staff users directly via /auth/users
    client.post(
        f"{API}/auth/users",
        headers=auth_headers,
        json={
            "email": "legacy.mgr@smedemo.com",
            "full_name": "Legacy Manager",
            "password": "Password123",
            "role": "manager",
        },
    )
    client.post(
        f"{API}/auth/users",
        headers=auth_headers,
        json={
            "email": "legacy.staff@smedemo.com",
            "full_name": "Legacy Employee",
            "password": "Password123",
            "role": "staff",
        },
    )

    sync_res = client.post(f"{API}/employees/sync-accounts", headers=auth_headers)
    assert sync_res.status_code == 200
    assert sync_res.json()["created"] == 2

    all_emp = client.get(f"{API}/employees", headers=auth_headers).json()
    emails = {row["email"]: row["account_role"] for row in all_emp["items"]}
    assert emails["legacy.mgr@smedemo.com"] == "manager"
    assert emails["legacy.staff@smedemo.com"] == "staff"
