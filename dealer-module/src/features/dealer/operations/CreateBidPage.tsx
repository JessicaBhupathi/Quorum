
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDealer } from '../auth/AuthContext';
import {
  createDealerBid,
  getDealerBids,
  saveDealerBids,
  type DealerBidSize,
} from './dealerBids';
import { formatOperationsCurrency } from './calculations';

function getMinimumExpiryDate(): string {
  const date = new Date();
  const originalDay = date.getDate();

  date.setDate(1);
  date.setMonth(date.getMonth() + 2);

  const lastDay = new Date(
    date.getFullYear(),
    date.getMonth() + 1,
    0,
  ).getDate();

  date.setDate(Math.min(originalDay, lastDay));

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export default function CreateBidPage() {
  const dealer = useDealer();
  const navigate = useNavigate();

  const [showForm, setShowForm] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [city, setCity] = useState('');
  const [buyerCount, setBuyerCount] = useState<DealerBidSize>(5);
  const [productName, setProductName] = useState('');
  const [modelName, setModelName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [expiresAt, setExpiresAt] = useState(getMinimumExpiryDate());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!dealer.verified) {
      setError('Your dealer account must be verified before creating a bid.');
      return;
    }

    const parsedQuantity = Number(quantity);
    const parsedPrice = Number(unitPrice);

    if (!companyName.trim() || !city.trim()) {
      setError('Enter the company name and city.');
      return;
    }

    if (!productName.trim() || !modelName.trim()) {
      setError('Enter the product and model details.');
      return;
    }

    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity <= 0 ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0
    ) {
      setError('Enter a valid quantity and unit price greater than zero.');
      return;
    }

    if (expiresAt < getMinimumExpiryDate()) {
      setError('The bid expiration date must be at least two months from today.');
      return;
    }

    setSaving(true);

    try {
      const newBid = createDealerBid({
        dealerId: dealer.id,
        companyName: companyName.trim(),
        city: city.trim(),
        buyerCount,
        productName: productName.trim(),
        modelName: modelName.trim(),
        quantity: parsedQuantity,
        unitPrice: parsedPrice,
        expiresAt: new Date(`${expiresAt}T23:59:59`).toISOString(),
      });

      const existingBids = getDealerBids(dealer.id);
      saveDealerBids(dealer.id, [...existingBids, newBid]);

      navigate('/dealer/bids', {
        state: {
          notice: `Your bid for ${newBid.companyName} has been created successfully.`,
        },
      });
    } catch {
      setError('Could not save your bid. Please try again.');
      setSaving(false);
    }
  }

  if (!dealer.verified) {
    return (
      <main className="dealer-operations">
        <div className="operations-form-card">
          <p className="operations-eyebrow">DEALER WORKSPACE</p>
          <h1>Dealer verification required</h1>
          <p>
            Your dealer account must be verified before creating a bid.
            Complete dealer verification first.
          </p>
          <button
            type="button"
            className="operations-primary-button"
            onClick={() => navigate('/dealer/verify')}
          >
            Complete verification
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="dealer-operations">
      <header className="operations-page-header">
        <div>
          <p className="operations-eyebrow">DEALER WORKSPACE</p>
          <h1>Create New Bid</h1>
          <p>
            Create an independent bid for a company buyer group.
            Specify the product, quantity, price and validity period.
          </p>
        </div>
        <span className="operations-demo-label">Demo workflow</span>
      </header>

      <section className="operations-notice">
        <strong>How it works</strong>
        <p>
          Create a separate bid for each buyer group. You can create
          multiple bids for the same company, including groups with
          the same buyer count.
        </p>
        <p>
          Each bid appears separately under My Bids. Open an individual
          bid to view and respond to its buyer requests.
        </p>
        <p>
          Each bid must remain valid for at least two months from its
          creation date. Expired bids cannot receive further responses.
        </p>
        <p>
          This workflow currently saves bid information in this browser.
          It does not publish a live bid to the backend or notify buyers.
        </p>
      </section>

      {!showForm ? (
        <section className="operations-form-card operations-create-intro">
          <div className="operations-create-icon">+</div>
          <h2>Ready to create a new bid?</h2>
          <p>
            Enter your company and product details to create a new buyer
            group bid. You can manage each bid independently.
          </p>
          <button
            type="button"
            className="operations-primary-button"
            onClick={() => setShowForm(true)}
          >
            Create New Bid
          </button>
        </section>
      ) : (
        <section className="operations-form-card">
          <div className="operations-form-heading">
            <div>
              <p className="operations-eyebrow">NEW BID DETAILS</p>
              <h2>Bid information</h2>
              <p>Fill in the required details to create your bid.</p>
            </div>

            <button
              type="button"
              className="operations-decline-button"
              onClick={() => {
                setShowForm(false);
                setError('');
              }}
              disabled={saving}
            >
              Cancel
            </button>
          </div>

          {error && (
            <div className="operations-form-error" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="operations-bid-form">
            <div className="operations-form-grid">
              <label className="operations-form-field">
                <span>Company name <b>*</b></span>
                <input
                  type="text"
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  placeholder="Enter company name"
                  required
                />
              </label>

              <label className="operations-form-field">
                <span>City <b>*</b></span>
                <input
                  type="text"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  placeholder="Enter city"
                  required
                />
              </label>

              <label className="operations-form-field">
                <span>Buyer group size <b>*</b></span>
                <select
                  value={buyerCount}
                  onChange={(event) =>
                    setBuyerCount(Number(event.target.value) as DealerBidSize)
                  }
                >
                  <option value={5}>5 buyers</option>
                  <option value={10}>10 buyers</option>
                  <option value={15}>15 buyers</option>
                  <option value={20}>20 buyers</option>
                </select>
              </label>

              <label className="operations-form-field">
                <span>Product name <b>*</b></span>
                <input
                  type="text"
                  value={productName}
                  onChange={(event) => setProductName(event.target.value)}
                  placeholder="Enter product name"
                  required
                />
              </label>

              <label className="operations-form-field">
                <span>Product model <b>*</b></span>
                <input
                  type="text"
                  value={modelName}
                  onChange={(event) => setModelName(event.target.value)}
                  placeholder="Enter model name or number"
                  required
                />
              </label>

              <label className="operations-form-field">
                <span>Available quantity <b>*</b></span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  placeholder="Enter available quantity"
                  required
                />
              </label>

              <label className="operations-form-field">
                <span>Unit price (₹) <b>*</b></span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={unitPrice}
                  onChange={(event) => setUnitPrice(event.target.value)}
                  placeholder="Enter price per unit"
                  required
                />
              </label>

              <label className="operations-form-field">
                <span>Bid expiration date <b>*</b></span>
                <input
                  type="date"
                  min={getMinimumExpiryDate()}
                  value={expiresAt}
                  onChange={(event) => setExpiresAt(event.target.value)}
                  required
                />
                <small>Minimum validity: two months from today.</small>
              </label>
            </div>

            {unitPrice &&
              Number(unitPrice) > 0 &&
              quantity &&
              Number(quantity) > 0 && (
                <div className="operations-bid-value">
                  <span>Estimated total bid value</span>
                  <strong>
                    {formatOperationsCurrency(
                      Number(unitPrice) * Number(quantity),
                    )}
                  </strong>
                </div>
              )}

            <div className="operations-form-actions">
              <button
                type="submit"
                className="operations-primary-button"
                disabled={saving}
              >
                {saving ? 'Creating bid...' : 'Submit Bid'}
              </button>

              <button
                type="button"
                className="operations-decline-button"
                onClick={() => {
                  setShowForm(false);
                  setError('');
                }}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
    </main>
  );
}
