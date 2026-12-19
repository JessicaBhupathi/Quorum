
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useDealer } from '../auth/AuthContext';
import { PoolCard } from '../components/PoolCard';
import { BidStatusBadge } from '../components/StatusBadge';
import { DEMO_REVIEW_POOLS, DEMO_REVIEW_STATS, DEMO_REVIEW_TIERS } from '../demoReviewData';
import { discountPct, formatDate, inr, timeLeft } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { paths } from '../routes';

type ChartView = 'bar' | 'pie';

const chartColors = ['#ff6b61', '#f39a7b', '#f5c0a8', '#f7e4dc'];

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const duration = 850;

    const animate = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);

      setDisplay(Math.round(value * eased));

      if (progress < 1) {
        frame = requestAnimationFrame(animate);
      }
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <>{display}</>;
}

export function DashboardPage() {
  const dealer = useDealer();
  const [chartView, setChartView] = useState<ChartView>('bar');

  const { data, error, loading, reload } = useAsync(
    () => Promise.all([api.listPools(), api.listMyBids(dealer.id)]),
    [dealer.id],
  );

  if (loading) return <p className="d-loading" role="status">Loading your dashboard...</p>;
  if (error || !data) {
    return (
      <div className="d-alert" role="alert">
        {error ?? 'Could not load the dashboard.'} <button className="d-link" type="button" onClick={reload}>Try again</button>
      </div>
    );
  }

  const [pools, bids] = data;
  const showingDemoPools = pools.length === 0;
  const showingDemoBidMetrics = bids.length === 0;
  const dashboardPools = showingDemoPools ? DEMO_REVIEW_POOLS : pools;

  const bidByPool = new Map(bids.map((b) => [b.poolId, b]));
  const closingSoon = dashboardPools.filter((p) => timeLeft(p.closesAt).urgent);

  const stats = [
    { label: 'Open pools to bid on', value: dashboardPools.length },
    { label: 'Closing within 48 hours', value: closingSoon.length },
    { label: 'Pending bids', value: showingDemoBidMetrics ? DEMO_REVIEW_STATS.pendingBids : bids.filter((b) => b.status === 'sealed').length },
    { label: 'Approved bids', value: showingDemoBidMetrics ? DEMO_REVIEW_STATS.approvedBids : bids.filter((b) => b.status === 'won').length },
    { label: 'Rejected bids', value: showingDemoBidMetrics ? DEMO_REVIEW_STATS.rejectedBids : bids.filter((b) => b.status === 'lost').length },
  ];

  const chartData = bids.length > 0
    ? DEMO_REVIEW_TIERS.map((tier) => ({
        ...tier,
        value: bids.reduce(
          (total, bid) => total + (bid.tiers.find((item) => item.minBuyers === tier.buyers)?.price ?? 0),
          0,
        ),
      }))
    : DEMO_REVIEW_TIERS;

  const chartMax = Math.max(1, ...chartData.map((item) => item.value));
  const chartTotal = chartData.reduce((total, item) => total + item.value, 0);
  let chartOffset = 0;

  const pieGradient = chartData.map((item, index) => {
    const start = chartOffset;
    chartOffset += chartTotal > 0 ? (item.value / chartTotal) * 100 : 0;
    return `${chartColors[index]} ${start}% ${chartOffset}%`;
  }).join(', ');

  const soonest = [...dashboardPools]
    .sort((a, b) => a.closesAt.localeCompare(b.closesAt))
    .slice(0, 3);

  return (
    <div className="d-dashboard-animated">
      <div className="d-hero">
        <div>
          <h1>Welcome back, {dealer.ownerName}</h1>
          <p className="d-muted">{dealer.businessName}, {dealer.city}</p>
        </div>
        <Link className="d-btn d-btn--dark" to={paths.verify}>Verify a buyer's code</Link>
      </div>

      {!dealer.verified && (
        <p className="d-notice" role="status">
          Your business is waiting for admin verification. You can browse pools now. Bidding opens as soon as you are approved.
        </p>
      )}

      {(showingDemoPools || showingDemoBidMetrics) && (
        <p className="d-demo-banner" role="note">
          Demo review mode ? temporary sample figures are shown wherever live data is empty. This does not change backend records.
        </p>
      )}

      <ul className="d-stats" aria-label="Your numbers">
        {stats.map((s, index) => (
          <li
            key={s.label}
            className="d-card d-stat d-animated-stat"
            style={{ animationDelay: `${index * 80}ms` }}
          >
            <strong><AnimatedNumber value={s.value} /></strong>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>

      <section aria-labelledby="soon-h">
        <div className="d-section-head">
          <h2 id="soon-h">Pools closing soonest</h2>
          <Link to={paths.pools}>See all pools</Link>
        </div>
        {soonest.length === 0 ? (
          <p className="d-empty">No pools are open right now. New pools appear here as buyers start them.</p>
        ) : (
          <div className="d-grid-cards">
            {soonest.map((p) => (
              <PoolCard
                key={p.id}
                pool={p}
                bid={showingDemoPools ? undefined : bidByPool.get(p.id)}
                demoOnly={showingDemoPools}
              />
            ))}
          </div>
        )}
      </section>

      <div className="d-dash2">
        <section aria-labelledby="recent-h" className="d-panel">
          <div className="d-section-head">
            <h2 id="recent-h">Your latest bids</h2>
            <Link to={paths.bids}>See all bids</Link>
          </div>
          {bids.length === 0 ? (
            <p className="d-empty">
              No live bids have been submitted yet. The dashboard metrics and chart use clearly marked temporary demo figures for review.
            </p>
          ) : (
            <ul className="d-list">
              {bids.slice(0, 3).map((b) => {
                const top = b.tiers[b.tiers.length - 1];
                return (
                  <li key={b.id} className="d-card d-row">
                    <div>
                      <strong>{b.pool.title}</strong>
                      <p className="d-muted">{b.pool.city}, sent {formatDate(b.submittedAt)}</p>
                    </div>
                    <p>{inr(top.price)} at {top.minBuyers} buyers, {discountPct(b.pool.standardPrice, top.price)}% below standard</p>
                    <BidStatusBadge status={b.status} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="d-panel d-chart" aria-labelledby="chart-h">
          <div className="d-review-chart__heading">
            <h2 id="chart-h">Estimated value by buyer tier</h2>
            <p className="d-muted">
              {showingDemoBidMetrics ? 'Illustrative demo values' : 'Totals from your submitted bids'}
            </p>
          </div>

          <div className={`d-review-chart d-review-chart--${chartView}`}>
            <button
              className={`d-review-chart__switch d-review-chart__switch--${chartView}`}
              type="button"
              onClick={() => setChartView(chartView === 'bar' ? 'pie' : 'bar')}
              aria-label={chartView === 'bar' ? 'Switch to pie chart' : 'Switch to bar chart'}
              title={chartView === 'bar' ? 'Switch to pie chart' : 'Switch to bar chart'}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {chartView === 'bar'
                  ? <path d="M5 12h14m-6-6 6 6-6 6" />
                  : <path d="M19 12H5m6 6-6-6 6-6" />}
              </svg>
            </button>

            {chartView === 'bar' ? (
              <div className="d-review-bars d-chart-entrance" aria-label="Estimated value for each buyer tier">
                {chartData.map((item, index) => (
                  <div className="d-review-bars__item" key={item.buyers}>
                    <strong>{inr(item.value)}</strong>
                    <div className="d-review-bars__track">
                      <div
                        className="d-review-bars__bar d-animated-bar"
                        style={{
                          height: `${Math.max(5, (item.value / chartMax) * 100)}%`,
                          background: chartColors[index],
                          animationDelay: `${index * 120}ms`,
                        }}
                        title={`${item.buyers} buyers: ${inr(item.value)}`}
                      />
                    </div>
                    <span>{item.buyers} buyers</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="d-review-pie-layout d-chart-entrance">
                <div
                  className="d-review-pie d-animated-pie"
                  style={{ background: `conic-gradient(${pieGradient})` }}
                  role="img"
                  aria-label="Pie chart showing estimated values for 5, 10, 15 and 20 buyer tiers"
                  title="Estimated value distribution across buyer tiers"
                >
                  <div className="d-review-pie__center">
                    <strong>{inr(chartTotal)}</strong>
                    <span>Total value</span>
                  </div>
                </div>
                <ul className="d-review-legend">
                  {chartData.map((item, index) => (
                    <li key={item.buyers}>
                      <span className="d-review-legend__dot" style={{ background: chartColors[index] }} />
                      <span>{item.buyers} buyers</span>
                      <strong>{inr(item.value)}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
