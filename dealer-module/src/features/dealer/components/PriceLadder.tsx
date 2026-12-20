import { TIER_SIZES } from '../types';
import { inr } from '../lib/format';

interface Props {
  standardPrice: number;
  /** Price per tier in rupees, or null where nothing valid has been entered yet. */
  prices: Record<number, number | null>;
}

/** Stepped bars: the standard price, then the price at 5, 10, 15 and 20 buyers. It redraws as the dealer types. */
export function PriceLadder({ standardPrice, prices }: Props) {
  const columns = [
    { key: 'std', label: 'Standard', price: standardPrice as number | null, std: true },
    ...TIER_SIZES.map((s) => ({ key: String(s), label: `${s} buyers`, price: prices[s] ?? null, std: false })),
  ];
  return (
    <figure className="d-ladder" aria-hidden="true">
      <div className="d-ladder__bars">
        {columns.map((c) => {
          const height = c.price === null ? 14 : Math.max(18, Math.min(100, (c.price / standardPrice) * 100));
          return (
            <div className="d-ladder__col" key={c.key}>
              <span className="d-ladder__value">{c.price === null ? '-' : inr(c.price)}</span>
              <div
                className={`d-ladder__bar${c.std ? ' d-ladder__bar--std' : ''}${c.price === null ? ' d-ladder__bar--empty' : ''}`}
                style={{ height: `${height}%` }}
              />
              <span className="d-ladder__label">{c.label}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
