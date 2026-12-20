export type DealerBidSize = 5 | 10 | 15 | 20;

export type DealerBidStatus = 'active' | 'expired';

export interface DealerCreatedBid {
  id: string;
  dealerId: string;
  companyName: string;
  city: string;
  buyerCount: DealerBidSize;
  productName: string;
  modelName: string;
  quantity: number;
  unitPrice: number;
  createdAt: string;
  expiresAt: string;
  status: DealerBidStatus;
}

const BID_STORAGE_PREFIX = 'quorum-dealer-created-bids';

export function getDealerBidsKey(dealerId: string): string {
  return `${BID_STORAGE_PREFIX}-${dealerId}`;
}

export function getDealerBids(dealerId: string): DealerCreatedBid[] {
  try {
    const saved = localStorage.getItem(getDealerBidsKey(dealerId));
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is DealerCreatedBid =>
        item &&
        typeof item.id === 'string' &&
        typeof item.dealerId === 'string' &&
        typeof item.companyName === 'string' &&
        typeof item.city === 'string' &&
        typeof item.buyerCount === 'number' &&
        typeof item.productName === 'string' &&
        typeof item.modelName === 'string' &&
        typeof item.quantity === 'number' &&
        typeof item.unitPrice === 'number' &&
        typeof item.createdAt === 'string' &&
        typeof item.expiresAt === 'string' &&
        (item.status === 'active' || item.status === 'expired'),
    );
  } catch {
    return [];
  }
}

export function saveDealerBids(
  dealerId: string,
  bids: DealerCreatedBid[],
): void {
  localStorage.setItem(
    getDealerBidsKey(dealerId),
    JSON.stringify(bids),
  );
}

export function createDealerBid(
  input: Omit<DealerCreatedBid, 'id' | 'createdAt' | 'status'>,
): DealerCreatedBid {
  const now = new Date();

  const minimumExpiry = new Date(now);
  minimumExpiry.setMonth(minimumExpiry.getMonth() + 2);

  const requestedExpiry = new Date(input.expiresAt);

  if (
    Number.isNaN(requestedExpiry.getTime()) ||
    requestedExpiry < minimumExpiry
  ) {
    throw new Error('Bid expiration must be at least two months from today.');
  }

  return {
    ...input,
    id: `QBID-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    createdAt: now.toISOString(),
    status: 'active',
  };
}

export function refreshExpiredDealerBids(
  dealerId: string,
): DealerCreatedBid[] {
  const bids = getDealerBids(dealerId);
  const now = Date.now();

  const updated = bids.map((bid) => {
    if (
      bid.status === 'active' &&
      new Date(bid.expiresAt).getTime() <= now
    ) {
      return { ...bid, status: 'expired' as const };
    }

    return bid;
  });

  saveDealerBids(dealerId, updated);

  return updated;
}