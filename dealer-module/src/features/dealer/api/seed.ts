import type { Bid, BidTier, Dealer, Pool } from '../types';
import { credentialHash } from './hash';

export const DEMO_PASSWORD = 'DemoPass123!';
export const SCHEMA_VERSION = 1;

export interface DealerRecord extends Dealer {
  passwordHash: string;
}
export interface Db {
  version: number;
  dealers: DealerRecord[];
  pools: Pool[];
  bids: Bid[];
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

  return { version: SCHEMA_VERSION, dealers, pools, bids };
}

