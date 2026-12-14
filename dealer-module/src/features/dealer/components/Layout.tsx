import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { paths } from '../routes';
import { VerifiedBadge } from './StatusBadge';

export function Layout() {
  const { dealer, signOut } = useAuth();
  const navigate = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? 'd-nav__link is-active' : 'd-nav__link');

  return (
    <>
      <a className="d-skip" href="#dealer-main">Skip to content</a>
      <header className="d-header">
        <div className="d-header__inner">
          <span className="d-brand">BulkBuy <small>Dealer portal</small></span>
          <nav className="d-nav" aria-label="Dealer navigation">
            <NavLink to={paths.dashboard} className={link}>Dashboard</NavLink>
            <NavLink to={paths.pools} className={link}>Available pools</NavLink>
            <NavLink to={paths.bids} className={link}>My bids</NavLink>
            <NavLink to={paths.verify} className={link}>Verify buyer</NavLink>
          </nav>
          <div className="d-user">
            <span className="d-user__name">{dealer?.businessName}</span>
            {dealer && <VerifiedBadge verified={dealer.verified} />}
            <button
              type="button"
              className="d-btn d-btn--light"
              onClick={async () => {
                await signOut();
                navigate(paths.login, { replace: true });
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main id="dealer-main" className="d-main" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
