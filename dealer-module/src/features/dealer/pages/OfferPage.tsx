import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { Countdown } from '../components/Countdown';
import { OfferStatusBadge } from '../components/StatusBadge';
import { formatDateTime, inr } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { paths } from '../routes';

export function OfferPage() {
  const { offerId = '' } = useParams();
  const { data: offer, error, loading, reload } = useAsync(() => api.getOffer(offerId), [offerId]);

  if (loading) return <p className="d-loading" role="status">Loading the offer...</p>;
  if (error || !offer) {
    return (
      <>
        <p className="d-alert" role="alert">
          {error ?? 'This offer could not be loaded.'} <button className="d-link" type="button" onClick={reload}>Try again</button>
        </p>
        <Link to={paths.verify}>Verify another code</Link>
      </>
    );
  }

  return (
    <>
      <p><Link to={paths.verify}>Verify another code</Link></p>
      <div className="d-section-head d-section-head--top">
        <h1>Approved offer</h1>
        <OfferStatusBadge status={offer.status} />
      </div>
      <p className="d-muted">Offer {offer.reference} for {offer.buyerName}</p>

      <section className="d-card d-summary" aria-label="Offer details">
        <dl className="d-facts">
          <div><dt>Product</dt><dd>{offer.product}</dd></div>
          <div><dt>Approved price</dt><dd className="d-big">{inr(offer.approvedPrice)}</dd></div>
          <div><dt>Pool reference</dt><dd>{offer.poolRef}</dd></div>
          <div><dt>Deposit already paid</dt><dd>{inr(offer.deposit)}</dd></div>
          <div><dt>Balance due at showroom</dt><dd>{inr(offer.balanceDue)}</dd></div>
          <div><dt>Buyer</dt><dd>{offer.buyerName}</dd></div>
        </dl>
        <div>
          <p><strong>Valid until</strong> {formatDateTime(offer.validUntil)}</p>
          {offer.status === 'active' && <p className="d-muted"><Countdown closesAt={offer.validUntil} /></p>}
          <p className="d-hint">The buyer's phone number and full name are not shared.</p>
        </div>
      </section>

      {offer.status === 'active' && (
        <p className="d-actions-row">
          <Link className="d-btn" to={paths.purchase(offer.offerId)}>Continue to purchase confirmation</Link>
        </p>
      )}
      {offer.status === 'expired' && (
        <p className="d-alert" role="alert">This offer expired on {formatDateTime(offer.validUntil)} and can no longer be processed. Ask the buyer to contact BulkBuy support.</p>
      )}
      {offer.status === 'used' && (
        <p className="d-notice" role="status">
          This offer was already used{offer.purchase ? ` (purchase ${offer.purchase.reference})` : ''} and cannot be processed again.{' '}
          {offer.purchase && <Link to={paths.confirmed(offer.offerId)}>View the confirmation</Link>}
        </p>
      )}
    </>
  );
}
