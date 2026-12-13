import {
  ApiError,
  TIER_SIZES,
  type Bid,
  type BidWithPool,
  type Dealer,
  type DealerApi,
  type Pool,
  type PoolFilter,
  type RegisterInput,
  type SubmitBidInput,
} from '../types';
import { normalizePhone, validateBid } from '../lib/validation';
import { credentialHash } from './hash';
import { buildSeed, SCHEMA_VERSION, type Db, type DealerRecord } from './seed';
import { readJson, removeKey, writeJson } from './storage';

const DB_KEY = 'bulkbuy.mock.v1';

/** `delayMs` simulates network latency; tests set it to 0. */
export const mockConfig = { delayMs: 150 };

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

export const mockApi: DealerApi = {
  async register(input: RegisterInput): Promise<Dealer> {
    await pause();
    const db = await loadDb();
    const email = input.email.trim().toLowerCase();
    const phone = normalizePhone(input.phone);
    if (!phone) throw new ApiError('invalid_input', 'Enter a valid 10-digit Indian mobile number.');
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
    const now = Date.now();
    return (await loadDb()).pools
      .filter((p) => isBiddable(p, now))
      .filter((p) => !filter.category || p.category === filter.category)
      .filter((p) => !filter.city || p.city === filter.city)
      .map((p) => ({ ...p }));
  },

  async getPool(id: string): Promise<Pool> {
    await pause();
    const found = (await loadDb()).pools.find((p) => p.id === id);
    if (!found) throw new ApiError('not_found', 'This pool does not exist.');
    return { ...found };
  },

  async listMyBids(dealerId: string): Promise<BidWithPool[]> {
    await pause();
    const db = await loadDb();
    return db.bids
      .filter((b) => b.dealerId === dealerId) // a dealer only ever receives their own bids
      .map((b) => ({ ...b, pool: { ...(db.pools.find((p) => p.id === b.poolId) as Pool) } }))
      .filter((b) => Boolean(b.pool.id))
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  },

  async submitBid(dealerId: string, poolId: string, input: SubmitBidInput): Promise<Bid> {
    await pause();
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
};
