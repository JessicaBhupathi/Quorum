/**
 * Dealer-module contract. Shapes mirror the shared BulkBuy contract (Pool, Bid, Dealer)
 * so the mock API can be swapped for the real HTTP API without touching the screens.
 */
export const POOL_CATEGORIES = ['Car', 'Two-wheeler', 'Appliance', 'Furniture'] as const;
export type PoolCategory = (typeof POOL_CATEGORIES)[number];

export const CITIES = [
  'Bengaluru',
  'Chennai',
  'Delhi',
  'Hyderabad',
  'Mumbai',
  'Pune',
  'Vijayawada',
  'Visakhapatnam',
] as const;

/** Buyer-count tiers a dealer prices (today's checklist: 5, 10, 15 and 20 buyers). */
export const TIER_SIZES = [5, 10, 15, 20] as const;
export type TierSize = (typeof TIER_SIZES)[number];

export type PoolStatus = 'open' | 'bidding' | 'offer_published' | 'closed';

/** A pool as a dealer may see it: counts only, never buyer names or phone numbers. */
export interface Pool {
  id: string;
  title: string;
  category: PoolCategory;
  brand: string | null;
  city: string;
  standardPrice: number;
  deposit: number;
  memberCount: number;
  minBuyers: number;
  maxBuyers: number;
  closesAt: string;
  status: PoolStatus;
}

export interface BidTier {
  minBuyers: number;
  price: number;
}

export type BidStatus = 'sealed' | 'won' | 'lost';

export interface Bid {
  id: string;
  poolId: string;
  dealerId: string;
  tiers: BidTier[];
  stockConfirmed: boolean;
  status: BidStatus;
  submittedAt: string;
}

export interface BidWithPool extends Bid {
  pool: Pool;
}

export interface Dealer {
  id: string;
  businessName: string;
  ownerName: string;
  phone: string;
  email: string;
  city: string;
  gstin: string;
  verified: boolean;
  createdAt: string;
}

export interface RegisterInput {
  businessName: string;
  ownerName: string;
  phone: string;
  email: string;
  city: string;
  gstin: string;
  password: string;
}

export interface SubmitBidInput {
  prices: Record<TierSize, number>;
  stockConfirmed: boolean;
}

export interface PoolFilter {
  category?: PoolCategory;
  city?: string;
}

export type ApiErrorCode =
  | 'invalid_credentials'
  | 'email_taken'
  | 'not_found'
  | 'not_verified'
  | 'pool_closed'
  | 'already_bid'
  | 'invalid_bid'
  | 'invalid_input';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/** Everything the dealer screens need from a backend. mockApi implements it today. */
export interface DealerApi {
  register(input: RegisterInput): Promise<Dealer>;
  login(email: string, password: string): Promise<Dealer>;
  getDealer(id: string): Promise<Dealer>;
  listPools(filter?: PoolFilter): Promise<Pool[]>;
  getPool(id: string): Promise<Pool>;
  listMyBids(dealerId: string): Promise<BidWithPool[]>;
  submitBid(dealerId: string, poolId: string, input: SubmitBidInput): Promise<Bid>;
}
