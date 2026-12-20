import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Field } from '../components/Field';
import { inr } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { localToday, parsePrice, validatePurchase, type PurchaseErrors, type PurchaseValues } from '../lib/validation';
import { paths } from '../routes';
import { ApiError, type ApprovedOffer } from '../types';

type Stage = 'edit' | 'review';
const draftKey = (offerId: string) => `bulkbuy.dealer.purchase-draft.${offerId}`;
const EMPTY = (): PurchaseValues => ({
  transactionRef: '', invoiceNumber: '', amount: '', purchaseDate: localToday(), productDetail: '', notes: '',
});

function loadDraft(offerId: string): { values: PurchaseValues; stage: Stage } | null {
  try {
    const raw = sessionStorage.getItem(draftKey(offerId));
    return raw ? (JSON.parse(raw) as { values: PurchaseValues; stage: Stage }) : null;
  } catch {
    return null;
  }
}

export function PurchasePage() {
  const { offerId = '' } = useParams();
  const { data: offer, error, loading, reload } = useAsync(() => api.getOffer(offerId), [offerId]);

  if (loading) return <p className="d-loading" role="status">Loading the offer...</p>;
  if (error || !offer) {
    return (
      <p className="d-alert" role="alert">
        {error ?? 'This offer could not be loaded.'} <button className="d-link" type="button" onClick={reload}>Try again</button>
      </p>
    );
  }
  // Only an active offer can be processed. After a refresh the server decides, not the browser.
  if (offer.status === 'used') return <Navigate to={paths.confirmed(offer.offerId)} replace />;
  if (offer.status === 'expired') return <Navigate to={paths.offer(offer.offerId)} replace />;
  return <PurchaseForm offer={offer} />;
}

function PurchaseForm({ offer }: { offer: ApprovedOffer }) {
  const navigate = useNavigate();
  const restored = loadDraft(offer.offerId);
  const [values, setValues] = useState<PurchaseValues>(restored?.values ?? EMPTY());
  const [stage, setStage] = useState<Stage>('edit');
  const [errors, setErrors] = useState<PurchaseErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Keep the draft so a page refresh restores what the dealer typed (and the review step).
  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey(offer.offerId), JSON.stringify({ values, stage }));
    } catch {
      /* storage unavailable: the form still works */
    }
  }, [values, stage, offer.offerId]);

  // Restore the review step only when the restored details are still valid.
  useEffect(() => {
    if (restored?.stage === 'review' && Object.keys(validatePurchase(restored.values, offer.approvedPrice)).length === 0) {
      setStage('review');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (key: keyof PurchaseValues) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  function review(e: FormEvent) {
    e.preventDefault();
    const found = validatePurchase(values, offer.approvedPrice);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length === 0) setStage('review');
  }

  async function confirm() {
    setSaving(true);
    setFormError(null);
    try {
      await api.confirmPurchase(offer.offerId, {
        transactionRef: values.transactionRef.trim(),
        invoiceNumber: values.invoiceNumber.trim(),
        amount: parsePrice(values.amount) ?? 0,
        purchaseDate: values.purchaseDate,
        productDetail: values.productDetail.trim(),
        notes: values.notes.trim() || undefined,
      });
      try {
        sessionStorage.removeItem(draftKey(offer.offerId));
      } catch {
        /* ignore */
      }
      navigate(paths.confirmed(offer.offerId), { replace: true });
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError && (err.code === 'already_confirmed' || err.code === 'offer_expired')) {
        navigate(err.code === 'already_confirmed' ? paths.confirmed(offer.offerId) : paths.offer(offer.offerId), { replace: true });
        return;
      }
      if (err instanceof ApiError && err.fields) {
        setErrors(err.fields as PurchaseErrors);
        setStage('edit');
      }
      setFormError(err instanceof Error ? err.message : 'Could not confirm the purchase. Try again.');
    }
  }

  const summary = (
    <dl className="d-review">
      <div><dt>Product</dt><dd>{offer.product}</dd></div>
      <div><dt>Offer</dt><dd>{offer.reference} for {offer.buyerName}</dd></div>
      <div><dt>Approved price</dt><dd>{inr(offer.approvedPrice)} (balance due {inr(offer.balanceDue)} after the {inr(offer.deposit)} deposit)</dd></div>
    </dl>
  );

  if (stage === 'review') {
    return (
      <>
        <p><Link to={paths.offer(offer.offerId)}>Back to the offer</Link></p>
        <h1>Review and confirm</h1>
        <section className="d-card" aria-labelledby="review-h">
          <h2 id="review-h">Final review</h2>
          {summary}
          <dl className="d-review">
            <div><dt>Transaction reference</dt><dd>{values.transactionRef.trim()}</dd></div>
            <div><dt>Invoice number</dt><dd>{values.invoiceNumber.trim()}</dd></div>
            <div><dt>Sale amount</dt><dd>{inr(parsePrice(values.amount) ?? 0)}</dd></div>
            <div><dt>Purchase date</dt><dd>{values.purchaseDate}</dd></div>
            <div><dt>Product sold</dt><dd>{values.productDetail.trim()}</dd></div>
            {values.notes.trim() && <div><dt>Notes</dt><dd>{values.notes.trim()}</dd></div>}
          </dl>
          <p className="d-muted">Once confirmed, this purchase is recorded permanently and the buyer's code cannot be used again.</p>
          {formError && <p className="d-alert" role="alert">{formError}</p>}
          <div className="d-actions">
            <button type="button" className="d-btn d-btn--ghost" onClick={() => setStage('edit')} disabled={saving}>Edit details</button>
            <button type="button" className="d-btn" onClick={confirm} disabled={saving}>{saving ? 'Confirming...' : 'Confirm purchase'}</button>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <p><Link to={paths.offer(offer.offerId)}>Back to the offer</Link></p>
      <h1>Confirm showroom purchase</h1>
      <p className="d-muted">Enter the details of the sale you completed with this buyer.</p>
      <section className="d-card" aria-labelledby="purchase-h">
        <h2 id="purchase-h">Transaction details</h2>
        {summary}
        <form className="d-form" onSubmit={review} noValidate>
          {formError && <p className="d-alert" role="alert">{formError}</p>}
          <div className="d-grid2">
            <Field id="p-txn" label="Transaction reference" value={values.transactionRef} onChange={set('transactionRef')} error={errors.transactionRef} hint="Payment or POS reference, 6 to 40 characters" autoComplete="off" />
            <Field id="p-invoice" label="Invoice number" value={values.invoiceNumber} onChange={set('invoiceNumber')} error={errors.invoiceNumber} autoComplete="off" />
          </div>
          <div className="d-grid2">
            <Field id="p-amount" label="Sale amount (₹)" inputMode="numeric" value={values.amount} onChange={set('amount')} error={errors.amount} hint={`Must equal the approved price, ${inr(offer.approvedPrice)}`} autoComplete="off" />
            <Field id="p-date" label="Purchase date" type="date" value={values.purchaseDate} onChange={set('purchaseDate')} error={errors.purchaseDate} />
          </div>
          <Field id="p-product" label="Product sold" value={values.productDetail} onChange={set('productDetail')} error={errors.productDetail} hint="Model, variant or serial number" autoComplete="off" />
          <div className="d-field">
            <label htmlFor="p-notes">Notes (optional)</label>
            <textarea id="p-notes" rows={3} value={values.notes} onChange={set('notes')} aria-invalid={errors.notes ? true : undefined} />
            {errors.notes && <p className="d-error">{errors.notes}</p>}
          </div>
          <button type="submit" className="d-btn">Review purchase</button>
        </form>
      </section>
    </>
  );
}
