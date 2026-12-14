export function inr(amount: number): string {
  return `\u20B9${amount.toLocaleString('en-IN')}`;
}

/** Whole-number percentage saved against the standard price (never negative). */
export function discountPct(standard: number, price: number): number {
  if (standard <= 0) return 0;
  return Math.max(0, Math.round((1 - price / standard) * 100));
}

export interface TimeLeft {
  expired: boolean;
  label: string;
  /** Under 48 hours left. */
  urgent: boolean;
}

export function timeLeft(closesAt: string, now: number = Date.now()): TimeLeft {
  const ms = new Date(closesAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return { expired: true, label: 'Closed', urgent: false };
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  let label: string;
  if (days >= 1) label = `${days} ${days === 1 ? 'day' : 'days'} ${hours} hr left`;
  else if (hours >= 1) label = `${hours} hr ${mins} min left`;
  else label = `${Math.max(mins, 1)} min left`;
  return { expired: false, label, urgent: ms < 48 * 3_600_000 };
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso),
  );
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(
    new Date(iso),
  );
}

export const POOL_STATUS_LABELS = {
  open: 'Open for buyers',
  bidding: 'Bidding open',
  offer_published: 'Offer published',
  closed: 'Closed',
} as const;
