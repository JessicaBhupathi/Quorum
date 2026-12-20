
import type { CompanyModel, DealerTierSize, ModelBidPrice } from './types';

const TIERS: DealerTierSize[] = [5, 10, 15, 20];

export interface BidValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateModelBid(
  bids: ModelBidPrice[],
  availableModels: CompanyModel[],
): BidValidationResult {
  const errors: string[] = [];

  if (bids.length === 0) {
    return {
      valid: false,
      errors: ['Select at least one product model before bidding.'],
    };
  }

  const selectedIds = new Set<string>();

  for (const bid of bids) {
    const model = availableModels.find((item) => item.id === bid.modelId);

    if (!model) {
      errors.push(`Unknown product model: ${bid.modelId}.`);
      continue;
    }

    if (selectedIds.has(bid.modelId)) {
      errors.push(`${model.name} has been selected more than once.`);
      continue;
    }

    selectedIds.add(bid.modelId);

    if (!Number.isInteger(bid.quantity) || bid.quantity <= 0) {
      errors.push(`${model.name}: quantity must be a positive whole number.`);
    } else if (bid.quantity > model.availableQuantity) {
      errors.push(
        `${model.name}: requested quantity exceeds available stock (${model.availableQuantity}).`,
      );
    }

    let previousPrice = Number.POSITIVE_INFINITY;

    for (const tier of TIERS) {
      const price = bid.tierPrices[tier];

      if (!Number.isInteger(price) || price <= 0) {
        errors.push(`${model.name}: enter a valid whole-rupee price for ${tier} buyers.`);
        continue;
      }

      if (price > model.unitPrice) {
        errors.push(
          `${model.name}: ${tier}-buyer price cannot exceed the standard price.`,
        );
      }

      if (price > previousPrice) {
        errors.push(
          `${model.name}: price must stay the same or decrease as buyer count increases.`,
        );
      }

      if (tier === 20 && price >= model.unitPrice) {
        errors.push(
          `${model.name}: the 20-buyer price must be below the standard price.`,
        );
      }

      previousPrice = price;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
