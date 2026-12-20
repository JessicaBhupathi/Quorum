import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DEALER_OPERATIONS_DEMO } from './demoData';
import {
  calculateBidTotal,
  formatOperationsCurrency,
} from './calculations';
import { validateModelBid } from './validation';
import {
  DEALER_TIER_SIZES,
  type CompanyModel,
  type ModelBidPrice,
} from './types';

function createEmptyBid(model: CompanyModel): ModelBidPrice {
  return {
    modelId: model.id,
    quantity: 1,
    tierPrices: {
      5: model.unitPrice,
      10: Math.round(model.unitPrice * 0.97),
      15: Math.round(model.unitPrice * 0.94),
      20: Math.round(model.unitPrice * 0.91),
    },
  };
}

export default function CompanyPoolBidPage() {
  const { poolId = '' } = useParams();
  const pool = DEALER_OPERATIONS_DEMO.pools.find(
    (item) => item.id === poolId,
  );

  const [selectedBids, setSelectedBids] = useState<ModelBidPrice[]>([]);
  const [selectedTier, setSelectedTier] = useState<5 | 10 | 15 | 20>(5);
  const [reviewing, setReviewing] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState('');

  const validation = useMemo(
    () => pool ? validateModelBid(selectedBids, pool.models) : {
      valid: false,
      errors: ['Pool not found.'],
    },
    [pool, selectedBids],
  );

  const total = calculateBidTotal(selectedBids, selectedTier);

  if (!pool) {
    return (
      <main className="dealer-operations">
        <h1>Pool not found</h1>
        <Link to="/dealer/company-pools">Back to company pools</Link>
      </main>
    );
  }

  function toggleModel(model: CompanyModel, checked: boolean) {
    setMessage('');
    setReviewing(false);
    setAccepted(false);

    setSelectedBids((current) =>
      checked
        ? [...current, createEmptyBid(model)]
        : current.filter((bid) => bid.modelId !== model.id),
    );
  }

  function updateBid(
    modelId: string,
    field: 'quantity' | 'price',
    value: number,
    tier?: 5 | 10 | 15 | 20,
  ) {
    setMessage('');
    setReviewing(false);
    setAccepted(false);

    setSelectedBids((current) =>
      current.map((bid) => {
        if (bid.modelId !== modelId) return bid;

        if (field === 'quantity') {
          return { ...bid, quantity: value };
        }

        if (tier === undefined) return bid;

        return {
          ...bid,
          tierPrices: {
            ...bid.tierPrices,
            [tier]: value,
          },
        };
      }),
    );
  }

  function handleReview() {
    if (!validation.valid) {
      setMessage(validation.errors.join(' '));
      return;
    }

    setMessage('');
    setReviewing(true);
  }

  return (
    <main className="dealer-operations">
      <header className="operations-page-header">
        <div>
          <p className="operations-eyebrow">SEALED DEALER BIDDING</p>
          <h1>{pool.companyName}</h1>
          <p>
            Select models and provide separate prices for each buyer tier.
          </p>
        </div>
        <span className="operations-demo-label">Frontend preview</span>
      </header>

      <section className="operations-notice">
        <strong>Preview only</strong>
        <p>
          This form does not submit a real bid. Mixed-model bidding requires
          backend API support and will not modify your live dealer account.
        </p>
      </section>

      <section className="operations-bid-section">
        <h2>Select product models</h2>

        {pool.models.map((model) => {
          const selected = selectedBids.some(
            (bid) => bid.modelId === model.id,
          );

          return (
            <article className="operations-bid-model" key={model.id}>
              <label className="operations-model-select">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(event) =>
                    toggleModel(model, event.target.checked)
                  }
                />
                <span>
                  <strong>{model.name}</strong>
                  <small>
                    {model.modelNumber} · {model.availableQuantity} available
                  </small>
                </span>
                <strong>{formatOperationsCurrency(model.unitPrice)}</strong>
              </label>

              {selected && (
                <div className="operations-tier-editor">
                  <label>
                    Quantity
                    <input
                      type="number"
                      min="1"
                      max={model.availableQuantity}
                      value={
                        selectedBids.find(
                          (bid) => bid.modelId === model.id,
                        )?.quantity ?? 1
                      }
                      onChange={(event) =>
                        updateBid(
                          model.id,
                          'quantity',
                          Number(event.target.value),
                        )
                      }
                    />
                  </label>

                  <div className="operations-tier-grid">
                    {DEALER_TIER_SIZES.map((tier) => {
                      const bid = selectedBids.find(
                        (item) => item.modelId === model.id,
                      );

                      return (
                        <label key={tier}>
                          {tier} buyers price (₹)
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={bid?.tierPrices[tier] ?? ''}
                            onChange={(event) =>
                              updateBid(
                                model.id,
                                'price',
                                Number(event.target.value),
                                tier,
                              )
                            }
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      <section className="operations-bid-summary">
        <h2>Bid calculation</h2>

        <label>
          Calculate total for buyer tier
          <select
            value={selectedTier}
            onChange={(event) =>
              setSelectedTier(Number(event.target.value) as 5 | 10 | 15 | 20)
            }
          >
            {DEALER_TIER_SIZES.map((tier) => (
              <option key={tier} value={tier}>
                {tier} buyers
              </option>
            ))}
          </select>
        </label>

        <div className="operations-total">
          <span>Combined order value</span>
          <strong>{formatOperationsCurrency(total)}</strong>
        </div>

        {selectedBids.map((bid) => {
          const model = pool.models.find(
            (item) => item.id === bid.modelId,
          );

          if (!model) return null;

          return (
            <div className="operations-calculation-row" key={bid.modelId}>
              <span>
                {model.name} × {bid.quantity}
              </span>
              <strong>
                {formatOperationsCurrency(
                  bid.quantity * bid.tierPrices[selectedTier],
                )}
              </strong>
            </div>
          );
        })}

        {!validation.valid && (
          <ul className="operations-validation-errors">
            {validation.errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}

        {message && <p role="alert">{message}</p>}

        {!reviewing ? (
          <button
            type="button"
            className="operations-primary-button"
            onClick={handleReview}
          >
            Review sealed bid
          </button>
        ) : (
          <div className="operations-review">
            <h3>Review your bid</h3>
            <p>
              Your sample bid contains {selectedBids.length} product model(s)
              for the {selectedTier}-buyer tier.
            </p>
            <p>
              Combined value: <strong>{formatOperationsCurrency(total)}</strong>
            </p>

            <label className="operations-accept">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
              />
              I have reviewed the model-wise quantities and prices.
            </label>

            <button
              type="button"
              className="operations-primary-button"
              disabled={!accepted}
              onClick={() =>
                setMessage(
                  'Preview complete. No real bid was submitted or saved.',
                )
              }
            >
              Confirm preview
            </button>
          </div>
        )}
      </section>

      <Link to="/dealer/company-pools" className="operations-back-link">
        ← Back to company pools
      </Link>
    </main>
  );
}