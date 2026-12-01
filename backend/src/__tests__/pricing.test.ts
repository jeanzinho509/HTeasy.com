import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  calculateOrderFinancials,
  STANDARD_SHIPPING_CENTS,
} from '../lib/pricing';

describe('Order pricing, shipping, and commission rules', () => {
  const originalFee = process.env.PLATFORM_FEE_PERCENT;

  beforeEach(() => {
    process.env.PLATFORM_FEE_PERCENT = '10';
  });

  afterAll(() => {
    process.env.PLATFORM_FEE_PERCENT = originalFee;
  });

  it('grants free shipping on the first purchase regardless of subtotal', () => {
    const result = calculateOrderFinancials(2500, true);

    expect(result.shippingCents).toBe(0);
    expect(result.freeShipping).toBe(true);
    expect(result.freeShippingReason).toBe('FIRST_ORDER');
    expect(result.totalCents).toBe(2500);
    expect(result.platformFeeCents).toBe(250);
    expect(result.sellerPayoutCents).toBe(2250);
  });

  it('charges standard shipping on subsequent orders below $50.00', () => {
    const result = calculateOrderFinancials(2500, false);

    expect(result.shippingCents).toBe(STANDARD_SHIPPING_CENTS);
    expect(result.freeShipping).toBe(false);
    expect(result.freeShippingReason).toBeNull();
    expect(result.totalCents).toBe(2500 + STANDARD_SHIPPING_CENTS);
    expect(result.platformFeeCents).toBe(250);
    expect(result.sellerPayoutCents).toBe(2250);
  });

  it('grants free shipping on subsequent orders of $50.00 or more', () => {
    const result = calculateOrderFinancials(5000, false);

    expect(result.shippingCents).toBe(0);
    expect(result.freeShipping).toBe(true);
    expect(result.freeShippingReason).toBe('ORDER_THRESHOLD');
    expect(result.totalCents).toBe(5000);
    expect(result.platformFeeCents).toBe(500);
    expect(result.sellerPayoutCents).toBe(4500);
  });

  it('returns zeroed values for an empty cart', () => {
    const result = calculateOrderFinancials(0, false);

    expect(result.shippingCents).toBe(0);
    expect(result.totalCents).toBe(0);
    expect(result.platformFeeCents).toBe(0);
    expect(result.sellerPayoutCents).toBe(0);
  });
});