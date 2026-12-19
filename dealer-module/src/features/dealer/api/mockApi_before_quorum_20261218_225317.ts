import {
  ApiError,
  TIER_SIZES,
  type ApprovedOffer,
  type Bid,
  type BidWithPool,
  type Dealer,
  type DealerDocument,
  type DealerApi,
  type Pool,
  type PoolFilter,
  type PurchaseInput,
  type PurchaseSummary,
  type RegisterInput,
  type RegistrationSettings,
  type SubmitBidInput,
} from '../types';
import { isValidDealCode, normalizePhone, parsePrice, validateBid, validatePurchase, validateRegister } from '../lib/validation';
import { credentialHash } from './hash';
import { buildSeed, hashMockCode, SCHEMA_VERSION, type Db, type DealerRecord, type OfferRecord } from './seed';
import { readJson, removeKey, writeJson } from './storage';

const DB_KEY = 'bulkbuy.mock.v1';

/** `delayMs` simulates network latency; tests set it to 0. */
export const mockConfig = {
  delayMs: 150,
  /**
   * Like the real server, refuse pool, bid and offer calls when nobody is signed in and always use the
   * signed-in dealer instead of a dealer id passed by the caller. Turn off only for legacy unit tests.
   */
  requireSession: true,
};

let dbPromise: Promise<Db> | null = null;

async function loadDb(): Promise<Db> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const saved = readJson<Db>(DB_KEY);
      if (saved && saved.version === SCHEMA_VERSION) return saved;
      const fresh = await buildSeed(Date.now());
      writeJson(DB_KEY, fresh);
      return fresh;
    })();
  }
  return dbPromise;
}

const persist = (db: Db): void => writeJson(DB_KEY, db);
const pause = (): Promise<void> =>
  mockConfig.delayMs > 0 ? new Promise((r) => setTimeout(r, mockConfig.delayMs)) : Promise.resolve();

/** Wipe the sample database; the next call re-seeds it. */
export function resetMockDb(): void {
  removeKey(DB_KEY);
  dbPromise = null;
}

function publicDealer(record: DealerRecord): Dealer {
  const { passwordHash: _omit, ...dealer } = record;
  void _omit;
  return dealer;
}

const isBiddable = (pool: Pool, now: number): boolean =>
  (pool.status === 'open' || pool.status === 'bidding') && new Date(pool.closesAt).getTime() > now;

const newId = (): string =>
  typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const SESSION_KEY = 'bulkbuy.dealer.session';
const MAX_FAILED_VERIFY = 10;
const VERIFY_WINDOW_MS = 15 * 60_000;

function currentDealerId(): string | null {
  const id = readJson<string>(SESSION_KEY);
  return typeof id === 'string' ? id : null;
}

async function requireDealer(): Promise<{ db: Db; dealer: DealerRecord }> {
  const db = await loadDb();
  const id = currentDealerId();
  const dealer = id ? db.dealers.find((d) => d.id === id) : undefined;
  if (!dealer) throw new ApiError('unauthorized', 'Sign in to continue.');
  return { db, dealer };
}

/** Signed-in dealer id when sessions are enforced; otherwise the caller-supplied id (legacy mode). */
async function actingDealerId(supplied: string): Promise<string> {
  if (!mockConfig.requireSession) return supplied;
  return (await requireDealer()).dealer.id;
}

async function requireSessionIfEnforced(): Promise<void> {
  if (mockConfig.requireSession) await requireDealer();
}

