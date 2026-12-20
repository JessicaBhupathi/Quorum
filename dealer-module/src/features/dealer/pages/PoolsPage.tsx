import { useMemo, useState } from 'react';
import { api } from '../api';
import { useDealer } from '../auth/AuthContext';
import { PoolCard } from '../components/PoolCard';
import { DEMO_REVIEW_POOLS } from '../demoReviewData';
import { useAsync } from '../lib/useAsync';
import { CITIES, POOL_CATEGORIES, type PoolCategory } from '../types';

type Sort = 'closing' | 'buyers';

export function PoolsPage() {
  const dealer = useDealer();
  const [category, setCategory] = useState<PoolCategory | ''>('');
  const [city, setCity] = useState('');
  const [sort, setSort] = useState<Sort>('closing');

  const pools = useAsync(
    () => api.listPools({ category: category || undefined, city: city || undefined }),
    [category, city],
  );
  const bids = useAsync(() => api.listMyBids(dealer.id), [dealer.id]);

  const showingDemoPools =
    !pools.loading && !pools.error && (pools.data?.length ?? 0) === 0;

  const bidByPool = useMemo(
    () => new Map((bids.data ?? []).map((b) => [b.poolId, b])),
    [bids.data],
  );

  const sorted = useMemo(() => {
    const list = pools.data?.length
      ? [...pools.data]
      : DEMO_REVIEW_POOLS.filter((pool) =>
          (!category || pool.category === category) &&
          (!city || pool.city === city)
        );

    return sort === 'closing'
      ? list.sort((a, b) => a.closesAt.localeCompare(b.closesAt))
      : list.sort((a, b) => b.memberCount - a.memberCount);
  }, [pools.data, sort, category, city]);

  return (
    <>
      <h1>Available buyer pools</h1>
      <p className="d-muted">Buyers have paid a deposit to join these pools. You see how many, never who.</p>

      <form className="d-filters" aria-label="Filter pools" onSubmit={(e) => e.preventDefault()}>
        <div className="d-field">
          <label htmlFor="f-category">Product category</label>
          <select id="f-category" value={category} onChange={(e) => setCategory(e.target.value as PoolCategory | '')}>
            <option value="">All categories</option>
            {POOL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="d-field">
          <label htmlFor="f-city">City</label>
          <select id="f-city" value={city} onChange={(e) => setCity(e.target.value)}>
            <option value="">All cities</option>
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="d-field">
          <label htmlFor="f-sort">Sort by</label>
          <select id="f-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="closing">Closing soonest</option>
            <option value="buyers">Most buyers</option>
          </select>
        </div>
      </form>

      {pools.loading && <p className="d-loading" role="status">Loading pools...</p>}
      {pools.error && (
        <p className="d-alert" role="alert">
          {pools.error} <button className="d-link" type="button" onClick={pools.reload}>Try again</button>
        </p>
      )}

      {!pools.loading && !pools.error && (
        <>
          {showingDemoPools && (
            <p className="d-demo-banner" role="note">
              Temporary demo preview ? these pools are illustrative only. Live pools will appear here when available.
            </p>
          )}
          <p className="d-count" role="status">
            {sorted.length} {sorted.length === 1 ? 'pool' : 'pools'} {showingDemoPools ? 'in demo preview' : 'open for bids'}
          </p>
          {sorted.length === 0 ? (
            <p className="d-empty">No pools match these filters. Clear a filter to see more.</p>
          ) : (
            <div className="d-grid-cards">
              {sorted.map((p) => (
                <PoolCard
                  key={p.id}
                  pool={p}
                  bid={showingDemoPools ? undefined : bidByPool.get(p.id)}
                  demoOnly={showingDemoPools}
                />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
