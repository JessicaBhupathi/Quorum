
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useDealer } from '../auth/AuthContext';
import {
  refreshExpiredDealerBids,
  type DealerCreatedBid,
} from '../operations/dealerBids';
import { inr } from '../lib/format';

function formatBidDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function MyBidsPage() {
  const dealer = useDealer();
  const location = useLocation();

  const notice = (location.state as { notice?: string } | null)?.notice;

  const [createdBids, setCreatedBids] = useState<DealerCreatedBid[]>([]);

  useEffect(() => {
    setCreatedBids(refreshExpiredDealerBids(dealer.id));
  }, [dealer.id]);

  const activeCount = createdBids.filter(
    (bid) => bid.status === 'active',
  ).length;

  const expiredCount = createdBids.filter(
    (bid) => bid.status === 'expired',
  ).length;

  const companyBidNumbers = new Map<string, number>();

  return (
    <main className="dealer-operations">
      <header className="operations-page-header">
        <div>
          <p className="operations-eyebrow">DEALER WORKSPACE</p>
          <h1>My Bids</h1>
          <p>
            View and manage each of your independently created company bids.
          </p>
        </div>

        <Link
          to="/dealer/create-bid"
          className="operations-primary-link"
        >
          + Create New Bid
        </Link>
      </header>

      {notice && (
        <p className="d-notice d-notice--ok" role="status">
          {notice}
        </p>
      )}

      <section className="operations-bid-stats">
        <div className="operations-bid-stat">
          <span>Total created bids</span>
          <strong>{createdBids.length}</strong>
        </div>

        <div className="operations-bid-stat">
          <span>Active bids</span>
          <strong>{activeCount}</strong>
        </div>

        <div className="operations-bid-stat">
          <span>Expired bids</span>
          <strong>{expiredCount}</strong>
        </div>
      </section>

      <section className="operations-my-bids-section">
        <div className="operations-my-bids-heading">
          <div>
            <p className="operations-eyebrow">YOUR BID MANAGEMENT</p>
            <h2>Company Buyer Group Bids</h2>
            <p>
              Each bid is managed independently. Open a bid to view its
              associated buyer requests.
            </p>
          </div>

          <span className="operations-bid-count">
            {createdBids.length} {createdBids.length === 1 ? 'Bid' : 'Bids'}
          </span>
        </div>

        {createdBids.length === 0 ? (
          <section className="operations-form-card operations-create-intro">
            <div className="operations-create-icon">+</div>
            <h2>No bids created yet</h2>
            <p>
              You have not created any company buyer group bids.
              Create your first bid to get started.
            </p>
            <Link
              to="/dealer/create-bid"
              className="operations-primary-link"
            >
              Create your first bid
            </Link>
          </section>
        ) : (
          <div className="operations-my-bids-grid">
            {createdBids.map((bid) => {
              const companyKey = bid.companyName.trim().toLowerCase();
              const number =
                (companyBidNumbers.get(companyKey) ?? 0) + 1;

              companyBidNumbers.set(companyKey, number);

              return (
                <article
                  className="operations-created-bid-card"
                  key={bid.id}
                >
                  <div className="operations-created-bid-top">
                    <div>
                      <p className="operations-eyebrow">
                        BID #{number}
                      </p>
                      <h3>{bid.companyName}</h3>
                      <p className="operations-created-bid-location">
                        {bid.city} · {bid.buyerCount}-buyer group
                      </p>
                    </div>

                    <span
                      className={`operations-request-status is-${bid.status}`}
                    >
                      {bid.status === 'active' ? 'Active' : 'Expired'}
                    </span>
                  </div>

                  <div className="operations-created-bid-product">
                    <div>
                      <span>Product</span>
                      <strong>{bid.productName}</strong>
                    </div>
                    <div>
                      <span>Model</span>
                      <strong>{bid.modelName}</strong>
                    </div>
                  </div>

                  <div className="operations-created-bid-details">
                    <div>
                      <span>Available quantity</span>
                      <strong>{bid.quantity} units</strong>
                    </div>
                    <div>
                      <span>Unit price</span>
                      <strong>{inr(bid.unitPrice)}</strong>
                    </div>
                  </div>

                  <div className="operations-created-bid-dates">
                    <div>
                      <span>Created</span>
                      <strong>{formatBidDate(bid.createdAt)}</strong>
                    </div>
                    <div>
                      <span>Expires</span>
                      <strong>{formatBidDate(bid.expiresAt)}</strong>
                    </div>
                  </div>

                  {bid.status === 'expired' && (
                    <p className="operations-expired-message">
                      This bid has expired. Buyer requests can no longer
                      be accepted or declined.
                    </p>
                  )}

                  <div className="operations-created-bid-footer">
                    <span className="operations-bid-reference">
                      {bid.id}
                    </span>

                    <Link
                      to={`/dealer/bids/${encodeURIComponent(bid.id)}`}
                      className="operations-primary-link"
                    >
                      View bid details →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
