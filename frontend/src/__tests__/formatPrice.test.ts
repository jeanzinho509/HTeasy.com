import { describe, it, expect } from 'vitest';
import { formatCurrency, formatPrice } from '../lib/formatPrice';

describe('formatPrice and formatCurrency (USD & HTG)', () => {
  it('formats cents accurately in USD currency', () => {
    expect(formatPrice(0)).toBe('$0.00');
    expect(formatPrice(599)).toBe('$5.99');
    expect(formatPrice(4999)).toBe('$49.99');
    expect(formatPrice(125000)).toBe('$1,250.00');
  });

  it('formats cents accurately in HTG and USD via formatCurrency', () => {
    expect(formatCurrency(659868, 'HTG')).toBe('6,598.68 HTG');
    expect(formatCurrency(0, 'HTG')).toBe('0.00 HTG');
    expect(formatCurrency(2599, 'USD')).toBe('$25.99');
  });
});