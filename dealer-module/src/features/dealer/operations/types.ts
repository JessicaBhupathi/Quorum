
export const DEALER_TIER_SIZES = [5, 10, 15, 20] as const;

export type DealerTierSize = (typeof DEALER_TIER_SIZES)[number];

export type OperationsStatus =
  | 'open'
  | 'bidding'
  | 'sealed'
  | 'awarded'
  | 'in-progress'
  | 'completed'
  | 'cancelled';

export type AwardStatus =
  | 'pending'
  | 'won'
  | 'rejected'
  | 'expired';

export type OrderStatus =
  | 'awaiting-acknowledgement'
  | 'confirmed'
  | 'in-progress'
  | 'completed'
  | 'cancelled';

export type SettlementStatus =
  | 'pending'
  | 'advance-paid'
  | 'partially-paid'
  | 'settled';

export interface CompanyModel {
  id: string;
  name: string;
  modelNumber: string;
  category: string;

  // Reference price and dealer stock fields are used by the bid workflow.
  unitPrice: number;
  availableQuantity: number;

  // Buyer demand quantities shown on the Company Pools page.
  mainPoolQuantity?: number;
  waitingListQuantity?: number;
}

export interface CompanyPool {
  id: string;
  companyName: string;
  city: string;
  groupLabel?: string;
  status: OperationsStatus;
  currentBuyers: number;
  capacity: DealerTierSize;
  closesAt: string;

  // Confirmed main-pool buyers and potential waiting-list buyers.
  mainPoolBuyerCount?: number;
  waitingListBuyerCount?: number;

  models: CompanyModel[];
}

export interface ModelBidPrice {
  modelId: string;
  tierPrices: Record<DealerTierSize, number>;
  quantity: number;
}

export interface CompanyBid {
  id: string;
  poolId: string;
  dealerId: string;
  modelPrices: ModelBidPrice[];
  totalOrderValue: number;
  status: AwardStatus | 'sealed';
  submittedAt: string;
}

export interface AwardedModel {
  modelId: string;
  modelName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface DealerOrder {
  id: string;
  poolId: string;
  companyName: string;
  status: OrderStatus;
  models: AwardedModel[];
  totalOrderValue: number;
  advancePercentage: number;
  advanceAmount: number;
  balanceDue: number;
  createdAt: string;
  expectedDelivery?: string;
}

export interface Settlement {
  id: string;
  orderId: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: SettlementStatus;
  milestones: SettlementMilestone[];
}

export interface SettlementMilestone {
  id: string;
  title: string;
  amount: number;
  status: 'pending' | 'paid';
  dueDate?: string;
  paidAt?: string;
}

export interface DealerOperationsData {
  pools: CompanyPool[];
  bids: CompanyBid[];
  orders: DealerOrder[];
  settlements: Settlement[];
}
