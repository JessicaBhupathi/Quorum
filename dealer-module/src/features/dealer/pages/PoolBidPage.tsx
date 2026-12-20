import { useMemo, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useDealer } from '../auth/AuthContext';
import { Countdown } from '../components/Countdown';
import { Field } from '../components/Field';
import { PriceLadder } from '../components/PriceLadder';
import { ProgressBar } from '../components/ProgressBar';
import { BidStatusBadge } from '../components/StatusBadge';
import { discountPct, formatDate, inr, POOL_STATUS_LABELS, timeLeft } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { parsePrice, validateBid, type BidValues } from '../lib/validation';
import { paths } from '../routes';
import { TIER_SIZES, type Bid, type Dealer, type Pool, type TierSize } from '../types';

export function PoolBidPage() {
  const { poolId = '' } = useParams();
  const dealer = useDealer();
  const pool = useAsync(() => api.getPool(poolId), [poolId]);
  const bids = useAsync(() => api.listMyBids(dealer.id), [dealer.id]);

  if (pool.loading || bids.loading) return <p className="d-loading" role="status">Loading pool...</p>;
  if (pool.error || !pool.data) {
    return (
      <>
        <p className="d-alert" role="alert">{pool.error ?? 'This pool could not be loaded.'}</p>
        <Link to={paths.pools}>Back to available pools</Link>
      </>
    );
  }

  const existing = bids.data?.find((b) => b.poolId === poolId);
  const p = pool.data;
  const open = (p.status === 'open' || p.status === 'bidding') && !timeLeft(p.closesAt).expired;

  return (
    <>
      <p><Link to={paths.pools}>Back to available pools</Link></p>
      <h1>{p.title}</h1>
      <PoolSummary pool={p} />
      {existing ? (
        <SealedBid bid={existing} pool={p} />
      ) : !open ? (
        <p className="d-notice" role="status">This pool is closed for bids.</p>
      ) : !dealer.verified ? (
        <p className="d-notice" role="status">
          Your business is waiting for admin verification, so bidding is switched off for now. You can still review this pool.
        </p>
      ) : (
        <BidForm pool={p} dealer={dealer} />
      )}
    </>
  );
}

function PoolSummary({ pool }: { pool: Pool }) {
  return (
    <section className="d-card d-summary" aria-label="Pool details">
      <dl className="d-facts">
        <div><dt>Product category</dt><dd>{pool.category}</dd></div>
        <div><dt>City</dt><dd>{pool.city}</dd></div>
        <div><dt>Brand</dt><dd>{pool.brand ?? 'Any brand'}</dd></div>
        <div><dt>Pool status</dt><dd>{POOL_STATUS_LABELS[pool.status]}</dd></div>
        <div><dt>Closes</dt><dd><Countdown closesAt={pool.closesAt} /></dd></div>
        <div><dt>Standard price</dt><dd>{inr(pool.standardPrice)}</dd></div>
        <div><dt>Buyer deposit</dt><dd>{inr(pool.deposit)}</dd></div>
      </dl>
      <div>
        <p><strong>{pool.memberCount}</strong> of {pool.maxBuyers} buyers joined</p>
        <ProgressBar value={pool.memberCount} max={pool.maxBuyers} label="Buyers joined" />
        <p className="d-hint">Buyer names and phone numbers are shared only after a booking is confirmed.</p>
      </div>
    </section>
  );
}

