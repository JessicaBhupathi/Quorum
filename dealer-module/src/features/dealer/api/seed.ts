import type { Bid, BidTier, Dealer, Pool, PurchaseSummary } from '../types';
import { credentialHash, sha256Hex } from './hash';

export const DEMO_PASSWORD = 'DemoPass123!';
export const SCHEMA_VERSION = 2;

/** Mock-only: deal codes are stored hashed here too, never as plain text. */
export const hashMockCode = (code: string): Promise<string> => sha256Hex(`bulkbuy-mock-pepper:${code.trim().toUpperCase()}`);

export interface DealerRecord extends Dealer {
  passwordHash: string;
}
export interface OfferRecord {
  id: string;
  reference: string;
  poolId: string;
  dealerId: string;
  /** Private to the "server": only the masked form ever leaves the API. */
  buyerFullName: string;
  product: string;
  approvedPrice: number;
  deposit: number;
  validUntil: string;
  createdAt: string;
  status: 'active' | 'used';
}
export interface CodeRecord {
  offerId: string;
  codeHash: string;
  usedAt: string | null;
}
export interface PurchaseRecord extends PurchaseSummary {
  offerId: string;
  dealerId: string;
}
export interface AttemptRecord {
  dealerId: string;
  at: number;
  success: boolean;
}
export interface Db {
  version: number;
  settings: { registrationEnabled: boolean };
  dealers: DealerRecord[];
  pools: Pool[];
  bids: Bid[];
  offers: OfferRecord[];
  codes: CodeRecord[];
  purchases: PurchaseRecord[];
  attempts: AttemptRecord[];
}

const DAY = 86_400_000;
const HOUR = 3_600_000;

function tiers(p5: number, p10: number, p15: number, p20: number): BidTier[] {
  return [
    { minBuyers: 5, price: p5 },
    { minBuyers: 10, price: p10 },
    { minBuyers: 15, price: p15 },
    { minBuyers: 20, price: p20 },
  ];
}

