import type { FulfillmentType } from '@prisma/client';

export const FREE_SHIPPING_THRESHOLD_CENTS = 5000; // $50.00
export const STANDARD_SHIPPING_CENTS = 599; // $5.99

export function getPlatformFeePercent(): number {
  const parsed = Number(process.env.PLATFORM_FEE_PERCENT ?? 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50) return 10;
  return parsed;
}

export function calculateOrderFinancials(
  subtotalCents: number,
  isFirstPurchase: boolean,
  fulfillmentType: FulfillmentType = 'DELIVERY'
) {
  const isPickup = fulfillmentType === 'PICKUP';

  const freeShipping =
    subtotalCents === 0 ||
    isPickup ||
    isFirstPurchase ||
    subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS;

  const shippingCents = freeShipping ? 0 : STANDARD_SHIPPING_CENTS;
  const totalCents = subtotalCents + shippingCents;

  const feePercent = getPlatformFeePercent();
  const platformFeeCents = Math.round((subtotalCents * feePercent) / 100);
  const sellerPayoutCents = Math.max(0, subtotalCents - platformFeeCents);

  return {
    subtotalCents,
    shippingCents,
    freeShipping,
    freeShippingReason:
      subtotalCents === 0
        ? null
        : isPickup
          ? 'SELLER_PICKUP'
          : isFirstPurchase
            ? 'FIRST_ORDER'
            : subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS
              ? 'ORDER_THRESHOLD'
              : null,
    totalCents,
    platformFeePercent: feePercent,
    platformFeeCents,
    sellerPayoutCents,
  };
}