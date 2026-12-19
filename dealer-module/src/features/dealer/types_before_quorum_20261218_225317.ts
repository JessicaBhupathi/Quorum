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

export interface DealerDocument {
  documentId: number;
  filename: string;
  fileSize: number;
  contentType: string;
  status: string;
  uploadedAt: string | null;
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
  | 'registration_disabled'
  | 'not_found'
  | 'not_verified'
  | 'pool_closed'
  | 'already_bid'
  | 'bid_immutable'
  | 'invalid_bid'
  | 'invalid_input'
  | 'invalid_code'
  | 'too_many_attempts'
  | 'offer_expired'
  | 'already_confirmed'
  | 'duplicate_transaction'
  | 'amount_mismatch'
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'server_error'
  | 'network';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  /** Per-field messages from the server (field name -> message), when it sent any. */
  readonly fields?: Record<string, string>;
  constructor(code: ApiErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.fields = fields;
  }
}

// ---- Day 2: registration switch, offers, QR verification and purchase confirmation ----------------

export interface RegistrationSettings {
  /** Admin switch. When false the registration form must not be offered. */
  registrationEnabled: boolean;
}

export type OfferStatus = 'active' | 'expired' | 'used';

export interface PurchaseSummary {
  reference: string;
  confirmedAt: string;
  transactionRef: string;
  invoiceNumber: string;
  amount: number;
  /** YYYY-MM-DD */
  purchaseDate: string;
  productDetail: string;
}

/** A buyer's approved offer as shown to the dealer. Contains no buyer phone, full name or secrets. */
export interface ApprovedOffer {
  offerId: string;
  reference: string;
  product: string;
  poolId: string;
  poolRef: string;
  approvedPrice: number;
  deposit: number;
  /** approvedPrice minus deposit, collected at the showroom. */
  balanceDue: number;
  validUntil: string;
  status: OfferStatus;
  /** First name and last initial only, e.g. "Priya S." */
  buyerName: string;
  purchase: PurchaseSummary | null;
}

export interface PurchaseInput {
  transactionRef: string;
  invoiceNumber: string;
  /** Whole rupees. Must equal the approved price. */
  amount: number;
  /** YYYY-MM-DD, the dealer's local date. */
  purchaseDate: string;
  productDetail: string;
  notes?: string;
}

/**
 * Everything the dealer screens need from a backend. Two implementations exist and must stay
 * interchangeable (the same contract tests run against both): `mockApi` (browser sample data)
 * and `createHttpApi` (the real REST backend, see docs/API_CONTRACT.md).
 *
 * The `dealerId` arguments on older methods are kept for compatibility. A real backend ignores
 * them and uses the signed-in session instead, so one dealer can never ask for another's data.
 */
export interface DealerApi {
  register(input: RegisterInput): Promise<Dealer>;
  uploadDocument(file: File): Promise<DealerDocument>;
  login(email: string, password: string): Promise<Dealer>;
  getDealer(id: string): Promise<Dealer>;
  listPools(filter?: PoolFilter): Promise<Pool[]>;
  getPool(id: string): Promise<Pool>;
  listMyBids(dealerId: string): Promise<BidWithPool[]>;
  submitBid(dealerId: string, poolId: string, input: SubmitBidInput): Promise<Bid>;

  getRegistrationSettings(): Promise<RegistrationSettings>;
  /** The signed-in dealer restored from the server session, or null. Never throws for "not signed in". */
  getSession(): Promise<Dealer | null>;
  logout(): Promise<void>;
  /** Check a QR/manual deal code. Rejects with `invalid_code` for unknown or someone else's codes. */
  verifyCode(code: string): Promise<ApprovedOffer>;
  getOffer(offerId: string): Promise<ApprovedOffer>;
  confirmPurchase(offerId: string, input: PurchaseInput): Promise<PurchaseSummary>;
}
