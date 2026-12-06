import type { Currency } from '../types';

export function formatPrice(priceCents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(priceCents / 100);
}

export function formatCurrency(amountCents: number, currency: Currency): string {
  if (currency === 'HTG') {
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amountCents / 100);
    return `${formatted} HTG`;
  }

  return formatPrice(amountCents);
}