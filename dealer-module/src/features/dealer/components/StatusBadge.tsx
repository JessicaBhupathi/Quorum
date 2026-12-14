import type { BidStatus, OfferStatus } from '../types';

const LABELS: Record<BidStatus, string> = {
  sealed: 'Sealed, under review',
  won: 'Won',
  lost: 'Not selected',
};

export function BidStatusBadge({ status }: { status: BidStatus }) {
  return <span className={`d-badge d-badge--${status}`}>{LABELS[status]}</span>;
}

export function VerifiedBadge({ verified }: { verified: boolean }) {
  return (
    <span className={`d-badge ${verified ? 'd-badge--won' : 'd-badge--pending'}`}>
      {verified ? 'Verified dealer' : 'Verification pending'}
    </span>
  );
}

const OFFER_LABELS: Record<OfferStatus, string> = {
  active: 'Active',
  expired: 'Expired',
  used: 'Already used',
};

export function OfferStatusBadge({ status }: { status: OfferStatus }) {
  return <span className={`d-badge d-badge--offer-${status}`}>{OFFER_LABELS[status]}</span>;
}
