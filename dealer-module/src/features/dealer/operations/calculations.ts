
import type {
  CompanyModel,
  DealerOrder,
  DealerTierSize,
  ModelBidPrice,
} from './types';

export function calculateModelBidValue(
  bid: ModelBidPrice,
  tier: DealerTierSize,
): number {
  return bid.quantity * bid.tierPrices[tier];
}

export function calculateBidTotal(
  bids: ModelBidPrice[],
  tier: DealerTierSize,
): number {
  return bids.reduce(
    (total, bid) => total + calculateModelBidValue(bid, tier),
    0,
  );
}

export function calculateOrderTotal(
  models: Array<{
    quantity: number;
    unitPrice: number;
  }>,
): number {
  return models.reduce(
    (total, model) => total + model.quantity * model.unitPrice,
    0,
  );
}

export function calculateAdvance(
  totalOrderValue: number,
  percentage: number,
): number {
  if (totalOrderValue < 0 || percentage < 0 || percentage > 100) {
    return 0;
  }

  return Math.round((totalOrderValue * percentage) / 100);
}

export function calculateBalance(
  totalOrderValue: number,
  advanceAmount: number,
): number {
  return Math.max(0, totalOrderValue - advanceAmount);
}

export function getModelById(
  models: CompanyModel[],
  modelId: string,
): CompanyModel | undefined {
  return models.find((model) => model.id === modelId);
}

export function getOrderProgress(order: DealerOrder): number {
  switch (order.status) {
    case 'completed':
      return 100;
    case 'cancelled':
      return 0;
    case 'in-progress':
      return 60;
    case 'confirmed':
      return 30;
    default:
      return 10;
  }
}

export function formatOperationsCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

