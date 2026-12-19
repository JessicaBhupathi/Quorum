import { Link } from 'react-router-dom';
import { DEALER_OPERATIONS_DEMO } from './demoData';
import { formatOperationsCurrency } from './calculations';
import type { CompanyPool } from './types';

function getStatusLabel(status: CompanyPool['status']): string {
  return status.replace('-', ' ');
}

export default function CompanyPoolsPage() {
  const pools = DEALER_OPERATIONS_DEMO.pools;

  return (
    <main className="dealer-operations">
      <header className="operations-page-header">
        <div>
          <p className="operations-eyebrow">DEALER WORKSPACE</p>
          <h1>Company Pools</h1>
          <p>
            Explore company-wide bulk orders containing multiple product
            models with separate pricing and quantities.
          </p>
        </div>
        <span className="operations-demo-label">Illustrative preview</span>
      </header>

      <section className="operations-notice">
        <strong>Demo data</strong>
        <p>
          These company pools are sample frontend data. Mixed-model pool
          bidding is not yet connected to the live backend API.
        </p>
      </section>

      <section className="operations-pool-list">
        {pools.map((pool) => (
          <article className="operations-pool-card" key={pool.id}>
            <div className="operations-pool-heading">
              <div>
                <h2>{pool.companyName}</h2>
                <p>{pool.city}</p>
              </div>
              <span className={`operations-status status-${pool.status}`}>
                {getStatusLabel(pool.status)}
              </span>
            </div>

            <div className="operations-pool-progress">
              <div>
                <strong>{pool.currentBuyers}/{pool.capacity}</strong>
                <span>Buyer capacity</span>
              </div>
              <div>
                <strong>{pool.models.length}</strong>
                <span>Product models</span>
              </div>
              <div>
                <strong>{new Date(pool.closesAt).toLocaleDateString('en-IN')}</strong>
                <span>Closing date</span>
              </div>
            </div>

            <div className="operations-model-section">
              <h3>Available product models</h3>

              <div className="operations-model-grid">
                {pool.models.map((model) => (
                  <div className="operations-model-card" key={model.id}>
                    <div>
                      <strong>{model.name}</strong>
                      <span>{model.modelNumber}</span>
                    </div>
                    <p>{model.category}</p>
                    <div className="operations-model-price">
                      {formatOperationsCurrency(model.unitPrice)}
                    </div>
                    <span>{model.availableQuantity} units available</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="operations-pool-footer">
              <span>
                Each model has its own price and quantity.
              </span>
              <Link
                className="operations-primary-link"
                to={`/dealer/company-pools/${pool.id}`}
              >
                View pool details
              </Link>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}