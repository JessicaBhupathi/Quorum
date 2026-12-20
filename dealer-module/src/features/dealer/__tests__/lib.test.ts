import { describe, expect, it } from 'vitest';
import { discountPct, inr, timeLeft } from '../lib/format';
import { normalizePhone, parsePrice, validateBid, validateRegister, type RegisterValues } from '../lib/validation';

describe('format', () => {
  it('formats rupees with Indian digit grouping', () => {
    expect(inr(55800)).toBe('\u20B955,800');
    expect(inr(950000)).toBe('\u20B99,50,000');
  });
  it('computes the discount against the standard price', () => {
    expect(discountPct(60000, 51000)).toBe(15);
    expect(discountPct(60000, 60000)).toBe(0);
    expect(discountPct(60000, 70000)).toBe(0);
    expect(discountPct(0, 10)).toBe(0);
  });
  it('describes time left and flags urgency under 48 hours', () => {
    const now = Date.UTC(2026, 11, 12, 10, 0, 0);
    const at = (ms: number) => new Date(now + ms).toISOString();
    expect(timeLeft(at(-1000), now)).toEqual({ expired: true, label: 'Closed', urgent: false });
    expect(timeLeft(at(4 * 86_400_000 + 3 * 3_600_000), now)).toMatchObject({ label: '4 days 3 hr left', urgent: false });
    expect(timeLeft(at(86_400_000), now)).toMatchObject({ label: '1 day 0 hr left', urgent: true });
    expect(timeLeft(at(5 * 3_600_000 + 12 * 60_000), now).label).toBe('5 hr 12 min left');
    expect(timeLeft(at(20_000), now).label).toBe('1 min left');
    expect(timeLeft('not a date', now).expired).toBe(true);
  });
});

describe('normalizePhone', () => {
  it.each([
    ['98480 12345', '9848012345'],
    ['+91 98480-12345', '9848012345'],
    ['919848012345', '9848012345'],
    ['09848012345', '9848012345'],
    ['0091 9848012345', '9848012345'],
  ])('accepts %s', (raw, expected) => expect(normalizePhone(raw)).toBe(expected));
  it.each(['', '12345', '5848012345', '98480123456', 'abcdefghij'])('rejects %s', (raw) =>
    expect(normalizePhone(raw)).toBeNull());
});

const GOOD: RegisterValues = {
  businessName: 'Sri Sai Motors', ownerName: 'Ravi Kumar', phone: '9848012345', email: 'ravi@sai.in',
  city: 'Hyderabad', gstin: '36ABCDE1234F1Z5', password: 'Strong123', confirmPassword: 'Strong123',
};

describe('validateRegister', () => {
  it('accepts a complete valid form', () => expect(validateRegister(GOOD)).toEqual({}));
  it('flags every bad field', () => {
    const errors = validateRegister({
      businessName: '', ownerName: '', phone: '123', email: 'nope', city: '', gstin: 'XYZ', password: 'short', confirmPassword: 'x',
    });
    expect(Object.keys(errors).sort()).toEqual(
      ['businessName', 'city', 'confirmPassword', 'email', 'gstin', 'ownerName', 'password', 'phone'],
    );
  });
  it('requires a letter and a number in the password', () => {
    expect(validateRegister({ ...GOOD, password: 'onlyletters', confirmPassword: 'onlyletters' }).password).toBeDefined();
    expect(validateRegister({ ...GOOD, password: '12345678', confirmPassword: '12345678' }).password).toBeDefined();
  });
  it('accepts a lowercase GSTIN', () => expect(validateRegister({ ...GOOD, gstin: '36abcde1234f1z5' }).gstin).toBeUndefined());
  it('rejects mismatching passwords', () =>
    expect(validateRegister({ ...GOOD, confirmPassword: 'Different1' }).confirmPassword).toBe('Passwords do not match.'));
});

describe('parsePrice', () => {
  it.each([['55800', 55800], ['55,800', 55800], ['\u20B9 55 800', 55800]])('parses %s', (raw, n) =>
    expect(parsePrice(raw)).toBe(n));
  it.each(['', '0', '-5', '12.5', 'abc', '1e5', '999999999'])('rejects %s', (raw) => expect(parsePrice(raw)).toBeNull());
});

describe('validateBid', () => {
  const STD = 60000;
  const v = (a: string, b: string, c: string, d: string) => ({ 5: a, 10: b, 15: c, 20: d });
  it('accepts a falling ladder and returns numbers', () => {
    const r = validateBid(v('58000', '55,800', '53400', '51000'), STD);
    expect(r.fieldErrors).toEqual({});
    expect(r.prices).toEqual({ 5: 58000, 10: 55800, 15: 53400, 20: 51000 });
  });
  it('accepts equal prices between tiers', () => expect(validateBid(v('55000', '55000', '55000', '50000'), STD).prices).not.toBeNull());
  it('requires every field', () => {
    const r = validateBid(v('', '', '', ''), STD);
    expect(Object.keys(r.fieldErrors)).toHaveLength(4);
    expect(r.prices).toBeNull();
  });
  it('rejects non-whole-rupee input', () => expect(validateBid(v('58000.50', '55800', '53400', '51000'), STD).fieldErrors[5]).toMatch(/whole rupees/));
  it('rejects a price above the standard price', () => expect(validateBid(v('65000', '55800', '53400', '51000'), STD).fieldErrors[5]).toMatch(/standard price/));
  it('rejects a price that rises with more buyers', () => {
    const r = validateBid(v('58000', '55800', '56000', '51000'), STD);
    expect(r.fieldErrors[15]).toMatch(/or lower/);
    expect(r.prices).toBeNull();
  });
  it('requires the full-pool price to be a real discount', () =>
    expect(validateBid(v('60000', '60000', '60000', '60000'), STD).fieldErrors[20]).toMatch(/below the standard/));
});
