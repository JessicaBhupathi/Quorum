import { describe, expect, it } from 'vitest';
import { mockApi } from '../api/mockApi';
import { ApiError, type RegisterInput } from '../types';

const PRICES = { 5: 58000, 10: 55800, 15: 53400, 20: 51000 } as const;
const NEW_DEALER: RegisterInput = {
  businessName: 'Fresh Motors', ownerName: 'Neha Rao', phone: '+91 98450 99999', email: 'Neha@Fresh.in',
  city: 'Pune', gstin: '27AAAAA0000A1Z5', password: 'Strong123',
};

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof ApiError ? e.code : 'other';
  }
  return 'none';
}

describe('pools', () => {
  it('lists only open, unexpired pools', async () => {
    const pools = await mockApi.listPools();
    expect(pools.map((p) => p.id).sort()).toEqual(
      ['p-ac-blr', 'p-bike-blr', 'p-car-hyd', 'p-fridge-hyd', 'p-scooter-pune', 'p-sofa-chn'],
    );
  });
  it('filters by category and city', async () => {
    expect((await mockApi.listPools({ city: 'Hyderabad' })).map((p) => p.id).sort()).toEqual(['p-car-hyd', 'p-fridge-hyd']);
    expect((await mockApi.listPools({ category: 'Car' })).map((p) => p.id)).toEqual(['p-car-hyd']);
    expect(await mockApi.listPools({ category: 'Furniture', city: 'Pune' })).toEqual([]);
  });
  it('never exposes buyer identities, only counts', async () => {
    for (const pool of await mockApi.listPools()) {
      expect(Object.keys(pool).sort()).toEqual(
        ['brand', 'category', 'city', 'closesAt', 'deposit', 'id', 'maxBuyers', 'memberCount', 'minBuyers', 'standardPrice', 'status', 'title'],
      );
    }
  });
  it('returns not_found for an unknown pool', async () => expect(await codeOf(mockApi.getPool('nope'))).toBe('not_found'));
});

describe('auth', () => {
  it('signs in a demo dealer without leaking the password hash', async () => {
    const dealer = await mockApi.login('DEALER-B@demo.in', 'DemoPass123!');
    expect(dealer.id).toBe('dealer-b');
    expect(dealer.verified).toBe(true);
    expect('passwordHash' in dealer).toBe(false);
  });
  it('gives the same error for a wrong password and an unknown email', async () => {
    const wrong = mockApi.login('dealer-b@demo.in', 'WrongPass123!');
    const unknown = mockApi.login('ghost@demo.in', 'DemoPass123!');
    await expect(wrong).rejects.toMatchObject({ code: 'invalid_credentials' });
    await expect(unknown).rejects.toMatchObject({ code: 'invalid_credentials' });
    await expect(wrong).rejects.toThrow(/incorrect/);
  });
  it('registers an unverified dealer who can then sign in', async () => {
    const dealer = await mockApi.register(NEW_DEALER);
    expect(dealer.verified).toBe(false);
    expect(dealer.email).toBe('neha@fresh.in');
    expect(dealer.phone).toBe('9845099999');
    expect('passwordHash' in dealer).toBe(false);
    expect((await mockApi.login('neha@fresh.in', 'Strong123')).id).toBe(dealer.id);
  });
  it('rejects a duplicate email regardless of case', async () => {
    await mockApi.register(NEW_DEALER);
    expect(await codeOf(mockApi.register({ ...NEW_DEALER, email: 'NEHA@fresh.in' }))).toBe('email_taken');
    expect(await codeOf(mockApi.register({ ...NEW_DEALER, email: 'dealer-a@demo.in' }))).toBe('email_taken');
  });
});

describe('bids', () => {
  it('returns only the calling dealer\'s own bids, newest first, with their pool', async () => {
    const mine = await mockApi.listMyBids('dealer-b');
    expect(mine.map((b) => b.status)).toEqual(['sealed', 'won', 'lost']);
    expect(mine.every((b) => b.dealerId === 'dealer-b' && b.pool.id === b.poolId)).toBe(true);
    expect((await mockApi.listMyBids('dealer-a')).map((b) => b.poolId)).toEqual(['p-ac-blr']);
    expect(await mockApi.listMyBids('dealer-c')).toEqual([]);
  });
  it('seals a valid bid with the four tiers', async () => {
    const bid = await mockApi.submitBid('dealer-b', 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true });
    expect(bid.status).toBe('sealed');
    expect(bid.tiers.map((t) => t.minBuyers)).toEqual([5, 10, 15, 20]);
    expect(bid.tiers.map((t) => t.price)).toEqual([58000, 55800, 53400, 51000]);
    expect(JSON.parse(localStorage.getItem('bulkbuy.mock.v1')!).bids.some((b: { id: string }) => b.id === bid.id)).toBe(true);
  });
  it('allows only one bid per dealer per pool', async () => {
    await mockApi.submitBid('dealer-b', 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true });
    expect(await codeOf(mockApi.submitBid('dealer-b', 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('already_bid');
    expect(await codeOf(mockApi.submitBid('dealer-b', 'p-scooter-pune', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('already_bid');
  });
  it('blocks unverified dealers', async () => {
    const d = await mockApi.register(NEW_DEALER);
    expect(await codeOf(mockApi.submitBid(d.id, 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('not_verified');
  });
  it('blocks bids on closed pools and unknown pools', async () => {
    expect(await codeOf(mockApi.submitBid('dealer-c', 'p-wm-chn', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('pool_closed');
    expect(await codeOf(mockApi.submitBid('dealer-c', 'nope', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('not_found');
  });
  it('re-validates prices and stock on the server side', async () => {
    const rising = { 5: 51000, 10: 55800, 15: 53400, 20: 50000 };
    expect(await codeOf(mockApi.submitBid('dealer-c', 'p-ac-blr', { prices: rising, stockConfirmed: true }))).toBe('invalid_bid');
    expect(await codeOf(mockApi.submitBid('dealer-c', 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: false }))).toBe('invalid_bid');
    expect(await codeOf(mockApi.submitBid('dealer-c', 'p-ac-blr', { prices: { 5: 70000, 10: 55800, 15: 53400, 20: 51000 }, stockConfirmed: true }))).toBe('invalid_bid');
    expect(await mockApi.listMyBids('dealer-c')).toEqual([]);
  });
});
