import { useCurrency } from '../../contexts/CurrencyContext';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';

interface PriceDisplayProps {
  priceCents: number;
  size?: 'sm' | 'md' | 'lg';
}

export function PriceDisplay({ priceCents, size = 'md' }: PriceDisplayProps) {
  const { mode, htgRate } = useCurrency();
  const htgCents = Math.round(priceCents * htgRate);

  const primaryClass =
    size === 'lg'
      ? 'text-3xl font-extrabold text-gray-900'
      : size === 'sm'
        ? 'text-sm font-bold text-gray-900'
        : 'text-lg font-bold text-gray-900';

  const secondaryClass =
    size === 'lg'
      ? 'text-sm font-semibold text-brand-primary'
      : 'text-xs font-medium text-brand-primary';

  if (mode === 'USD') {
    return <p className={primaryClass}>{formatPrice(priceCents)}</p>;
  }

  if (mode === 'HTG') {
    return <p className={primaryClass}>{formatCurrency(htgCents, 'HTG')}</p>;
  }

  return (
    <div className="flex flex-col">
      <p className={primaryClass}>{formatPrice(priceCents)}</p>
      <p className={secondaryClass}>≈ {formatCurrency(htgCents, 'HTG')}</p>
    </div>
  );
}