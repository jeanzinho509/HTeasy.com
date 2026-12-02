import { describe, it, expect } from 'vitest';
import { formatPrice } from '../lib/formatPrice';

describe('formatPrice (USD)', () => {
  it('formats cents accurately in USD currency', () => {
    expect(formatPrice(0)).toBe('$0.00');
    expect(formatPrice(599)).toBe('$5.99');
    expect(formatPrice(4999)).toBe('$49.99');
    expect(formatPrice(125000)).toBe('$1,250.00');
  });
});