import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { paths } from '../routes';
import { useAuth } from './AuthContext';

/** Renders the nested routes only for a signed-in dealer; everyone else goes to the login page. */
export function ProtectedRoute() {
  const { dealer, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <p className="d-loading" role="status">Loading your account...</p>;
  if (!dealer) return <Navigate to={paths.login} replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
