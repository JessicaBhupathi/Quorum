import { Link, Navigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { formatDateTime, inr } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { paths } from '../routes';

export function PurchaseSuccessPage() {
  const { offerId = '' } = useParams();
  const { data: offer, error, loading, reload } = useAsync(() => api.getOffer(offerId), [offerId]);

  if (loading) return <p className="d-loading" role="status">Loading the confirmation...</p>;
  if (error || !offer) {
    return (
      <p className="d-alert" role="alert">
        {error ?? 'This confirmation could not be loaded.'} <button className="d-link" type="button" onClick={reload}>Try again</button>
      </p>
    );
  }
  // The confirmation comes from the saved purchase record, so it survives a refresh and cannot be faked by URL.
  if (!offer.purchase) return <Navigate to={paths.offer(offer.offerId)} replace />;
  const p = offer.purchase;

  return (
    <>
      <div className="d-card d-success" role="status">
        <h1>Purchase confirmed</h1>
        <p className="d-muted">The sale to {offer.buyerName} is recorded. The buyer's code can no longer be used.</p>
        <p className="d-ref-label">Purchase confirmation reference</p>
        <p className="d-ref" data-testid="purchase-reference">{p.reference}</p>
      </div>

      <section className="d-card" aria-labelledby="summary-h">
        <h2 id="summary-h">Sale summary</h2>
        <dl className="d-review">
          <div><dt>Product</dt><dd>{offer.product}</dd></div>
          <div><dt>Product sold</dt><dd>{p.productDetail}</dd></div>
          <div><dt>Sale amount</dt><dd>{inr(p.amount)}</dd></div>
          <div><dt>Transaction reference</dt><dd>{p.transactionRef}</dd></div>
          <div><dt>Invoice number</dt><dd>{p.invoiceNumber}</dd></div>
          <div><dt>Purchase date</dt><dd>{p.purchaseDate}</dd></div>
          <div><dt>Recorded</dt><dd>{formatDateTime(p.confirmedAt)}</dd></div>
          <div><dt>Offer</dt><dd>{offer.reference}, pool {offer.poolRef}</dd></div>
        </dl>
        <div className="d-actions">
          <Link className="d-btn" to={paths.verify}>Verify another buyer</Link>
          <Link className="d-btn d-btn--ghost" to={paths.dashboard}>Back to dashboard</Link>
        </div>
      </section>
    </>
  );
}
