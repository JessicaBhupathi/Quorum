import { TIER_SIZES, type RegisterInput, type TierSize } from '../types';
import { inr } from './format';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Normalise an Indian mobile number to 10 digits, or return null if it is not one. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('0091')) digits = digits.slice(4);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return /^[6-9][0-9]{9}$/.test(digits) ? digits : null;
}

export type RegisterValues = RegisterInput & { confirmPassword: string };
export type RegisterErrors = Partial<Record<keyof RegisterValues, string>>;

export function validateRegister(v: RegisterValues): RegisterErrors {
  const e: RegisterErrors = {};
  if (v.businessName.trim().length < 2) e.businessName = 'Enter your showroom or business name.';
  if (v.ownerName.trim().length < 2) e.ownerName = 'Enter the owner or manager name.';
  if (normalizePhone(v.phone) === null) e.phone = 'Enter a valid 10-digit Indian mobile number.';
  if (!EMAIL.test(v.email.trim())) e.email = 'Enter a valid email address.';
  if (!v.city) e.city = 'Choose the city you sell in.';
  if (!GSTIN.test(v.gstin.trim().toUpperCase()))
    e.gstin = 'Enter a valid 15-character GSTIN, for example 29ABCDE1234F1Z5.';
  if (
    v.password.length < 8 ||
    v.password.length > 128 ||
    new TextEncoder().encode(v.password).length > 72 ||
    !/[A-Za-z]/.test(v.password) ||
    !/[0-9]/.test(v.password)
  )
    e.password = 'Password must be 8-128 characters, include a letter and a number, and use no more than 72 UTF-8 bytes.';
  if (v.confirmPassword !== v.password) e.confirmPassword = 'Passwords do not match.';
  return e;
}

/** Parse a price typed by a dealer ("55,800", "₹ 55800"). Returns null if not a valid amount. */
export function parsePrice(raw: string): number | null {
  const cleaned = raw.replace(/[\u20B9,\s]/g, '');
  if (!/^[0-9]+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n >= 1 && n <= 100_000_000 ? n : null;
}

export type BidValues = Record<TierSize, string>;
export interface BidValidation {
  fieldErrors: Partial<Record<TierSize, string>>;
  /** Present only when every field is valid. */
  prices: Record<TierSize, number> | null;
}

/**
 * Bid rules: every price is a whole rupee amount; the price can only stay the same or fall as
 * the pool grows (5 >= 10 >= 15 >= 20 buyers); no price exceeds the standard price; and the
 * full-pool price must be a real discount.
 */
export function validateBid(values: BidValues, standardPrice: number): BidValidation {
  const fieldErrors: Partial<Record<TierSize, string>> = {};
  const parsed: Partial<Record<TierSize, number>> = {};

  for (const size of TIER_SIZES) {
    const raw = values[size] ?? '';
    if (raw.trim() === '') {
      fieldErrors[size] = `Enter the price for ${size} buyers.`;
      continue;
    }
    const price = parsePrice(raw);
    if (price === null) {
      fieldErrors[size] = 'Use whole rupees only, for example 55800.';
      continue;
    }
    if (price > standardPrice) {
      fieldErrors[size] = `Must not be above the standard price ${inr(standardPrice)}.`;
      continue;
    }
    parsed[size] = price;
  }

  for (let i = 1; i < TIER_SIZES.length; i++) {
    const size = TIER_SIZES[i];
    const smaller = TIER_SIZES[i - 1];
    const price = parsed[size];
    const smallerPrice = parsed[smaller];
    if (fieldErrors[size] || price === undefined || smallerPrice === undefined) continue;
    if (price > smallerPrice) {
      fieldErrors[size] = `Must be ${inr(smallerPrice)} or lower, the same as or below the ${smaller}-buyer price.`;
    }
  }

  const top = TIER_SIZES[TIER_SIZES.length - 1];
  const topPrice = parsed[top];
  if (!fieldErrors[top] && topPrice !== undefined && topPrice >= standardPrice) {
    fieldErrors[top] = `Offer a price below the standard ${inr(standardPrice)} at ${top} buyers.`;
  }

  const ok = Object.keys(fieldErrors).length === 0;
  return { fieldErrors, prices: ok ? (parsed as Record<TierSize, number>) : null };
}

// ---- purchase confirmation ---------------------------------------------------------------------
const TXN_REF = /^[A-Za-z0-9][A-Za-z0-9\-_/]{5,39}$/;
const DEAL_CODE = /^BB-[A-Z0-9]{4}-[0-9]{2}$/;

/** Pull a deal code such as BB-7K2Q-41 out of a QR payload (plain code, URL, or text containing it). */
export function extractDealCode(payload: string): string | null {
  const match = payload.toUpperCase().match(/BB-[A-Z0-9]{4}-[0-9]{2}/);
  return match ? match[0] : null;
}

export function isValidDealCode(raw: string): boolean {
  return DEAL_CODE.test(raw.trim().toUpperCase());
}

export type PurchaseValues = {
  transactionRef: string;
  invoiceNumber: string;
  amount: string;
  purchaseDate: string;
  productDetail: string;
  notes: string;
};
export type PurchaseErrors = Partial<Record<keyof PurchaseValues, string>>;

/** Local calendar date as YYYY-MM-DD (not UTC, so an Indian dealer's "today" is their today). */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Client-side check of the showroom transaction details. The server repeats every rule and also
 * checks the purchase date against the offer date. `now` is injectable for tests.
 */
export function validatePurchase(values: PurchaseValues, approvedPrice: number, now: number = Date.now()): PurchaseErrors {
  const e: PurchaseErrors = {};
  if (!TXN_REF.test(values.transactionRef.trim())) e.transactionRef = 'Use 6 to 40 letters, numbers, dashes or slashes.';
  const invoice = values.invoiceNumber.trim();
  if (invoice.length < 3 || invoice.length > 40) e.invoiceNumber = 'Enter the invoice number (3 to 40 characters).';
  const amount = parsePrice(values.amount);
  if (amount === null) e.amount = 'Enter the sale amount in whole rupees.';
  else if (amount !== approvedPrice) e.amount = `The sale amount must equal the approved price of ${inr(approvedPrice)}.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.purchaseDate)) e.purchaseDate = 'Enter the purchase date.';
  else {
    // UTC+14 is the furthest-ahead timezone: only a later date is truly in the future.
    const latest = new Date(now + 14 * 3_600_000).toISOString().slice(0, 10);
    if (values.purchaseDate > latest) e.purchaseDate = 'The purchase date cannot be in the future.';
  }
  const detail = values.productDetail.trim();
  if (detail.length < 3 || detail.length > 200) e.productDetail = 'Describe the product sold (model, variant or serial number).';
  if (values.notes.length > 300) e.notes = 'Keep notes under 300 characters.';
  return e;
}
