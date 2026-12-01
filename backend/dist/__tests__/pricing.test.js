"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const pricing_1 = require("../lib/pricing");
(0, vitest_1.describe)('Order pricing, shipping, and commission rules', () => {
    const originalFee = process.env.PLATFORM_FEE_PERCENT;
    (0, vitest_1.beforeEach)(() => {
        process.env.PLATFORM_FEE_PERCENT = '10';
    });
    (0, vitest_1.afterAll)(() => {
        process.env.PLATFORM_FEE_PERCENT = originalFee;
    });
    (0, vitest_1.it)('grants free shipping on the first purchase regardless of subtotal', () => {
        const result = (0, pricing_1.calculateOrderFinancials)(2500, true);
        (0, vitest_1.expect)(result.shippingCents).toBe(0);
        (0, vitest_1.expect)(result.freeShipping).toBe(true);
        (0, vitest_1.expect)(result.freeShippingReason).toBe('FIRST_ORDER');
        (0, vitest_1.expect)(result.totalCents).toBe(2500);
        (0, vitest_1.expect)(result.platformFeeCents).toBe(250);
        (0, vitest_1.expect)(result.sellerPayoutCents).toBe(2250);
    });
    (0, vitest_1.it)('charges standard shipping on subsequent orders below $50.00', () => {
        const result = (0, pricing_1.calculateOrderFinancials)(2500, false);
        (0, vitest_1.expect)(result.shippingCents).toBe(pricing_1.STANDARD_SHIPPING_CENTS);
        (0, vitest_1.expect)(result.freeShipping).toBe(false);
        (0, vitest_1.expect)(result.freeShippingReason).toBeNull();
        (0, vitest_1.expect)(result.totalCents).toBe(2500 + pricing_1.STANDARD_SHIPPING_CENTS);
        (0, vitest_1.expect)(result.platformFeeCents).toBe(250);
        (0, vitest_1.expect)(result.sellerPayoutCents).toBe(2250);
    });
    (0, vitest_1.it)('grants free shipping on subsequent orders of $50.00 or more', () => {
        const result = (0, pricing_1.calculateOrderFinancials)(5000, false);
        (0, vitest_1.expect)(result.shippingCents).toBe(0);
        (0, vitest_1.expect)(result.freeShipping).toBe(true);
        (0, vitest_1.expect)(result.freeShippingReason).toBe('ORDER_THRESHOLD');
        (0, vitest_1.expect)(result.totalCents).toBe(5000);
        (0, vitest_1.expect)(result.platformFeeCents).toBe(500);
        (0, vitest_1.expect)(result.sellerPayoutCents).toBe(4500);
    });
    (0, vitest_1.it)('returns zeroed values for an empty cart', () => {
        const result = (0, pricing_1.calculateOrderFinancials)(0, false);
        (0, vitest_1.expect)(result.shippingCents).toBe(0);
        (0, vitest_1.expect)(result.totalCents).toBe(0);
        (0, vitest_1.expect)(result.platformFeeCents).toBe(0);
        (0, vitest_1.expect)(result.sellerPayoutCents).toBe(0);
    });
});
