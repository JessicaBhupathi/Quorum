/**
 * One behaviour contract, run against BOTH DealerApi implementations (browser mock and the real
 * REST backend). If a rule passes here for one and fails for the other, they are not interchangeable.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { localToday } from '../lib/validation';
import { ApiError, type ApiErrorCode, type DealerApi, type RegisterInput } from '../types';

export interface ContractSetup {
  api: DealerApi;
  /** Admin-console actions the dealer API deliberately does not expose. */
  admin: { setRegistrationEnabled(enabled: boolean): Promise<void>; verifyDealer(dealerId: string): Promise<void> };
  /** Restore the seeded demo data and sign everybody out. */
  reset(): Promise<void>;
}

const PASSWORD = 'DemoPass123!';
const PRICES = { 5: 58000, 10: 55800, 15: 53400, 20: 51000 } as const;
const NEW_DEALER: RegisterInput = {
  businessName: 'Fresh Motors', ownerName: 'Neha Rao', phone: '+91 98450 99999', email: 'Neha@Fresh.in',
  city: 'Pune', gstin: '27AAAAA0000A1Z5', password: 'Strong123',
};
const OFFER_KEYS = ['approvedPrice', 'balanceDue', 'buyerName', 'deposit', 'offerId', 'poolId', 'poolRef', 'product',
  'purchase', 'reference', 'status', 'validUntil'];

async function codeOf(p: Promise<unknown>): Promise<ApiErrorCode | 'none'> {
  try {
    await p;
  } catch (e) {
    return e instanceof ApiError ? e.code : ('server_error' as ApiErrorCode);
  }
  return 'none';
}

