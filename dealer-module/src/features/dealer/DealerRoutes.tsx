import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MyBidsPage } from './pages/MyBidsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OfferPage } from './pages/OfferPage';
import { PoolBidPage } from './pages/PoolBidPage';
import { PoolsPage } from './pages/PoolsPage';
import { PurchasePage } from './pages/PurchasePage';
import { PurchaseSuccessPage } from './pages/PurchaseSuccessPage';
import { RegisterPage } from './pages/RegisterPage';
import { VerifyPage } from './pages/VerifyPage';
import { paths } from './routes';

import CompanyPoolsPage from './operations/CompanyPoolsPage';
import CompanyPoolBidPage from './operations/CompanyPoolBidPage';
import AwardsOrdersPage from './operations/AwardsOrdersPage';
import SettlementsPage from './operations/SettlementsPage';

import './dealer.css';

/** Mount this at `/dealer/*` in the merged app. */
export function DealerRoutes() {
  return (
    <AuthProvider>
      <div className="dealer-app">
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route
                index
                element={<Navigate to={paths.dashboard} replace />}
              />

              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="pools" element={<PoolsPage />} />
              <Route path="pools/:poolId" element={<PoolBidPage />} />
              <Route path="bids" element={<MyBidsPage />} />

              <Route path="company-pools" element={<CompanyPoolsPage />} />
              <Route
                path="company-pools/:poolId"
                element={<CompanyPoolBidPage />}
              />
              <Route path="awards" element={<AwardsOrdersPage />} />
              <Route path="settlements" element={<SettlementsPage />} />

              <Route path="verify" element={<VerifyPage />} />
              <Route path="offers/:offerId" element={<OfferPage />} />
              <Route
                path="offers/:offerId/purchase"
                element={<PurchasePage />}
              />
              <Route
                path="offers/:offerId/confirmed"
                element={<PurchaseSuccessPage />}
              />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </div>
    </AuthProvider>
  );
}