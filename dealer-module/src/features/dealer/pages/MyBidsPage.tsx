import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api';
import { useDealer } from '../auth/AuthContext';
import { BidStatusBadge } from '../components/StatusBadge';
import { discountPct, formatDate, inr } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { paths } from '../routes';
import type { BidStatus } from '../types';

type Filter = 'all' | BidStatus;
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'sealed', label: 'Pending' },
  { value: 'won', label: 'Approved' },
  { value: 'lost', label: 'Rejected' },
];

export function MyBidsPage() {
  const dealer = useDealer();
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice;
  const [filter, setFilter] = useState<Filter>('all');
  const { data, error, loading, reload } = useAsync(() => api.listMyBids(dealer.id), [dealer.id]);

  if (loading) return <p className="d-loading" role="status">Loading your bids...</p>;
  if (error || !data) {
    return (
      <p className="d-alert" role="alert">
        {error ?? 'Could not load your bids.'} <button className="d-link" type="button" onClick={reload}>Try again</button>
      </p>
    );
  }

  const count = (f: Filter) => (f === 'all' ? data.length : data.filter((b) => b.status === f).length);
  const shown = filter === 'all' ? data : data.filter((b) => b.status === filter);

  return (
    <>
      <h1>My bids</h1>
      {notice && <p className="d-notice d-notice--ok" role="status">{notice}</p>}
      <div className="d-chips" role="group" aria-label="Filter bids by status">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            className={filter === f.value ? 'd-chipbtn is-active' : 'd-chipbtn'}
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
          >
            {f.label} ({count(f.value)})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="d-empty">
          {data.length === 0 ? 'You have not placed any bids yet. ' : 'No bids with this status. '}
          <Link to={paths.pools}>Browse available pools</Link>
        </p>
      ) : (
        <ul className="d-list">
          {shown.map((b) => (
            <li key={b.id} className="d-card d-bid">
              <div className="d-bid__head">
                <div>
                  <h2>{b.pool.title}</h2>
                  <p className="d-muted">{b.pool.city || 'Location unavailable'} · Bid #{b.id} · Submitted {formatDate(b.submittedAt)}</p>
                </div>
                <BidStatusBadge status={b.status} />
              </div>
              <dl className="d-tiers">
                {b.tiers.map((t) => (
                  <div key={t.minBuyers}>
                    <dt>{t.minBuyers} buyers</dt>
                    <dd>{inr(t.price)} <small>({discountPct(b.pool.standardPrice, t.price)}% off)</small></dd>
                  </div>
                ))}
              </dl>
              <p className="d-muted">Standard price: {inr(b.pool.standardPrice)} · {b.pool.memberCount} buyers joined / {b.pool.maxBuyers} target</p>
              <p className="d-muted">This submitted bid is locked and cannot be edited or withdrawn.</p>
              <Link to={paths.pool(b.poolId)}>View bid details<span className="d-sr"> for {b.pool.title}</span></Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