export function runDealerApiContract(label: string, setup: () => ContractSetup): void {
  describe(`DealerApi contract: ${label}`, () => {
    let c: ContractSetup;
    let api: DealerApi;
    beforeEach(async () => {
      c = setup();
      api = c.api;
      await c.reset();
    });
    const as = async (email: string) => api.login(email, PASSWORD);
    const purchase = (over: Record<string, unknown> = {}) => ({
      transactionRef: 'TXN-2026-0001', invoiceNumber: 'INV-7788', amount: 26800, purchaseDate: localToday(),
      productDetail: 'Front-load washing machine 7 kg, serial WM123', ...over,
    });

    describe('authentication and sessions', () => {
      it('has no session until someone signs in, and protected calls are refused', async () => {
        expect(await api.getSession()).toBeNull();
        expect(await codeOf(api.listPools())).toBe('unauthorized');
        expect(await codeOf(api.listMyBids('dealer-b'))).toBe('unauthorized');
        expect(await codeOf(api.verifyCode('BB-7K2Q-41'))).toBe('unauthorized');
        expect(await codeOf(api.getOffer('o-act-1'))).toBe('unauthorized');
        expect(await codeOf(api.confirmPurchase('o-act-1', purchase()))).toBe('unauthorized');
        expect(await codeOf(api.submitBid('dealer-b', 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('unauthorized');
      });
      it('rejects wrong credentials with the same error for unknown emails', async () => {
        const wrong = await api.login('dealer-b@demo.in', 'WrongPass123!').catch((e: ApiError) => e);
        const unknown = await api.login('ghost@demo.in', 'WrongPass123!').catch((e: ApiError) => e);
        expect(wrong).toMatchObject({ code: 'invalid_credentials' });
        expect(unknown).toMatchObject({ code: 'invalid_credentials', message: (wrong as ApiError).message });
        expect(await api.getSession()).toBeNull();
      });
      it('signs in, restores the session, and signs out', async () => {
        const dealer = await as('Dealer-B@demo.in');
        expect(dealer).toMatchObject({ id: 'dealer-b', verified: true });
        expect('passwordHash' in dealer || 'password' in dealer).toBe(false);
        expect((await api.getSession())?.id).toBe('dealer-b');
        await api.logout();
        expect(await api.getSession()).toBeNull();
        expect(await codeOf(api.listPools())).toBe('unauthorized');
      });
    });

    describe('registration', () => {
      it('is open by default and creates an unverified dealer who is signed in', async () => {
        expect(await api.getRegistrationSettings()).toEqual({ registrationEnabled: true });
        const dealer = await api.register(NEW_DEALER);
        expect(dealer).toMatchObject({ verified: false, email: 'neha@fresh.in', phone: '9845099999', city: 'Pune' });
        expect((await api.getSession())?.id).toBe(dealer.id);
        await api.logout();
        expect((await api.login('neha@fresh.in', 'Strong123')).id).toBe(dealer.id);
      });
      it('refuses a duplicate email in any letter case', async () => {
        await api.register(NEW_DEALER);
        await api.logout();
        expect(await codeOf(api.register({ ...NEW_DEALER, email: 'NEHA@fresh.in' }))).toBe('email_taken');
        expect(await codeOf(api.register({ ...NEW_DEALER, email: 'dealer-a@demo.in' }))).toBe('email_taken');
      });
      it('is blocked while the admin switch is off and works again when switched on', async () => {
        await c.admin.setRegistrationEnabled(false);
        expect(await api.getRegistrationSettings()).toEqual({ registrationEnabled: false });
        expect(await codeOf(api.register(NEW_DEALER))).toBe('registration_disabled');
        expect(await api.getSession()).toBeNull();
        await c.admin.setRegistrationEnabled(true);
        expect((await api.register(NEW_DEALER)).verified).toBe(false);
      });
      it('rejects invalid details', async () => {
        expect(await codeOf(api.register({ ...NEW_DEALER, phone: '123' }))).toBe('invalid_input');
        expect(await codeOf(api.register({ ...NEW_DEALER, gstin: 'BAD' }))).toBe('invalid_input');
      });
      it('keeps new dealers from bidding or verifying codes until an admin approves them', async () => {
        const dealer = await api.register(NEW_DEALER);
        expect((await api.listPools()).length).toBe(6); // browsing is allowed
        expect(await codeOf(api.submitBid(dealer.id, 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('not_verified');
        expect(await codeOf(api.verifyCode('BB-7K2Q-41'))).toBe('not_verified');
        await c.admin.verifyDealer(dealer.id);
        expect((await api.submitBid(dealer.id, 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true })).status).toBe('sealed');
      });
    });

    describe('pools', () => {
      it('lists only eligible, open pools with product, city and participant counts and no buyer data', async () => {
        await as('dealer-b@demo.in');
        const pools = await api.listPools();
        expect(pools.map((p) => p.id).sort()).toEqual(['p-ac-blr', 'p-bike-blr', 'p-car-hyd', 'p-fridge-hyd', 'p-scooter-pune', 'p-sofa-chn']);
        const ac = pools.find((p) => p.id === 'p-ac-blr')!;
        expect(ac).toMatchObject({ category: 'Appliance', city: 'Bengaluru', memberCount: 14, maxBuyers: 20, status: 'open' });
        expect(Object.keys(ac).sort()).toEqual(['brand', 'category', 'city', 'closesAt', 'deposit', 'id', 'maxBuyers', 'memberCount',
          'minBuyers', 'standardPrice', 'status', 'title']);
      });
      it('filters by category and city and looks up a single pool', async () => {
        await as('dealer-b@demo.in');
        expect((await api.listPools({ city: 'Hyderabad' })).map((p) => p.id).sort()).toEqual(['p-car-hyd', 'p-fridge-hyd']);
        expect((await api.listPools({ category: 'Car' })).map((p) => p.id)).toEqual(['p-car-hyd']);
        expect(await api.listPools({ category: 'Furniture', city: 'Pune' })).toEqual([]);
        expect((await api.getPool('p-wm-chn')).status).toBe('closed');
        expect(await codeOf(api.getPool('nope'))).toBe('not_found');
      });
    });

    describe('sealed bids', () => {
      it('saves a bid with its tiers and keeps it after logout and login', async () => {
        const dealer = await as('dealer-b@demo.in');
        const bid = await api.submitBid(dealer.id, 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true });
        expect(bid).toMatchObject({ poolId: 'p-ac-blr', dealerId: 'dealer-b', status: 'sealed' });
        expect(bid.tiers.map((t) => [t.minBuyers, t.price])).toEqual([[5, 58000], [10, 55800], [15, 53400], [20, 51000]]);
        expect(Number.isNaN(Date.parse(bid.submittedAt))).toBe(false);
        await api.logout();
        await as('dealer-b@demo.in');
        const history = await api.listMyBids('dealer-b');
        expect(history.map((b) => b.id)).toContain(bid.id);
        expect(history.find((b) => b.id === bid.id)!.pool.title).toBe('Split AC, 1.5 ton');
      });
      it('allows exactly one bid per dealer per pool', async () => {
        await as('dealer-b@demo.in');
        await api.submitBid('dealer-b', 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true });
        const again = { prices: { 5: 57000, 10: 55000, 15: 53000, 20: 50000 }, stockConfirmed: true } as const;
        expect(await codeOf(api.submitBid('dealer-b', 'p-ac-blr', again))).toBe('already_bid');
        expect(await codeOf(api.submitBid('dealer-b', 'p-scooter-pune', again))).toBe('already_bid');
        const saved = (await api.listMyBids('dealer-b')).find((b) => b.poolId === 'p-ac-blr')!;
        expect(saved.tiers[3].price).toBe(51000); // the first bid is unchanged
      });
      it.each([
        ['prices that rise with more buyers', { 5: 51000, 10: 55800, 15: 53400, 20: 50000 }],
        ['a price above the standard price', { 5: 65000, 10: 55800, 15: 53400, 20: 51000 }],
        ['no discount at 20 buyers', { 5: 60000, 10: 60000, 15: 60000, 20: 60000 }],
        ['a zero price', { 5: 58000, 10: 55800, 15: 53400, 20: 0 }],
      ])('rejects %s on the server side', async (_name, prices) => {
        await as('dealer-b@demo.in');
        expect(await codeOf(api.submitBid('dealer-b', 'p-ac-blr', { prices: prices as never, stockConfirmed: true }))).toBe('invalid_bid');
        expect((await api.listMyBids('dealer-b')).length).toBe(3);
      });
      it('requires stock confirmation and an open pool', async () => {
        await as('dealer-a@demo.in');
        expect(await codeOf(api.submitBid('dealer-a', 'p-fridge-hyd', { prices: { ...PRICES }, stockConfirmed: false }))).toBe('invalid_bid');
        expect(await codeOf(api.submitBid('dealer-a', 'p-wm-chn', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('pool_closed');
        expect(await codeOf(api.submitBid('dealer-a', 'nope', { prices: { ...PRICES }, stockConfirmed: true }))).toBe('not_found');
      });
      it('shows each dealer only their own bid history', async () => {
        await as('dealer-a@demo.in');
        expect((await api.listMyBids('dealer-a')).map((b) => b.poolId)).toEqual(['p-ac-blr']);
        await api.logout();
        await as('dealer-b@demo.in');
        expect((await api.listMyBids('dealer-b')).map((b) => b.status)).toEqual(['sealed', 'won', 'lost']);
        await api.submitBid('dealer-b', 'p-ac-blr', { prices: { ...PRICES }, stockConfirmed: true });
        await api.logout();
        await as('dealer-a@demo.in');
        expect((await api.listMyBids('dealer-a')).length).toBe(1);
        await api.logout();
        await as('dealer-c@demo.in');
        expect(await api.listMyBids('dealer-c')).toEqual([]);
      });
    });

    describe('QR / code verification and offers', () => {
      beforeEach(async () => {
        await as('dealer-b@demo.in');
      });
      it('returns the approved offer for a valid code without private buyer data', async () => {
        const offer = await api.verifyCode('BB-7K2Q-41');
        expect(Object.keys(offer).sort()).toEqual(OFFER_KEYS);
        expect(offer).toMatchObject({ status: 'active', approvedPrice: 26800, deposit: 500, balanceDue: 26300,
          product: 'Washing machines', poolId: 'p-wm-chn', buyerName: 'Priya S.', purchase: null });
        expect(JSON.stringify(offer)).not.toMatch(/Priya Sharma|98765|password|hash/i);
        expect(new Date(offer.validUntil).getTime()).toBeGreaterThan(Date.now());
      });
      it('accepts codes typed in any case with spaces', async () => {
        expect((await api.verifyCode('  bb-7k2q-41 ')).offerId).toBe('o-act-1');
      });
      it('reports expired and already-used offers', async () => {
        expect((await api.verifyCode('BB-EXPD-10')).status).toBe('expired');
        const used = await api.verifyCode('BB-USED-77');
        expect(used.status).toBe('used');
        expect(used.purchase?.reference).toBe('PC-SEED-0001');
      });
      it('rejects unknown, malformed and other dealers\' codes with one identical error', async () => {
        const errors = await Promise.all(
          ['BB-NONE-00', 'garbage', '', 'BB-OTHR-31'].map((code) => api.verifyCode(code).catch((e: ApiError) => e)),
        );
        for (const e of errors) expect(e).toMatchObject({ code: 'invalid_code' });
        expect(new Set(errors.map((e) => (e as ApiError).message)).size).toBe(1);
      });
      it('throttles repeated wrong guesses, even for a correct code', async () => {
        for (let i = 0; i < 10; i++) expect(await codeOf(api.verifyCode(`BB-WRN${i}-00`))).toBe('invalid_code');
        expect(await codeOf(api.verifyCode('BB-7K2Q-41'))).toBe('too_many_attempts');
      });
      it('lets a dealer read only their own offers', async () => {
        expect((await api.getOffer('o-act-1')).status).toBe('active');
        expect(await codeOf(api.getOffer('o-other'))).toBe('not_found');
        expect(await codeOf(api.getOffer('nope'))).toBe('not_found');
        await api.logout();
        await as('dealer-a@demo.in');
        expect(await codeOf(api.getOffer('o-act-1'))).toBe('not_found');
        expect((await api.verifyCode('BB-OTHR-31')).offerId).toBe('o-other');
      });
    });

    describe('purchase confirmation', () => {
      beforeEach(async () => {
        await as('dealer-b@demo.in');
      });
      it('records the purchase, issues a unique reference and closes the offer', async () => {
        const result = await api.confirmPurchase('o-act-1', purchase());
        expect(result.reference).toMatch(/^PC-\d{8}-[A-Z0-9]{6}$/);
        expect(result).toMatchObject({ transactionRef: 'TXN-2026-0001', invoiceNumber: 'INV-7788', amount: 26800 });
        const offer = await api.getOffer('o-act-1');
        expect(offer.status).toBe('used');
        expect(offer.purchase?.reference).toBe(result.reference);
        expect((await api.verifyCode('BB-7K2Q-41')).status).toBe('used');
        const second = await api.confirmPurchase('o-act-2', purchase({ transactionRef: 'TXN-2026-0002' }));
        expect(second.reference).not.toBe(result.reference);
      });
      it('refuses a second confirmation of the same offer', async () => {
        await api.confirmPurchase('o-act-1', purchase());
        expect(await codeOf(api.confirmPurchase('o-act-1', purchase({ transactionRef: 'TXN-2026-0009' })))).toBe('already_confirmed');
        expect(await codeOf(api.confirmPurchase('o-used', purchase()))).toBe('already_confirmed');
      });
      it('refuses expired offers', async () => {
        expect(await codeOf(api.confirmPurchase('o-exp', purchase()))).toBe('offer_expired');
      });
      it('requires the sale amount to equal the approved price', async () => {
        expect(await codeOf(api.confirmPurchase('o-act-1', purchase({ amount: 25000 })))).toBe('amount_mismatch');
        expect((await api.getOffer('o-act-1')).status).toBe('active');
      });
      it.each([
        ['a short transaction reference', { transactionRef: 'ab' }, 'transactionRef'],
        ['a missing invoice number', { invoiceNumber: '' }, 'invoiceNumber'],
        ['a vague product description', { productDetail: 'x' }, 'productDetail'],
        ['a malformed date', { purchaseDate: '12/12/2026' }, 'purchaseDate'],
        ['a future date', { purchaseDate: '2999-01-01' }, 'purchaseDate'],
        ['a date before the offer existed', { purchaseDate: '2000-01-01' }, 'purchaseDate'],
      ])('rejects %s', async (_name, over, field) => {
        const err = (await api.confirmPurchase('o-act-1', purchase(over)).catch((e: ApiError) => e)) as ApiError;
        expect(err.code).toBe('invalid_input');
        expect(Object.keys(err.fields ?? {})).toContain(field);
        expect((await api.getOffer('o-act-1')).purchase).toBeNull();
      });
      it('does not let one transaction reference pay for two sales', async () => {
        await api.confirmPurchase('o-act-1', purchase({ transactionRef: 'TXN-SAME-0001' }));
        expect(await codeOf(api.confirmPurchase('o-act-2', purchase({ transactionRef: 'TXN-SAME-0001' })))).toBe('duplicate_transaction');
        expect((await api.getOffer('o-act-2')).status).toBe('active');
      });
      it('keeps other dealers away from this offer', async () => {
        await api.logout();
        await as('dealer-a@demo.in');
        expect(await codeOf(api.confirmPurchase('o-act-1', purchase()))).toBe('not_found');
        await api.logout();
        await as('dealer-b@demo.in');
        expect((await api.getOffer('o-act-1')).status).toBe('active');
      });
    });
  });
}
