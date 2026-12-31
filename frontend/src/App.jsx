import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import { Loading } from './components/ui';
import { ToastProvider } from './components/ui/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Alerts from './pages/Alerts';
import Analytics from './pages/Analytics';
import Assistant from './pages/Assistant';
import Customers from './pages/Customers';
import Dashboard from './pages/Dashboard';
import Employees from './pages/Employees';
import Forecasting from './pages/Forecasting';
import Inventory from './pages/Inventory';
import Login from './pages/Login';
import Products from './pages/Products';
import Reports from './pages/Reports';
import Sales from './pages/Sales';
import Settings from './pages/Settings';

/** Blocks unauthenticated access and remembers where the user was heading. */
function RequireAuth({ children }) {
  const { isAuthenticated, initialising } = useAuth();
  const location = useLocation();

  if (initialising) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loading label="Restoring your session…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return children;
}

/** Restricts sensitive routes (like employee/manager directory) to the owner. */
function RequireOwner({ children }) {
  const { isOwner } = useAuth();
  if (!isOwner) {
    return <Navigate to="/" replace />;
  }
  return children;
}

/** Restricts management pages (analytics, forecasting, reports) to owner & manager. */
function RequireManager({ children }) {
  const { isManager } = useAuth();
  if (!isManager) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="products" element={<Products />} />
              <Route path="customers" element={<Customers />} />
              <Route
                path="employees"
                element={
                  <RequireOwner>
                    <Employees />
                  </RequireOwner>
                }
              />
              <Route path="sales" element={<Sales />} />
              <Route path="inventory" element={<Inventory />} />
              <Route
                path="analytics"
                element={
                  <RequireManager>
                    <Analytics />
                  </RequireManager>
                }
              />
              <Route
                path="forecasting"
                element={
                  <RequireManager>
                    <Forecasting />
                  </RequireManager>
                }
              />
              <Route path="assistant" element={<Assistant />} />
              <Route
                path="reports"
                element={
                  <RequireManager>
                    <Reports />
                  </RequireManager>
                }
              />
              <Route path="alerts" element={<Alerts />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
