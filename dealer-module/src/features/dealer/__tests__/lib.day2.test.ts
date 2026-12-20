import { describe, expect, it } from 'vitest';
import { extractDealCode, isValidDealCode, localToday, validatePurchase, type PurchaseValues } from '../lib/validation';

describe('extractDealCode', () => {
  it.each([
    ['BB-7K2Q-41', 'BB-7K2Q-41'],
    ['bb-7k2q-41', 'BB-7K2Q-41'],
    ['bulkbuy://deal/BB-7K2Q-41', 'BB-7K2Q-41'],
    ['https://bulkbuy.example/d?c=BB-7K2Q-41&x=1', 'BB-7K2Q-41'],
    ['Your code: BB-9M4R-52, show once', 'BB-9M4R-52'],
  ])('finds the code in %s', (payload, code) => expect(extractDealCode(payload)).toBe(code));
  it.each(['', 'hello', 'BB-123', 'https://example.com', 'BB-7K2Q-4'])('finds nothing in %s', (payload) =>
    expect(extractDealCode(payload)).toBeNull());
});

describe('isValidDealCode', () => {
  it('checks the format only after trimming and upper-casing', () => {
    expect(isValidDealCode(' bb-7k2q-41 ')).toBe(true);
    expect(isValidDealCode('BB-7K2Q-4')).toBe(false);
    expect(isValidDealCode('XX-7K2Q-41')).toBe(false);
    expect(isValidDealCode('BB-7K2Q-4A')).toBe(false);
  });
});

describe('localToday', () => {
  it('uses the local calendar date, zero padded', () => expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));
});

const GOOD: PurchaseValues = {
  transactionRef: 'TXN-2026-0001', invoiceNumber: 'INV-7788', amount: '26,800', purchaseDate: '2026-12-10',
  productDetail: 'Front-load washing machine 7 kg', notes: '',
};
const NOW = Date.UTC(2026, 11, 12, 10, 0, 0);

describe('validatePurchase', () => {
  it('accepts complete, correct details', () => expect(validatePurchase(GOOD, 26800, NOW)).toEqual({}));
  it('requires the amount to equal the approved price', () => {
    expect(validatePurchase({ ...GOOD, amount: '25000' }, 26800, NOW).amount).toMatch(/must equal the approved price/);
    expect(validatePurchase({ ...GOOD, amount: '' }, 26800, NOW).amount).toBeDefined();
    expect(validatePurchase({ ...GOOD, amount: '26800.50' }, 26800, NOW).amount).toBeDefined();
  });
  it.each([['ab'], ['bad ref!'], ['']])('rejects transaction reference %j', (ref) =>
    expect(validatePurchase({ ...GOOD, transactionRef: ref }, 26800, NOW).transactionRef).toBeDefined());
  it('rejects bad invoice, product and notes', () => {
    const e = validatePurchase({ ...GOOD, invoiceNumber: 'x', productDetail: 'y', notes: 'n'.repeat(301) }, 26800, NOW);
    expect(Object.keys(e).sort()).toEqual(['invoiceNumber', 'notes', 'productDetail']);
  });
  it('rejects a missing or future date but allows an early local date in IST', () => {
    expect(validatePurchase({ ...GOOD, purchaseDate: '' }, 26800, NOW).purchaseDate).toBeDefined();
    expect(validatePurchase({ ...GOOD, purchaseDate: '2999-01-01' }, 26800, NOW).purchaseDate).toMatch(/future/);
    // 10:00 UTC on the 12th is already the 12th everywhere; 23:00 UTC on the 12th is the 13th in India
    const lateUtc = Date.UTC(2026, 11, 12, 23, 0, 0);
    expect(validatePurchase({ ...GOOD, purchaseDate: '2026-12-13' }, 26800, lateUtc).purchaseDate).toBeUndefined();
    expect(validatePurchase({ ...GOOD, purchaseDate: '2026-12-13' }, 26800, NOW).purchaseDate).toBeUndefined(); // UTC+14 slack
    expect(validatePurchase({ ...GOOD, purchaseDate: '2026-12-14' }, 26800, NOW).purchaseDate).toMatch(/future/);
  });
});