function TierTable({ tiers, standardPrice }: { tiers: Bid['tiers']; standardPrice: number }) {
  return (
    <table className="d-table">
      <thead>
        <tr><th scope="col">If this many buyers confirm</th><th scope="col">Your price per buyer</th><th scope="col">Below standard</th></tr>
      </thead>
      <tbody>
        {tiers.map((t) => (
          <tr key={t.minBuyers}>
            <th scope="row">{t.minBuyers} buyers</th>
            <td>{inr(t.price)}</td>
            <td>{discountPct(standardPrice, t.price)}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SealedBid({ bid, pool }: { bid: Bid; pool: Pool }) {
  return (
    <section className="d-card" aria-labelledby="sealed-h">
      <div className="d-section-head">
        <h2 id="sealed-h">Your sealed bid</h2>
        <BidStatusBadge status={bid.status} />
      </div>
      <p className="d-muted">Sent on {formatDate(bid.submittedAt)}. Other dealers cannot see it, and you cannot change it.</p>
      <TierTable tiers={bid.tiers} standardPrice={pool.standardPrice} />
    </section>
  );
}

function BidForm({ pool, dealer }: { pool: Pool; dealer: Dealer }) {
  const navigate = useNavigate();
  const [values, setValues] = useState<BidValues>({ 5: '', 10: '', 15: '', 20: '' });
  const [touched, setTouched] = useState<Partial<Record<TierSize, boolean>>>({});
  const [stock, setStock] = useState(false);
  const [terms, setTerms] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [stage, setStage] = useState<'edit' | 'review'>('edit');
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const check = useMemo(() => validateBid(values, pool.standardPrice), [values, pool.standardPrice]);
  const ladderPrices = useMemo(() => {
    const out: Record<number, number | null> = {};
    for (const s of TIER_SIZES) {
      const n = parsePrice(values[s]);
      out[s] = n !== null && n <= pool.standardPrice ? n : null;
    }
    return out;
  }, [values, pool.standardPrice]);

  const onChange = (size: TierSize) => (e: ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [size]: e.target.value }));

  function review() {
    setAttempted(true);
    if (!check.prices || !stock || !terms) return;
    setStage('review');
  }

  async function submit() {
    if (!check.prices) return;
    setSaving(true);
    setApiError(null);
    try {
      await api.submitBid(dealer.id, pool.id, { prices: check.prices, stockConfirmed: stock });
      navigate(paths.bids, { state: { notice: `Your sealed bid on ${pool.title} was sent.` } });
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Could not send the bid. Try again.');
      setSaving(false);
    }
  }

  if (stage === 'review' && check.prices) {
    const tiers = TIER_SIZES.map((s) => ({ minBuyers: s, price: check.prices![s] }));
    return (
      <section className="d-card" aria-labelledby="review-h">
        <h2 id="review-h">Review your sealed bid</h2>
        <p className="d-muted">Once you send it, the bid is sealed. You cannot change or withdraw it.</p>
        <TierTable tiers={tiers} standardPrice={pool.standardPrice} />
        {apiError && <p className="d-alert" role="alert">{apiError}</p>}
        <div className="d-actions">
          <button type="button" className="d-btn d-btn--ghost" onClick={() => setStage('edit')} disabled={saving}>Edit prices</button>
          <button type="button" className="d-btn" onClick={submit} disabled={saving}>{saving ? 'Sending...' : 'Send sealed bid'}</button>
        </div>
      </section>
    );
  }

  const showErrors = (s: TierSize) => (attempted || touched[s] ? check.fieldErrors[s] : undefined);

  return (
    <section className="d-card" aria-labelledby="bid-h">
      <h2 id="bid-h">Place your sealed bid</h2>
      <p className="d-muted">
        Enter the final on-road price per buyer. The price can only stay the same or drop as more buyers confirm.
      </p>
      <PriceLadder standardPrice={pool.standardPrice} prices={ladderPrices} />
      <form className="d-form" noValidate onSubmit={(e) => { e.preventDefault(); review(); }}>
        <div className="d-grid2">
          {TIER_SIZES.map((s) => {
            const n = ladderPrices[s];
            return (
              <Field
                key={s}
                id={`price-${s}`}
                label={`Price for ${s} buyers (\u20B9)`}
                inputMode="numeric"
                autoComplete="off"
                placeholder={`Standard is ${inr(pool.standardPrice)}`}
                value={values[s]}
                onChange={onChange(s)}
                onBlur={() => setTouched((t) => ({ ...t, [s]: true }))}
                error={showErrors(s)}
                hint={n !== null ? `${discountPct(pool.standardPrice, n)}% below standard` : undefined}
              />
            );
          })}
        </div>
        <div className="d-check">
          <input id="stock" type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} />
          <label htmlFor="stock">I have stock for all {pool.maxBuyers} units</label>
        </div>
        {attempted && !stock && <p className="d-error">Confirm your stock to continue.</p>}
        <div className="d-check">
          <input id="terms" type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <label htmlFor="terms">These are final on-road prices. I will not add charges after the bid.</label>
        </div>
        {attempted && !terms && <p className="d-error">Accept this to continue.</p>}
        {attempted && (!check.prices || !stock || !terms) && (
          <p className="d-alert" role="alert">Fix the highlighted items, then review your bid again.</p>
        )}
        <button type="submit" className="d-btn">Review bid</button>
      </form>
    </section>
  );
}
