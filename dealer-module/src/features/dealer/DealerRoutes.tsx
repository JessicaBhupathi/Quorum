import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MyBidsPage } from './pages/MyBidsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PoolBidPage } from './pages/PoolBidPage';
import { PoolsPage } from './pages/PoolsPage';
import { RegisterPage } from './pages/RegisterPage';
import { paths } from './routes';
import './dealer.css';

/** Mount this at `/dealer/*` in the merged app: <Route path="/dealer/*" element={<DealerRoutes />} /> */
export function DealerRoutes() {
  return (
    <AuthProvider>
      <div className="dealer-app">
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route index element={<Navigate to={paths.dashboard} replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="pools" element={<PoolsPage />} />
              <Route path="pools/:poolId" element={<PoolBidPage />} />
              <Route path="bids" element={<MyBidsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </div>
    </AuthProvider>
  );
}
