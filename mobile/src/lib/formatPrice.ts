import type { Currency } from '../types';

export function formatCurrency(
  amountCents: number,
  currency: Currency = 'USD'
): string {
  const value = amountCents / 100;
  const formatted = value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (currency === 'HTG') {
    return `${formatted} HTG`;
  }
  return `$${formatted}`;
}

export function formatPrice(priceCents: number): string {
  return formatCurrency(priceCents, 'USD');
}