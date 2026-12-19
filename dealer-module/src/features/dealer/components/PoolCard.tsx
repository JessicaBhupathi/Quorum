import { Link } from 'react-router-dom';
import { inr, POOL_STATUS_LABELS } from '../lib/format';
import { paths } from '../routes';
import type { Bid, Pool } from '../types';
import { Countdown } from './Countdown';
import { ProgressBar } from './ProgressBar';
import { BidStatusBadge } from './StatusBadge';

/** A pool as a dealer sees it: category, city and buyer count only. No buyer names or contact details. */
export function PoolCard({ pool, bid, demoOnly = false }: { pool: Pool; bid?: Bid; demoOnly?: boolean }) {
  return (
    <article className="d-card d-pool" aria-labelledby={`pool-${pool.id}`}>
      <div className="d-pool__top">
        <span className="d-chip">{pool.category}</span>
        <span className="d-chip d-chip--status">{POOL_STATUS_LABELS[pool.status]}</span>
        <Countdown closesAt={pool.closesAt} />
      </div>
      <h3 id={`pool-${pool.id}`}>{pool.title}</h3>
      <p className="d-muted">
        {pool.city}, {pool.brand ?? 'any brand'}
      </p>
      <div className="d-pool__buyers">
        <p>
          <strong>{pool.memberCount}</strong> of {pool.maxBuyers} buyers joined
        </p>
        <ProgressBar value={pool.memberCount} max={pool.maxBuyers} label={`Buyers joined in ${pool.title}`} />
      </div>
      <dl className="d-pool__facts">
        <div>
          <dt>Standard price</dt>
          <dd>{inr(pool.standardPrice)}</dd>
        </div>
        <div>
          <dt>Buyer deposit</dt>
          <dd>{inr(pool.deposit)}</dd>
        </div>
      </dl>
      <div className="d-pool__foot">
        {demoOnly ? (
          <span className="d-demo-pool-note">Demo preview ? bidding disabled</span>
        ) : (
          <>
            {bid ? <BidStatusBadge status={bid.status} /> : <span className="d-muted">No bid from you yet</span>}
            <Link className={bid ? 'd-btn d-btn--ghost' : 'd-btn'} to={paths.pool(pool.id)}>
              {bid ? 'View your bid' : 'Place a bid'}
              <span className="d-sr"> on {pool.title}</span>
            </Link>
          </>
        )}
      </div>
    </article>
  );
}
