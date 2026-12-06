"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAYMENT_METHODS_CATALOG = exports.ALL_PAYMENT_PROVIDERS = void 0;
exports.getHtgExchangeRate = getHtgExchangeRate;
exports.resolvePaymentCharge = resolvePaymentCharge;
exports.generatePickupCode = generatePickupCode;
exports.generateExternalPaymentId = generateExternalPaymentId;
const node_crypto_1 = __importDefault(require("node:crypto"));
exports.ALL_PAYMENT_PROVIDERS = [
    'MONCASH',
    'NATCASH',
    'HAITI_CARD',
    'STRIPE',
    'PAYPAL',
    'CASHAPP',
];
exports.PAYMENT_METHODS_CATALOG = [
    {
        provider: 'MONCASH',
        region: 'HAITI_LOCAL',
        supportedCurrencies: ['HTG'],
        defaultCurrency: 'HTG',
        requiresPhone: true,
        requiresCardDetails: false,
    },
    {
        provider: 'NATCASH',
        region: 'HAITI_LOCAL',
        supportedCurrencies: ['HTG'],
        defaultCurrency: 'HTG',
        requiresPhone: true,
        requiresCardDetails: false,
    },
    {
        provider: 'HAITI_CARD',
        region: 'HAITI_LOCAL',
        supportedCurrencies: ['HTG', 'USD'],
        defaultCurrency: 'HTG',
        requiresPhone: false,
        requiresCardDetails: true,
    },
    {
        provider: 'STRIPE',
        region: 'INTERNATIONAL',
        supportedCurrencies: ['USD'],
        defaultCurrency: 'USD',
        requiresPhone: false,
        requiresCardDetails: true,
    },
    {
        provider: 'PAYPAL',
        region: 'INTERNATIONAL',
        supportedCurrencies: ['USD'],
        defaultCurrency: 'USD',
        requiresPhone: false,
        requiresCardDetails: false,
    },
    {
        provider: 'CASHAPP',
        region: 'INTERNATIONAL',
        supportedCurrencies: ['USD'],
        defaultCurrency: 'USD',
        requiresPhone: false,
        requiresCardDetails: false,
    },
];
function getHtgExchangeRate() {
    const parsed = Number(process.env.HTG_EXCHANGE_RATE ?? 132);
    if (!Number.isFinite(parsed) || parsed <= 0)
        return 132;
    return parsed;
}
function resolvePaymentCharge(usdAmountCents, provider, requestedCurrency) {
    const meta = exports.PAYMENT_METHODS_CATALOG.find((item) => item.provider === provider) ??
        exports.PAYMENT_METHODS_CATALOG[0];
    const currency = requestedCurrency && meta.supportedCurrencies.includes(requestedCurrency)
        ? requestedCurrency
        : meta.defaultCurrency;
    if (currency === 'HTG') {
        const rate = getHtgExchangeRate();
        return {
            currency: 'HTG',
            chargedAmountCents: Math.round(usdAmountCents * rate),
            exchangeRate: rate,
        };
    }
    return {
        currency: 'USD',
        chargedAmountCents: usdAmountCents,
        exchangeRate: 1,
    };
}
function generatePickupCode() {
    return `HTE-${node_crypto_1.default.randomInt(100000, 999999)}`;
}
function generateExternalPaymentId(provider) {
    const modePrefix = (process.env.PAYMENT_MODE || 'sandbox') === 'sandbox' ? 'sim' : 'live';
    return `${modePrefix}_${provider.toLowerCase()}_${node_crypto_1.default.randomBytes(6).toString('hex')}`;
}