const maskedName = (full: string): string => {
  const parts = full.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

function offerView(db: Db, offer: OfferRecord, now = Date.now()): ApprovedOffer {
  const purchase = db.purchases.find((p) => p.offerId === offer.id);
  const status = offer.status === 'used' ? 'used' : new Date(offer.validUntil).getTime() <= now ? 'expired' : 'active';
  return {
    offerId: offer.id, reference: offer.reference, product: offer.product, poolId: offer.poolId,
    poolRef: offer.poolId.toUpperCase(), approvedPrice: offer.approvedPrice, deposit: offer.deposit,
    balanceDue: offer.approvedPrice - offer.deposit, validUntil: offer.validUntil, status,
    buyerName: maskedName(offer.buyerFullName), // never the phone or the full name
    purchase: purchase ? { ...purchaseSummary(purchase) } : null,
  };
}

function purchaseSummary(p: PurchaseSummary): PurchaseSummary {
  const { reference, confirmedAt, transactionRef, invoiceNumber, amount, purchaseDate, productDetail } = p;
  return { reference, confirmedAt, transactionRef, invoiceNumber, amount, purchaseDate, productDetail };
}

/** Test/admin helpers that stand in for the admin console (not part of DealerApi). */
export const mockAdmin = {
  async setRegistrationEnabled(enabled: boolean): Promise<void> {
    const db = await loadDb();
    db.settings.registrationEnabled = enabled;
    persist(db);
  },
  async verifyDealer(id: string): Promise<void> {
    const db = await loadDb();
    const d = db.dealers.find((x) => x.id === id);
    if (d) d.verified = true;
    persist(db);
  },
  async verifyDealerByEmail(email: string): Promise<void> {
    const db = await loadDb();
    const d = db.dealers.find((x) => x.email === email.trim().toLowerCase());
    if (d) d.verified = true;
    persist(db);
  },
};

export const mockApi: DealerApi = {
  async uploadDocument(file: File): Promise<DealerDocument> {
    await pause();
    await requireDealer();

    const extension = file.name.toLowerCase().split('.').pop();
    const allowed = ['pdf', 'jpg', 'jpeg', 'png'];
    if (!extension || !allowed.includes(extension)) {
      throw new ApiError('invalid_input', 'Upload a PDF, JPG or PNG document.');
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      throw new ApiError('invalid_input', 'The document must be non-empty and 5 MB or smaller.');
    }

    return {
      documentId: Date.now(),
      filename: file.name,
      fileSize: file.size,
      contentType: file.type || 'application/octet-stream',
      status: 'pending',
      uploadedAt: new Date().toISOString(),
    };
  },

  async register(input: RegisterInput): Promise<Dealer> {
    await pause();
    const db = await loadDb();
    if (!db.settings.registrationEnabled) {
      throw new ApiError('registration_disabled', 'Dealer registration is closed. Ask a BulkBuy admin to enable it.');
    }
    const invalid = validateRegister({ ...input, confirmPassword: input.password });
    if (Object.keys(invalid).length > 0) {
      throw new ApiError('invalid_input', 'Check the highlighted fields.', invalid as Record<string, string>);
    }
    const email = input.email.trim().toLowerCase();
    const phone = normalizePhone(input.phone) as string;
    if (db.dealers.some((d) => d.email === email)) {
      throw new ApiError('email_taken', 'An account with this email already exists. Sign in instead.');
    }
    const record: DealerRecord = {
      id: `dealer-${newId()}`,
      businessName: input.businessName.trim(),
      ownerName: input.ownerName.trim(),
      phone,
      email,
      city: input.city,
      gstin: input.gstin.trim().toUpperCase(),
      verified: false, // an admin verifies new dealers before they can bid
      createdAt: new Date().toISOString(),
      passwordHash: await credentialHash(email, input.password),
    };
    db.dealers.push(record);
    persist(db);
    writeJson(SESSION_KEY, record.id);
    return publicDealer(record);
  },

  async login(email: string, password: string): Promise<Dealer> {
    await pause();
    const db = await loadDb();
    const hash = await credentialHash(email, password);
    const found = db.dealers.find((d) => d.email === email.trim().toLowerCase());
    // Same message for unknown email and wrong password: never reveal which one failed.
    if (!found || found.passwordHash !== hash) {
      throw new ApiError('invalid_credentials', 'Email or password is incorrect.');
    }
    writeJson(SESSION_KEY, found.id);
    return publicDealer(found);
  },

  async getDealer(id: string): Promise<Dealer> {
    await pause();
    const found = (await loadDb()).dealers.find((d) => d.id === id);
    if (!found) throw new ApiError('not_found', 'Dealer not found.');
    return publicDealer(found);
  },

  async listPools(filter: PoolFilter = {}): Promise<Pool[]> {
    await pause();
    await requireSessionIfEnforced();
    const now = Date.now();
    return (await loadDb()).pools
      .filter((p) => isBiddable(p, now))
      .filter((p) => !filter.category || p.category === filter.category)
      .filter((p) => !filter.city || p.city === filter.city)
      .map((p) => ({ ...p }));
  },

  async getPool(id: string): Promise<Pool> {
    await pause();
    await requireSessionIfEnforced();
    const found = (await loadDb()).pools.find((p) => p.id === id);
    if (!found) throw new ApiError('not_found', 'This pool does not exist.');
    return { ...found };
  },

  async listMyBids(suppliedDealerId: string): Promise<BidWithPool[]> {
    await pause();
    const dealerId = await actingDealerId(suppliedDealerId);
    const db = await loadDb();
    return db.bids
      .filter((b) => b.dealerId === dealerId) // a dealer only ever receives their own bids
      .map((b) => ({ ...b, pool: { ...(db.pools.find((p) => p.id === b.poolId) as Pool) } }))
      .filter((b) => Boolean(b.pool.id))
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  },

  async submitBid(suppliedDealerId: string, poolId: string, input: SubmitBidInput): Promise<Bid> {
    await pause();
    const dealerId = await actingDealerId(suppliedDealerId);
    const db = await loadDb();
    const dealer = db.dealers.find((d) => d.id === dealerId);
    if (!dealer) throw new ApiError('not_found', 'Dealer not found.');
    if (!dealer.verified) {
      throw new ApiError('not_verified', 'Your business is still being verified. You can bid once an admin approves it.');
    }
    const pool = db.pools.find((p) => p.id === poolId);
    if (!pool) throw new ApiError('not_found', 'This pool does not exist.');
    if (!isBiddable(pool, Date.now())) throw new ApiError('pool_closed', 'This pool is closed for bids.');
    if (db.bids.some((b) => b.poolId === poolId && b.dealerId === dealerId)) {
      throw new ApiError('already_bid', 'You have already placed a sealed bid on this pool.');
    }
    if (!input.stockConfirmed) throw new ApiError('invalid_bid', 'Confirm that you have stock for the full pool.');
    const checked = validateBid(
      Object.fromEntries(TIER_SIZES.map((s) => [s, String(input.prices[s] ?? '')])) as Record<(typeof TIER_SIZES)[number], string>,
      pool.standardPrice,
    );
    if (!checked.prices) throw new ApiError('invalid_bid', 'The bid prices are not valid.');

    const bid: Bid = {
      id: `b-${newId()}`,
      poolId,
      dealerId,
      tiers: TIER_SIZES.map((size) => ({ minBuyers: size, price: checked.prices![size] })),
      stockConfirmed: true,
      status: 'sealed',
      submittedAt: new Date().toISOString(),
    };
    db.bids.push(bid);
    persist(db);
    return { ...bid };
  },

  async getRegistrationSettings(): Promise<RegistrationSettings> {
    await pause();
    return { registrationEnabled: (await loadDb()).settings.registrationEnabled };
  },

  async getSession(): Promise<Dealer | null> {
    await pause();
    const id = currentDealerId();
    if (!id) return null;
    const found = (await loadDb()).dealers.find((d) => d.id === id);
    if (!found) {
      removeKey(SESSION_KEY);
      return null;
    }
    return publicDealer(found);
  },

  async logout(): Promise<void> {
    await pause();
    removeKey(SESSION_KEY);
  },

  async verifyCode(code: string): Promise<ApprovedOffer> {
    await pause();
    const { db, dealer } = await requireDealer();
    if (!dealer.verified) throw new ApiError('not_verified', 'Your business is still being verified.');
    const now = Date.now();
    const failed = db.attempts.filter((a) => a.dealerId === dealer.id && !a.success && now - a.at < VERIFY_WINDOW_MS).length;
    if (failed >= MAX_FAILED_VERIFY) throw new ApiError('too_many_attempts', 'Too many wrong codes. Wait 15 minutes and try again.');

    const normalized = code.trim().toUpperCase();
    const hash = isValidDealCode(normalized) ? await hashMockCode(normalized) : null;
    const found = hash ? db.codes.find((c) => c.codeHash === hash) : undefined;
    const offer = found ? db.offers.find((o) => o.id === found.offerId) : undefined;
    // Someone else's code looks exactly like a code that does not exist.
    if (!offer || offer.dealerId !== dealer.id) {
      db.attempts.push({ dealerId: dealer.id, at: now, success: false });
      persist(db);
      throw new ApiError('invalid_code', 'This code is not valid. Check it and try again.');
    }
    db.attempts.push({ dealerId: dealer.id, at: now, success: true });
    persist(db);
    return offerView(db, offer, now);
  },

  async getOffer(offerId: string): Promise<ApprovedOffer> {
    await pause();
    const { db, dealer } = await requireDealer();
    const offer = db.offers.find((o) => o.id === offerId && o.dealerId === dealer.id);
    if (!offer) throw new ApiError('not_found', 'Offer not found.');
    return offerView(db, offer);
  },

  async confirmPurchase(offerId: string, input: PurchaseInput): Promise<PurchaseSummary> {
    await pause();
    const { db, dealer } = await requireDealer();
    if (!dealer.verified) throw new ApiError('not_verified', 'Your business is still being verified.');
    const offer = db.offers.find((o) => o.id === offerId && o.dealerId === dealer.id);
    if (!offer) throw new ApiError('not_found', 'Offer not found.');
    const view = offerView(db, offer);
    if (view.status === 'used') throw new ApiError('already_confirmed', 'This purchase is already confirmed.');
    if (view.status === 'expired') throw new ApiError('offer_expired', 'This offer has expired and cannot be processed.');

    const errors = validatePurchase(
      {
        transactionRef: input.transactionRef, invoiceNumber: input.invoiceNumber, amount: String(input.amount),
        purchaseDate: input.purchaseDate, productDetail: input.productDetail, notes: input.notes ?? '',
      },
      offer.approvedPrice,
    );
    if (!errors.purchaseDate && input.purchaseDate < new Date(new Date(offer.createdAt).getTime() - 86_400_000).toISOString().slice(0, 10)) {
      errors.purchaseDate = 'The purchase date cannot be before the offer was approved.';
    }
    if (parsePrice(String(input.amount)) === null) errors.amount = 'Enter the sale amount in whole rupees.';
    if (Object.keys(errors).length > 0) {
      const onlyAmount = Object.keys(errors).length === 1 && errors.amount;
      throw new ApiError(onlyAmount ? 'amount_mismatch' : 'invalid_input', 'Check the transaction details.', errors as Record<string, string>);
    }
    if (db.purchases.some((p) => p.dealerId === dealer.id && p.transactionRef === input.transactionRef.trim())) {
      throw new ApiError('duplicate_transaction', 'This transaction reference was already used for another sale.');
    }

    const record = {
      offerId, dealerId: dealer.id,
      reference: `PC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomSuffix()}`,
      confirmedAt: new Date().toISOString(), transactionRef: input.transactionRef.trim(),
      invoiceNumber: input.invoiceNumber.trim(), amount: input.amount, purchaseDate: input.purchaseDate,
      productDetail: input.productDetail.trim(),
    };
    // Purchase, offer status and code usage change together.
    db.purchases.push(record);
    offer.status = 'used';
    const code = db.codes.find((c) => c.offerId === offerId);
    if (code) code.usedAt = record.confirmedAt;
    persist(db);
    return purchaseSummary(record);
  },
};

function randomSuffix(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}
