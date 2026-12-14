import { Link } from 'react-router-dom';
import { api } from '../api';
import { useDealer } from '../auth/AuthContext';
import { PoolCard } from '../components/PoolCard';
import { BidStatusBadge } from '../components/StatusBadge';
import { discountPct, formatDate, inr, timeLeft } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { paths } from '../routes';

export function DashboardPage() {
  const dealer = useDealer();
  const { data, error, loading, reload } = useAsync(
    () => Promise.all([api.listPools(), api.listMyBids(dealer.id)]),
    [dealer.id],
  );

  if (loading) return <p className="d-loading" role="status">Loading your dashboard...</p>;
  if (error || !data) {
    return (
      <div className="d-alert" role="alert">
        {error ?? 'Could not load the dashboard.'} <button className="d-link" type="button" onClick={reload}>Try again</button>
      </div>
    );
  }

  const [pools, bids] = data;
  const bidByPool = new Map(bids.map((b) => [b.poolId, b]));
  const closingSoon = pools.filter((p) => timeLeft(p.closesAt).urgent);
  const stats = [
    { label: 'Open pools to bid on', value: pools.length },
    { label: 'Closing within 48 hours', value: closingSoon.length },
    { label: 'Pending bids', value: bids.filter((b) => b.status === 'sealed').length },
    { label: 'Approved bids', value: bids.filter((b) => b.status === 'won').length },
    { label: 'Rejected bids', value: bids.filter((b) => b.status === 'lost').length },
  ];
  const soonest = [...pools].sort((a, b) => a.closesAt.localeCompare(b.closesAt)).slice(0, 3);

  return (
    <>
      <h1>Welcome back, {dealer.ownerName}</h1>
      <p className="d-muted">{dealer.businessName}, {dealer.city}</p>

      {!dealer.verified && (
        <p className="d-notice" role="status">
          Your business is waiting for admin verification. You can browse pools now. Bidding opens as soon as you are approved.
        </p>
      )}

      <p className="d-actions-row">
        <Link className="d-btn" to={paths.verify}>Verify a buyer's code</Link>
      </p>

      <ul className="d-stats" aria-label="Your numbers">
        {stats.map((s) => (
          <li key={s.label} className="d-card d-stat">
            <strong>{s.value}</strong>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>

      <section aria-labelledby="soon-h">
        <div className="d-section-head">
          <h2 id="soon-h">Pools closing soonest</h2>
          <Link to={paths.pools}>See all pools</Link>
        </div>
        {soonest.length === 0 ? (
          <p className="d-empty">No pools are open right now. New pools appear here as buyers start them.</p>
        ) : (
          <div className="d-grid-cards">{soonest.map((p) => <PoolCard key={p.id} pool={p} bid={bidByPool.get(p.id)} />)}</div>
        )}
      </section>

      <section aria-labelledby="recent-h">
        <div className="d-section-head">
          <h2 id="recent-h">Your latest bids</h2>
          <Link to={paths.bids}>See all bids</Link>
        </div>
        {bids.length === 0 ? (
          <p className="d-empty">You have not placed a bid yet. Open a pool and set your prices for 5, 10, 15 and 20 buyers.</p>
        ) : (
          <ul className="d-list">
            {bids.slice(0, 3).map((b) => {
              const top = b.tiers[b.tiers.length - 1];
              return (
                <li key={b.id} className="d-card d-row">
                  <div>
                    <strong>{b.pool.title}</strong>
                    <p className="d-muted">{b.pool.city}, sent {formatDate(b.submittedAt)}</p>
                  </div>
                  <p>{inr(top.price)} at {top.minBuyers} buyers, {discountPct(b.pool.standardPrice, top.price)}% below standard</p>
                  <BidStatusBadge status={b.status} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
