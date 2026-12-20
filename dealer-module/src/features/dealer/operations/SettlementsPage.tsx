import { Link } from 'react-router-dom';
import { DEALER_OPERATIONS_DEMO } from './demoData';
import { formatOperationsCurrency } from './calculations';

export default function SettlementsPage() {
  const settlements = DEALER_OPERATIONS_DEMO.settlements;
  const orders = DEALER_OPERATIONS_DEMO.orders;

  return (
    <main className="dealer-operations">
      <header className="operations-page-header">
        <div>
          <p className="operations-eyebrow">DEALER WORKSPACE</p>
          <h1>Settlements</h1>
          <p>
            Track advances, payment milestones and outstanding order balances.
          </p>
        </div>
        <span className="operations-demo-label">Illustrative preview</span>
      </header>

      <section className="operations-notice">
        <strong>Demo data</strong>
        <p>
          These settlement figures are sample records. Actual payments and
          settlement confirmations must come from the backend.
        </p>
      </section>

      {settlements.length === 0 ? (
        <section className="operations-empty">
          <h2>No settlement records</h2>
          <p>Settlement information will appear after an order is awarded.</p>
          <Link to="/dealer/awards">View awarded orders</Link>
        </section>
      ) : (
        <section className="operations-settlement-list">
          {settlements.map((settlement) => {
            const order = orders.find(
              (item) => item.id === settlement.orderId,
            );

            const paidPercentage =
              settlement.totalAmount > 0
                ? Math.min(
                    100,
                    (settlement.paidAmount / settlement.totalAmount) * 100,
                  )
                : 0;

            return (
              <article
                className="operations-settlement-card"
                key={settlement.id}
              >
                <div className="operations-pool-heading">
                  <div>
                    <p className="operations-eyebrow">{settlement.id}</p>
                    <h2>{order?.companyName ?? 'Dealer order'}</h2>
                    <p>Order reference: {settlement.orderId}</p>
                  </div>
                  <span
                    className={`operations-status status-${settlement.status}`}
                  >
                    {settlement.status.replaceAll('-', ' ')}
                  </span>
                </div>

                <div className="operations-financial-summary">
                  <div>
                    <span>Total order amount</span>
                    <strong>
                      {formatOperationsCurrency(settlement.totalAmount)}
                    </strong>
                  </div>
                  <div>
                    <span>Paid amount</span>
                    <strong>
                      {formatOperationsCurrency(settlement.paidAmount)}
                    </strong>
                  </div>
                  <div>
                    <span>Remaining amount</span>
                    <strong>
                      {formatOperationsCurrency(settlement.remainingAmount)}
                    </strong>
                  </div>
                </div>

                <div className="operations-settlement-progress">
                  <div>
                    <span>Payment progress</span>
                    <strong>{Math.round(paidPercentage)}%</strong>
                  </div>
                  <div className="operations-progress-track">
                    <div style={{ width: `${paidPercentage}%` }} />
                  </div>
                </div>

                <h3>Payment milestones</h3>

                <div className="operations-milestones">
                  {settlement.milestones.map((milestone, index) => (
                    <div
                      className="operations-milestone"
                      key={milestone.id}
                    >
                      <div className="operations-milestone-marker">
                        {milestone.status === 'paid' ? '✓' : index + 1}
                      </div>

                      <div className="operations-milestone-details">
                        <strong>{milestone.title}</strong>
                        <span>
                          {milestone.status === 'paid'
                            ? 'Payment recorded'
                            : 'Awaiting payment'}
                        </span>
                        {milestone.dueDate && (
                          <small>
                            Due:{' '}
                            {new Date(milestone.dueDate).toLocaleDateString(
                              'en-IN',
                            )}
                          </small>
                        )}
                        {milestone.paidAt && (
                          <small>
                            Paid:{' '}
                            {new Date(milestone.paidAt).toLocaleDateString(
                              'en-IN',
                            )}
                          </small>
                        )}
                      </div>

                      <strong>
                        {formatOperationsCurrency(milestone.amount)}
                      </strong>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}