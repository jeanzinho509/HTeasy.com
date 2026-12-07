import { StyleSheet, Text, View } from 'react-native';
import { useCurrency } from '../contexts/CurrencyContext';
import { formatCurrency, formatPrice } from '../lib/formatPrice';
import { colors } from '../theme/colors';

interface PriceDisplayProps {
  priceCents: number;
  size?: 'sm' | 'md' | 'lg';
}

export function PriceDisplay({ priceCents, size = 'md' }: PriceDisplayProps) {
  const { mode, htgRate } = useCurrency();
  const htgCents = Math.round(priceCents * htgRate);

  const primaryStyle =
    size === 'lg'
      ? styles.primaryLg
      : size === 'sm'
        ? styles.primarySm
        : styles.primaryMd;

  const secondaryStyle =
    size === 'lg' ? styles.secondaryLg : styles.secondarySm;

  if (mode === 'USD') {
    return <Text style={primaryStyle}>{formatPrice(priceCents)}</Text>;
  }

  if (mode === 'HTG') {
    return (
      <Text style={primaryStyle}>{formatCurrency(htgCents, 'HTG')}</Text>
    );
  }

  return (
    <View>
      <Text style={primaryStyle}>{formatPrice(priceCents)}</Text>
      <Text style={secondaryStyle}>
        ≈ {formatCurrency(htgCents, 'HTG')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  primarySm: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  primaryMd: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  primaryLg: { fontSize: 24, fontWeight: '900', color: colors.textPrimary },
  secondarySm: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.brandPrimary,
    marginTop: 1,
  },
  secondaryLg: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.brandPrimary,
    marginTop: 2,
  },
});