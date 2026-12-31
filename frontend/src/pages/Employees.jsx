import { KeyRound, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, UserX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { employeeApi } from '../api/endpoints';
import { DataTable, Pagination, SearchInput } from '../components/ui/DataTable';
import {
  Badge,
  Card,
  ConfirmDialog,
  Field,
  Loading,
  Modal,
  PageHeader,
  Select,
  Spinner,
} from '../components/ui';
import { useToast } from '../components/ui/Toast';
import { useApi, useDebounced, usePaginatedList } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDate, formatNumber, roleLabel } from '../utils/format';

const EMPTY_FORM = {
  name: '',
  role: '',
  department: '',
  phone: '',
  email: '',
  hired_on: '',
  is_active: true,
  create_login: true,
  account_role: 'staff',
  password: '',
};

const ACCOUNT_FILTER_TABS = [
  { value: '', label: 'All team' },
  { value: 'manager', label: 'Managers' },
  { value: 'staff', label: 'Employees' },
  { value: 'unlinked', label: 'No login' },
];

export default function Employees() {
  const toast = useToast();
  const { isOwner } = useAuth();

  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [busy, setBusy] = useState(false);
  const [performanceId, setPerformanceId] = useState(null);

  const debouncedSearch = useDebounced(search);
  const { data: roles, reload: reloadRoles } = useApi(() => employeeApi.roles(), [], {
    skip: !isOwner,
  });

  const filters = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      role: role || undefined,
      account_role: accountFilter || undefined,
    }),
    [debouncedSearch, role, accountFilter],
  );
  const list = usePaginatedList(employeeApi.list, filters, 15);

  const { data: performance, loading: performanceLoading } = useApi(
    () => employeeApi.performance(performanceId),
    [performanceId],
    { skip: !performanceId },
  );

  const openCreate = (presetAccountRole = 'staff') => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      account_role: presetAccountRole,
      role: presetAccountRole === 'manager' ? 'Store Manager' : '',
      department: presetAccountRole === 'manager' ? 'Operations' : '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (employee) => {
    setEditing(employee);
    setForm({
      name: employee.name,
      role: employee.role,
      department: employee.department ?? '',
      phone: employee.phone ?? '',
      email: employee.email ?? '',
      hired_on: employee.hired_on ?? '',
      is_active: employee.is_active,
      create_login: Boolean(employee.has_login),
      account_role: employee.account_role ?? (employee.role.toLowerCase().includes('manager') ? 'manager' : 'staff'),
      password: '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const submitForm = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');

    const payload = {
      name: form.name.trim(),
      role: form.role.trim(),
      department: form.department.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      hired_on: form.hired_on || null,
    };

    try {
      if (editing) {
        payload.is_active = Boolean(form.is_active);
        if (editing.has_login) {
          payload.account_role = form.account_role;
          if (form.password) {
            payload.password = form.password;
          }
        } else if (form.create_login) {
          if (!payload.email) {
            setFormError('An email address is required to create login credentials.');
            setSaving(false);
            return;
          }
          if (!form.password) {
            setFormError('Enter a password to enable login for this team member.');
            setSaving(false);
            return;
          }
          payload.create_login = true;
          payload.account_role = form.account_role;
          payload.password = form.password;
        }
        await employeeApi.update(editing.id, payload);
        toast.success('Team member updated.');
      } else {
        if (form.create_login) {
          if (!payload.email) {
            setFormError('An email address is required to create login credentials.');
            setSaving(false);
            return;
          }
          if (!form.password) {
            setFormError('A password is required to create login credentials.');
            setSaving(false);
            return;
          }
          payload.create_login = true;
          payload.account_role = form.account_role;
          payload.password = form.password;
        }
        await employeeApi.create(payload);
        toast.success(
          form.create_login
            ? `${roleLabel(form.account_role)} added with login credentials.`
            : 'Employee record created.',
        );
      }
      setFormOpen(false);
      list.reload();
      reloadRoles();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await employeeApi.syncAccounts();
      toast.success(
        `Synced logins: ${result.linked} linked, ${result.created} created.`,
      );
      list.reload();
      reloadRoles();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSyncing(false);
    }
  };

  const confirmDeactivate = async () => {
    setBusy(true);
    try {
      await employeeApi.deactivate(deactivating.id);
      toast.success(`${deactivating.name} deactivated and login disabled.`);
      list.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeactivating(null);
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await employeeApi.remove(deleting.id);
      toast.success('Team member deleted.');
      list.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(null);
      setBusy(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="font-mono text-xs text-slate-500">{row.employee_code}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Position',
      render: (row) => (
        <div>
          <p className="text-slate-900">{row.role}</p>
          <p className="text-xs text-slate-500">{row.department || '—'}</p>
        </div>
      ),
    },
    {
      key: 'account_role',
      header: 'Login access',
      render: (row) =>
        row.has_login ? (
          <div className="space-y-0.5">
            <Badge
              className={
                row.account_role === 'manager'
                  ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200'
                  : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'
              }
            >
              {roleLabel(row.account_role)}
            </Badge>
            <p className="text-xs text-slate-500">{row.email}</p>
          </div>
        ) : (
          <Badge className="bg-amber-50 text-amber-700 ring-1 ring-amber-200">
            No login
          </Badge>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge
          className={
            row.is_active && (row.account_active ?? true)
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-slate-100 text-slate-500'
          }
        >
          {row.is_active && (row.account_active ?? true) ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'last_login_at',
      header: 'Last sign in',
      render: (row) => (
        <span className="text-xs text-slate-500">
          {row.has_login ? formatDate(row.last_login_at, { withTime: true }) : '—'}
        </span>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (row) => row.phone || '—',
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-1">
          <button
            type="button"
            className="btn-ghost px-2 py-1 text-xs"
            onClick={() => setPerformanceId(row.id)}
          >
            Performance
          </button>
          <button
            type="button"
            className="btn-ghost p-1.5"
            onClick={() => openEdit(row)}
            title="Edit details & login"
          >
            <Pencil className="h-4 w-4" />
          </button>
          {row.is_active && (
            <button
              type="button"
              className="btn-ghost p-1.5 text-amber-600 hover:bg-amber-50"
              onClick={() => setDeactivating(row)}
              title="Deactivate & disable login"
            >
              <UserX className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            className="btn-ghost p-1.5 text-red-600 hover:bg-red-50"
            onClick={() => setDeleting(row)}
            title="Delete"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Team & Staff"
        description="Owner-only directory for managers, employees, and their login credentials."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={handleSync}
              disabled={syncing}
              title="Ensure every manager and employee login has a linked record"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              Sync logins
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => openCreate('manager')}
            >
              <ShieldCheck className="h-4 w-4" />
              Add manager
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => openCreate('staff')}
            >
              <Plus className="h-4 w-4" />
              Add employee
            </button>
          </div>
        }
      />

      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-surface-border p-4">
          <div className="flex flex-wrap gap-1.5">
            {ACCOUNT_FILTER_TABS.map((tab) => (
              <button
                key={tab.value || 'all'}
                type="button"
                onClick={() => setAccountFilter(tab.value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  accountFilter === tab.value
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search by name, code, role or email…"
              className="sm:max-w-sm"
            />
            <Select
              value={role}
              onChange={(event) => setRole(event.target.value)}
              options={roles ?? []}
              placeholder="All job titles"
            />
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={list.items}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          emptyTitle="No team members found"
        />

        <Pagination
          page={list.page}
          totalPages={list.totalPages}
          total={list.total}
          pageSize={15}
          onChange={list.setPage}
        />
      </Card>

      <Modal
        open={formOpen}
        title={
          editing
            ? `Edit ${editing.name}`
            : form.account_role === 'manager'
              ? 'Add manager'
              : 'Add employee'
        }
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="employee-form" className="btn-primary" disabled={saving}>
              {saving && <Spinner className="h-4 w-4 text-white" />}
              {editing ? 'Save changes' : 'Save member'}
            </button>
          </>
        }
      >
        <form id="employee-form" onSubmit={submitForm} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </p>
          )}
          <Field label="Full name" required>
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              minLength={2}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Job title / position" required>
              <input
                className="input"
                list="role-options"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                placeholder="e.g. Store Manager, Cashier"
                required
              />
              <datalist id="role-options">
                {(roles ?? []).map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </Field>
            <Field label="Department">
              <input
                className="input"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="e.g. Operations, Sales"
              />
            </Field>
            <Field label="Phone">
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Field>
            <Field label="Email address" required={form.create_login || Boolean(editing?.has_login)}>
              <input
                type="email"
                className="input"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required={form.create_login || Boolean(editing?.has_login)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Hired on">
              <input
                type="date"
                className="input"
                value={form.hired_on}
                onChange={(e) => setForm({ ...form, hired_on: e.target.value })}
              />
            </Field>
            {editing && (
              <Field label="Status">
                <Select
                  value={form.is_active ? 'active' : 'inactive'}
                  onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}
                  options={[
                    { value: 'active', label: 'Active (can sign in)' },
                    { value: 'inactive', label: 'Inactive (login blocked)' },
                  ]}
                />
              </Field>
            )}
          </div>

          <div className="space-y-3 rounded-lg border border-surface-border bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                <KeyRound className="h-4 w-4 text-brand-600" />
                Login credentials
              </div>
              {!editing?.has_login && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={form.create_login}
                    onChange={(e) => setForm({ ...form, create_login: e.target.checked })}
                  />
                  Enable login
                </label>
              )}
            </div>

            {(form.create_login || editing?.has_login) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Login role" required>
                  <select
                    className="input w-full"
                    value={form.account_role}
                    onChange={(e) => setForm({ ...form, account_role: e.target.value })}
                  >
                    <option value="staff">Employee</option>
                    <option value="manager">Manager</option>
                  </select>
                </Field>
                <Field
                  label={editing?.has_login ? 'Reset password' : 'Password'}
                  required={!editing?.has_login}
                  hint={
                    editing?.has_login
                      ? 'Leave blank to keep existing password'
                      : 'Min 8 chars, include letter & digit'
                  }
                >
                  <input
                    type="password"
                    className="input"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    minLength={form.password ? 8 : undefined}
                    required={!editing?.has_login}
                    placeholder={editing?.has_login ? 'Unchanged' : 'Enter password'}
                    autoComplete="new-password"
                  />
                </Field>
              </div>
            )}
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(performanceId)}
        title={performance ? `${performance.name} — performance` : 'Performance'}
        onClose={() => setPerformanceId(null)}
        width="max-w-md"
      >
        {performanceLoading ? (
          <Loading />
        ) : performance ? (
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Total sales" value={formatNumber(performance.total_sales)} />
            <Stat label="Revenue" value={formatCurrency(performance.total_revenue)} />
            <Stat label="Average order" value={formatCurrency(performance.average_order_value)} />
            <Stat label="Last sale" value={formatDate(performance.last_sale_at)} />
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivating)}
        title="Deactivate team member"
        message={`Deactivate "${deactivating?.name}"? Their login account will also be disabled so they can no longer sign in.`}
        confirmLabel="Deactivate"
        busy={busy}
        onConfirm={confirmDeactivate}
        onClose={() => setDeactivating(null)}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete team member"
        message={`Delete "${deleting?.name}"? Members linked to sales cannot be deleted — deactivate them instead.`}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}
