
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDealer } from '../auth/AuthContext';
import {
  refreshExpiredDealerBids,
  type DealerCreatedBid,
} from './dealerBids';
import {
  ensureDemoBuyerRequestsForBid,
  getBuyerRequests,
  saveBuyerRequests,
  type BuyerRequest,
  type BuyerRequestStatus,
} from './buyerRequests';
import { formatOperationsCurrency } from './calculations';

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function statusLabel(status: BuyerRequestStatus): string {
  if (status === 'accepted') return 'Accepted';
  if (status === 'declined') return 'Declined';
  return 'Pending response';
}

export default function DealerBidDetailsPage() {
  const { dealerBidId } = useParams<{ dealerBidId: string }>();
  const dealer = useDealer();

  const [bid, setBid] = useState<DealerCreatedBid | null>(null);
  const [requests, setRequests] = useState<BuyerRequest[]>([]);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dealerBidId) return;

    const updatedBids = refreshExpiredDealerBids(dealer.id);
    const selectedBid = updatedBids.find(
      (item) => item.id === dealerBidId,
    );

    if (!selectedBid) {
      setBid(null);
      setRequests([]);
      return;
    }

    setBid(selectedBid);

    ensureDemoBuyerRequestsForBid(dealer.id, selectedBid);

    const allRequests = getBuyerRequests(dealer.id);

    setRequests(
      allRequests.filter((request) => request.bidId === selectedBid.id),
    );
  }, [dealer.id, dealerBidId]);

  function respondToRequest(
    requestId: string,
    status: 'accepted' | 'declined',
  ) {
    setFeedback('');
    setError('');

    if (!bid || bid.status === 'expired') {
      setError(
        'This bid has expired. Buyer requests can no longer be accepted or declined.',
      );
      return;
    }

    if (!dealer.verified) {
      setError(
        'Your dealer account must be verified before responding to buyer requests.',
      );
      return;
    }

    const currentBids = refreshExpiredDealerBids(dealer.id);
    const currentBid = currentBids.find((item) => item.id === bid.id);

    if (!currentBid || currentBid.status === 'expired') {
      setBid(currentBid ?? null);
      setError(
        'This bid has expired. You can no longer respond to its buyer requests.',
      );
      return;
    }

    const allRequests = getBuyerRequests(dealer.id);

    const request = allRequests.find(
      (item) =>
        item.id === requestId &&
        item.bidId === bid.id &&
        item.dealerId === dealer.id,
    );

    if (!request) {
      setError('Buyer request not found for this bid.');
      return;
    }

    if (request.status !== 'pending') {
      setError('You have already responded to this buyer request.');
      setRequests(
        allRequests.filter((item) => item.bidId === bid.id),
      );
      return;
    }

    const updatedRequests = allRequests.map((item) =>
      item.id === requestId
        ? {
            ...item,
            status,
            respondedAt: new Date().toISOString(),
          }
        : item,
    );

    try {
      saveBuyerRequests(dealer.id, updatedRequests);

      setRequests(
        updatedRequests.filter((item) => item.bidId === bid.id),
      );

      if (status === 'accepted') {
        setFeedback(
          'Buyer request accepted. The buyer may proceed to the payment stage in this demo. No payment has been processed.',
        );
      } else {
        setFeedback(
          'Buyer request declined. This request has been closed in this demo.',
        );
      }
    } catch {
      setError('Could not save your response. Please try again.');
    }
  }

  if (!bid) {
    return (
      <main className="dealer-operations">
        <h1>Bid not found</h1>
        <p>
          This bid may have been removed or does not belong to your dealer
          account.
        </p>
        <Link to="/dealer/bids" className="operations-primary-link">
          Back to My Bids
        </Link>
      </main>
    );
  }

  const pendingCount = requests.filter(
    (request) => request.status === 'pending',
  ).length;

  return (
    <main className="dealer-operations">
      <header className="operations-page-header">
        <div>
          <p className="operations-eyebrow">DEALER BID DETAILS</p>
          <h1>{bid.companyName}</h1>
          <p>
            {bid.city} · {bid.buyerCount}-buyer group
          </p>
        </div>

        <span className="operations-demo-label">Demo workflow</span>
      </header>

      <p>
        <Link to="/dealer/bids" className="operations-primary-link">
          ← Back to My Bids
        </Link>
      </p>

      <section className="operations-request-summary">
        <h2>Bid information</h2>

        <div className="operations-demand-details">
          <p>
            <strong>Product:</strong> {bid.productName}
          </p>
          <p>
            <strong>Model:</strong> {bid.modelName}
          </p>
          <p>
            <strong>Buyer group size:</strong> {bid.buyerCount}
          </p>
          <p>
            <strong>Quantity:</strong> {bid.quantity}
          </p>
          <p>
            <strong>Unit price:</strong>{' '}
            {formatOperationsCurrency(bid.unitPrice)}
          </p>
          <p>
            <strong>Created:</strong> {formatDate(bid.createdAt)}
          </p>
          <p>
            <strong>Expires:</strong> {formatDate(bid.expiresAt)}
          </p>
          <p>
            <strong>Status:</strong>{' '}
            <span className={`operations-request-status is-${bid.status}`}>
              {bid.status === 'active' ? 'Active' : 'Expired'}
            </span>
          </p>
        </div>
      </section>

      {bid.status === 'expired' && (
        <div className="operations-notice">
          This bid has expired. You cannot accept or decline any buyer requests
          associated with it.
        </div>
      )}

      <section>
        <header className="operations-page-header">
          <div>
            <p className="operations-eyebrow">BUYER REQUIREMENTS</p>
            <h2>Buyer Requests</h2>
            <p>
              Review and respond to requests belonging to this particular bid.
            </p>
          </div>
        </header>

        <div className="operations-request-summary">
          <p>
            <strong>Total requests:</strong> {requests.length}
          </p>
          <p>
            <strong>Pending responses:</strong> {pendingCount}
          </p>
        </div>

        {feedback && (
          <div className="operations-notice" role="status">
            {feedback}
          </div>
        )}

        {error && (
          <div className="operations-notice" role="alert">
            {error}
          </div>
        )}

        {requests.length === 0 ? (
          <div className="operations-empty">
            <h3>No buyer requests yet</h3>
            <p>
              Buyer requirements associated with this bid will appear here.
            </p>
          </div>
        ) : (
          <div className="operations-request-list">
            {requests.map((request) => (
              <article
                className="operations-request-card"
                key={request.id}
              >
                <div className="operations-request-card-heading">
                  <div>
                    <h3>{request.buyerName}</h3>
                    <p>{request.companyName}</p>
                  </div>

                  <span
                    className={`operations-request-status is-${request.status}`}
                  >
                    {statusLabel(request.status)}
                  </span>
                </div>

                <div className="operations-demand-details">
                  <p>
                    <strong>City:</strong> {request.city}
                  </p>
                  <p>
                    <strong>Buyer group:</strong> {request.poolSize}
                  </p>
                  <p>
                    <strong>Product:</strong> {request.productName}
                  </p>
                  <p>
                    <strong>Model:</strong> {request.modelName}
                  </p>
                  <p>
                    <strong>Requested quantity:</strong> {request.quantity}
                  </p>
                  <p>
                    <strong>Target unit price:</strong>{' '}
                    {formatOperationsCurrency(request.targetUnitPrice)}
                  </p>
                  <p>
                    <strong>Required by:</strong> {request.requiredBy}
                  </p>
                  <p>
                    <strong>Request date:</strong>{' '}
                    {formatDate(request.createdAt)}
                  </p>
                </div>

                {request.message && (
                  <p className="operations-request-message">
                    <strong>Buyer message:</strong> {request.message}
                  </p>
                )}

                {request.id.includes('-DEMO') && (
                  <p className="operations-muted">
                    Sample request for demonstration. This is not a real buyer
                    submission.
                  </p>
                )}

                {request.status === 'pending' &&
                  bid.status === 'active' && (
                    <div className="operations-request-actions">
                      <button
                        type="button"
                        className="operations-accept-button"
                        onClick={() =>
                          respondToRequest(request.id, 'accepted')
                        }
                        disabled={!dealer.verified}
                      >
                        Accept Request
                      </button>

                      <button
                        type="button"
                        className="operations-decline-button"
                        onClick={() =>
                          respondToRequest(request.id, 'declined')
                        }
                        disabled={!dealer.verified}
                      >
                        Reject Request
                      </button>
                    </div>
                  )}

                {!dealer.verified && request.status === 'pending' && (
                  <p className="operations-muted">
                    Dealer verification is required to respond to requests.
                  </p>
                )}

                {request.respondedAt && (
                  <p className="operations-request-meta">
                    Responded: {formatDate(request.respondedAt)}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}

        <p className="operations-request-disclaimer">
          Demo mode: buyer requests and responses are stored locally in this
          browser. No real buyer notification, payment, or backend transaction
          is performed.
        </p>
      </section>
    </main>
  );
}
