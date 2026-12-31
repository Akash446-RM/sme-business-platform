import { AlertCircle, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Field } from '../components/ui';

const ROLE_OPTIONS = [
  {
    value: 'owner',
    label: 'Owner',
    description: 'Full access, including managers, employees & login accounts',
    placeholder: 'owner@smeplatform.com',
    demo: 'owner@smeplatform.com / Owner@12345',
  },
  {
    value: 'manager',
    label: 'Manager',
    description: 'Manage products, customers, sales, inventory & reports',
    placeholder: 'manager@smeplatform.com',
    demo: 'manager@smeplatform.com / Manager@12345',
  },
  {
    value: 'staff',
    label: 'Employee',
    description: 'Record sales and view work-related business data',
    placeholder: 'staff@smeplatform.com',
    demo: 'staff@smeplatform.com / Staff@12345',
  },
];

export default function Login() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [role, setRole] = useState('owner');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={location.state?.from ?? '/'} replace />;
  }

  const selectedRole = ROLE_OPTIONS.find((opt) => opt.value === role) ?? ROLE_OPTIONS[0];

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email.trim(), password, role);
      navigate(location.state?.from ?? '/', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-lg font-bold text-white">
            S
          </div>
          <h1 className="text-lg font-semibold text-slate-900">SME Business Platform</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with your assigned role
          </p>
        </div>

        <form onSubmit={onSubmit} className="card space-y-4 p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <Field label="Role" required hint={selectedRole.description}>
            <select
              value={role}
              onChange={(event) => {
                setRole(event.target.value);
                setError('');
              }}
              className="input w-full"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Email address" required>
            <input
              type="email"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={selectedRole.placeholder}
              autoComplete="username"
              required
            />
          </Field>

          <Field label="Password" required>
            <input
              type="password"
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </Field>

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? 'Signing in…' : `Sign in as ${selectedRole.label}`}
          </button>
        </form>

        <div className="mt-4 rounded-lg border border-surface-border bg-white p-4">
          <p className="mb-2 text-xs font-medium text-slate-700">Demo accounts</p>
          <dl className="space-y-1.5 text-xs text-slate-500">
            {ROLE_OPTIONS.map((opt) => (
              <div key={opt.value} className="flex items-center justify-between gap-2">
                <dt className="font-medium text-slate-600">{opt.label}</dt>
                <dd className="font-mono text-[11px]">{opt.demo}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}