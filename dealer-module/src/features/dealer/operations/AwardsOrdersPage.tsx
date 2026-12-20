import { Link } from 'react-router-dom';
import { DEALER_OPERATIONS_DEMO } from './demoData';
import {
  calculateOrderTotal,
  formatOperationsCurrency,
  getOrderProgress,
} from './calculations';

export default function AwardsOrdersPage() {
  const orders = DEALER_OPERATIONS_DEMO.orders;

  return (
    <main className="dealer-operations">
      <header className="operations-page-header">
        <div>
          <p className="operations-eyebrow">DEALER WORKSPACE</p>
          <h1>Awards & Orders</h1>
          <p>
            Review awarded company pools, confirmed orders and payment
            breakdowns.
          </p>
        </div>
        <span className="operations-demo-label">Illustrative preview</span>
      </header>

      <section className="operations-notice">
        <strong>Demo data</strong>
        <p>
          The orders below are illustrative frontend records, not confirmed
          live awards or payable amounts.
        </p>
      </section>

      {orders.length === 0 ? (
        <section className="operations-empty">
          <h2>No awarded orders yet</h2>
          <p>
            Orders will appear here when your dealer bids are awarded.
          </p>
          <Link to="/dealer/company-pools">Explore company pools</Link>
        </section>
      ) : (
        <section className="operations-order-list">
          {orders.map((order) => {
            const calculatedTotal = calculateOrderTotal(order.models);
            const progress = getOrderProgress(order);

            return (
              <article className="operations-order-card" key={order.id}>
                <div className="operations-pool-heading">
                  <div>
                    <p className="operations-eyebrow">{order.id}</p>
                    <h2>{order.companyName}</h2>
                  </div>
                  <span className={`operations-status status-${order.status}`}>
                    {order.status.replaceAll('-', ' ')}
                  </span>
                </div>

                <div className="operations-order-progress">
                  <div>
                    <span>Order progress</span>
                    <strong>{progress}%</strong>
                  </div>
                  <div className="operations-progress-track">
                    <div style={{ width: `${progress}%` }} />
                  </div>
                </div>

                <h3>Approved product breakdown</h3>

                <div className="operations-order-models">
                  {order.models.map((model) => (
                    <div className="operations-calculation-row" key={model.modelId}>
                      <div>
                        <strong>{model.modelName}</strong>
                        <span>{model.quantity} units</span>
                      </div>
                      <div>
                        <strong>
                          {formatOperationsCurrency(model.unitPrice)}
                        </strong>
                        <span>
                          Total: {formatOperationsCurrency(model.totalPrice)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="operations-financial-summary">
                  <div>
                    <span>Calculated order value</span>
                    <strong>{formatOperationsCurrency(calculatedTotal)}</strong>
                  </div>
                  <div>
                    <span>Dealer advance ({order.advancePercentage}%)</span>
                    <strong>
                      {formatOperationsCurrency(order.advanceAmount)}
                    </strong>
                  </div>
                  <div>
                    <span>Remaining balance</span>
                    <strong>
                      {formatOperationsCurrency(order.balanceDue)}
                    </strong>
                  </div>
                </div>

                {order.expectedDelivery && (
                  <p className="operations-delivery-date">
                    Expected delivery:{' '}
                    {new Date(order.expectedDelivery).toLocaleDateString('en-IN')}
                  </p>
                )}
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}