/** Sample data for the dealer screens. Dates are relative to `now` so countdowns always make sense. */
export async function buildSeed(now: number): Promise<Db> {
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();
  const demo = [
    ['dealer-a', 'Sri Sai Electronics', 'Ramesh Kumar', '9848011111', 'dealer-a@demo.in', 'Hyderabad', '36ABCDE1234F1Z5'],
    ['dealer-b', 'Bengaluru Cool Home Appliances', 'Anitha Rao', '9845022222', 'dealer-b@demo.in', 'Bengaluru', '29BCDEF2345G1Z6'],
    ['dealer-c', 'Deccan Home Retail', 'Imran Sheikh', '9700033333', 'dealer-c@demo.in', 'Chennai', '33CDEFG3456H1Z7'],
  ] as const;

  const dealers: DealerRecord[] = await Promise.all(
    demo.map(async ([id, businessName, ownerName, phone, email, city, gstin]) => ({
      id,
      businessName,
      ownerName,
      phone,
      email,
      city,
      gstin,
      verified: true,
      createdAt: iso(-60 * DAY),
      passwordHash: await credentialHash(email, DEMO_PASSWORD),
    })),
  );

  const pool = (
    id: string,
    title: string,
    category: Pool['category'],
    brand: string | null,
    city: string,
    standardPrice: number,
    deposit: number,
    memberCount: number,
    closesInMs: number,
    status: Pool['status'],
  ): Pool => ({
    id, title, category, brand, city, standardPrice, deposit, memberCount,
    minBuyers: 5, maxBuyers: 20, closesAt: iso(closesInMs), status,
  });

  const pools: Pool[] = [
    pool('p-ac-blr', 'Split AC, 1.5 ton', 'Appliance', null, 'Bengaluru', 60000, 1000, 14, 4 * DAY, 'open'),
    pool('p-car-hyd', 'Hyundai cars, any model', 'Car', 'Hyundai', 'Hyderabad', 950000, 5000, 9, 9 * DAY, 'open'),
    pool('p-bike-blr', 'Honda two-wheelers', 'Two-wheeler', 'Honda', 'Bengaluru', 95000, 1000, 17, 3 * DAY, 'open'),
    pool('p-sofa-chn', 'Sofa sets', 'Furniture', null, 'Chennai', 45000, 500, 6, 12 * DAY, 'open'),
    pool('p-fridge-hyd', 'Double-door refrigerators', 'Appliance', null, 'Hyderabad', 38000, 500, 11, 6 * DAY, 'open'),
    pool('p-scooter-pune', 'Electric scooters', 'Two-wheeler', null, 'Pune', 120000, 1000, 19, 30 * HOUR, 'bidding'),
    pool('p-wm-chn', 'Washing machines', 'Appliance', null, 'Chennai', 32000, 500, 20, -3 * DAY, 'closed'),
    pool('p-tv-blr', 'Smart TVs, 43 inch', 'Appliance', null, 'Bengaluru', 30000, 500, 20, -6 * DAY, 'closed'),
    pool('p-ac-old', 'Air coolers', 'Appliance', null, 'Hyderabad', 18000, 500, 20, -10 * DAY, 'closed'),
  ];

  const bid = (
    id: string,
    poolId: string,
    dealerId: string,
    t: BidTier[],
    status: Bid['status'],
    submittedAgoMs: number,
  ): Bid => ({ id, poolId, dealerId, tiers: t, stockConfirmed: true, status, submittedAt: iso(-submittedAgoMs) });

  const bids: Bid[] = [
    bid('b-1', 'p-scooter-pune', 'dealer-b', tiers(116000, 112000, 107500, 103000), 'sealed', 5 * HOUR),
    bid('b-2', 'p-wm-chn', 'dealer-b', tiers(31000, 29500, 28000, 26800), 'won', 8 * DAY),
    bid('b-3', 'p-tv-blr', 'dealer-b', tiers(29500, 28200, 26900, 25400), 'lost', 11 * DAY),
    bid('b-4', 'p-ac-blr', 'dealer-a', tiers(59000, 57000, 54500, 52600), 'sealed', 20 * HOUR),
  ];

  // Approved offers, each with a one-time deal code (same demo codes as the reference backend).
  const offerRows: [string, string, string, string, string, number, number, string, string][] = [
    ['o-act-1', 'OF-1001', 'p-wm-chn', 'dealer-b', 'Priya Sharma', 26800, 6 * DAY, 'active', 'BB-7K2Q-41'],
    ['o-act-2', 'OF-1002', 'p-wm-chn', 'dealer-b', 'Rahul Verma', 26800, 6 * DAY, 'active', 'BB-9M4R-52'],
    ['o-act-3', 'OF-1003', 'p-wm-chn', 'dealer-b', 'Sneha Reddy', 26800, 6 * DAY, 'active', 'BB-3C8W-63'],
    ['o-exp', 'OF-1004', 'p-wm-chn', 'dealer-b', 'Arjun Nair', 26800, -1 * DAY, 'active', 'BB-EXPD-10'],
    ['o-used', 'OF-1005', 'p-wm-chn', 'dealer-b', 'Meera Iyer', 26800, 3 * DAY, 'used', 'BB-USED-77'],
    ['o-other', 'OF-2001', 'p-ac-old', 'dealer-a', 'Priya Sharma', 14500, 6 * DAY, 'active', 'BB-OTHR-31'],
  ];
  const offers: OfferRecord[] = [];
  const codes: CodeRecord[] = [];
  for (const [id, reference, poolId, dealerId, buyerFullName, approvedPrice, validIn, status, code] of offerRows) {
    offers.push({
      id, reference, poolId, dealerId, buyerFullName, approvedPrice, deposit: 500,
      product: pools.find((p) => p.id === poolId)!.title,
      validUntil: iso(validIn), createdAt: iso(-2 * DAY), status: status as OfferRecord['status'],
    });
    codes.push({ offerId: id, codeHash: await hashMockCode(code), usedAt: status === 'used' ? iso(-DAY) : null });
  }
  const purchases: PurchaseRecord[] = [
    {
      offerId: 'o-used', dealerId: 'dealer-b', reference: 'PC-SEED-0001', confirmedAt: iso(-DAY),
      transactionRef: 'TXN-SEED-0001', invoiceNumber: 'INV-0001', amount: 26800,
      purchaseDate: iso(-DAY).slice(0, 10), productDetail: 'Front-load washing machine 7 kg',
    },
  ];

  return {
    version: SCHEMA_VERSION, settings: { registrationEnabled: true }, dealers, pools, bids,
    offers, codes, purchases, attempts: [],
  };
}

