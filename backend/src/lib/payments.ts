import crypto from 'node:crypto';
import type { Currency, PaymentProvider } from '@prisma/client';

export const ALL_PAYMENT_PROVIDERS = [
  'MONCASH',
  'NATCASH',
  'HAITI_CARD',
  'STRIPE',
  'PAYPAL',
  'CASHAPP',
] as const;

export interface PaymentMethodMetadata {
  provider: PaymentProvider;
  region: 'HAITI_LOCAL' | 'INTERNATIONAL';
  supportedCurrencies: Currency[];
  defaultCurrency: Currency;
  requiresPhone: boolean;
  requiresCardDetails: boolean;
}

export const PAYMENT_METHODS_CATALOG: PaymentMethodMetadata[] = [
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

export function getHtgExchangeRate(): number {
  const parsed = Number(process.env.HTG_EXCHANGE_RATE ?? 132);
  if (!Number.isFinite(parsed) || parsed <= 0) return 132;
  return parsed;
}

export function resolvePaymentCharge(
  usdAmountCents: number,
  provider: PaymentProvider,
  requestedCurrency?: Currency
): {
  currency: Currency;
  chargedAmountCents: number;
  exchangeRate: number;
} {
  const meta =
    PAYMENT_METHODS_CATALOG.find((item) => item.provider === provider) ??
    PAYMENT_METHODS_CATALOG[0];

  const currency: Currency =
    requestedCurrency && meta.supportedCurrencies.includes(requestedCurrency)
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

export function generatePickupCode(): string {
  return `HTE-${crypto.randomInt(100000, 999999)}`;
}

export function generateExternalPaymentId(provider: PaymentProvider): string {
  const modePrefix = (process.env.PAYMENT_MODE || 'sandbox') === 'sandbox' ? 'sim' : 'live';
  return `${modePrefix}_${provider.toLowerCase()}_${crypto.randomBytes(6).toString('hex')}`;
}