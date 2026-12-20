
import { Link } from 'react-router-dom';
import { DEALER_OPERATIONS_DEMO } from './demoData';
import type { CompanyPool } from './types';

function getStatusLabel(status: CompanyPool['status']): string {
  return status.replace('-', ' ');
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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
            Explore company campaigns, confirmed buyer demand, waiting lists
            and model-wise product requirements.
          </p>
        </div>

        <Link
          className="operations-primary-link"
          to="/dealer/create-bid"
        >
          + Create New Bid
        </Link>
      </header>

      <section className="operations-notice">
        <strong>Illustrative demo data</strong>
        <p>
          Buyer demand shown here is sample information. Main-pool quantities
          represent confirmed demand. Waiting-list quantities are potential
          replacement demand and are not guaranteed orders.
        </p>
      </section>

      <section className="operations-pool-list">
        {pools.map((pool) => {
          const mainBuyerCount =
            pool.mainPoolBuyerCount ?? pool.currentBuyers;

          const waitingBuyerCount =
            pool.waitingListBuyerCount ?? 0;

          return (
            <article className="operations-pool-card" key={pool.id}>
              <div className="operations-pool-heading">
                <div>
                  <h2>{pool.companyName}</h2>
                  <p>
                    {pool.city}
                    {pool.groupLabel ? ` · ${pool.groupLabel}` : ''}
                  </p>
                </div>

                <span
                  className={`operations-status status-${pool.status}`}
                >
                  {getStatusLabel(pool.status)}
                </span>
              </div>

              <div className="operations-pool-progress">
                <div>
                  <strong>
                    {mainBuyerCount}/{pool.capacity}
                  </strong>
                  <span>Confirmed main-pool buyers</span>
                </div>

                <div>
                  <strong>{waitingBuyerCount}</strong>
                  <span>Waiting-list buyers</span>
                </div>

                <div>
                  <strong>{pool.models.length}</strong>
                  <span>Product models</span>
                </div>

                <div>
                  <strong>{formatDate(pool.closesAt)}</strong>
                  <span>Campaign closing date</span>
                </div>
              </div>

              <div className="operations-model-section">
                <h3>Buyer product requirements</h3>

                <div className="operations-model-grid">
                  {pool.models.map((model) => {
                    const mainQuantity = model.mainPoolQuantity ?? 0;
                    const waitingQuantity = model.waitingListQuantity ?? 0;

                    return (
                      <div
                        className="operations-model-card"
                        key={model.id}
                      >
                        <div>
                          <strong>{model.name}</strong>
                          <span>{model.modelNumber}</span>
                        </div>

                        <p>{model.category}</p>

                        <div className="operations-demand-details">
                          <div>
                            <strong>{mainQuantity} units</strong>
                            <span>Confirmed demand</span>
                          </div>

                          <div>
                            <strong>{waitingQuantity} units</strong>
                            <span>Waiting-list demand</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="operations-pool-footer">
                <span>
                  Waiting-list demand is not a confirmed order.
                </span>

                <Link
                  className="operations-primary-link"
                  to="/dealer/create-bid"
                >
                  Create Bid
                </Link>
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
