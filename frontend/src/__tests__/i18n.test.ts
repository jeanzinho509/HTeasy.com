import { describe, it, expect } from 'vitest';
import ht from '../i18n/locales/ht.json';
import fr from '../i18n/locales/fr.json';
import en from '../i18n/locales/en.json';
import pt from '../i18n/locales/pt.json';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...collectKeys(value as Record<string, unknown>, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys.sort();
}

describe('Multi-language localization (ht, fr, en, pt)', () => {
  const baseKeys = collectKeys(ht);

  it('contains all required marketplace translation namespaces in ht.json', () => {
    const requiredSections = [
      'header',
      'home',
      'auth',
      'catalog',
      'product',
      'cart',
      'profile',
      'payment',
      'shipment',
      'orders',
      'seller',
      'admin',
      'upload',
      'footer',
    ];

    for (const section of requiredSections) {
      expect(ht).toHaveProperty(section);
    }
  });

  it('keeps fr.json, en.json, and pt.json in full key parity with ht.json', () => {
    expect(collectKeys(fr)).toEqual(baseKeys);
    expect(collectKeys(en)).toEqual(baseKeys);
    expect(collectKeys(pt)).toEqual(baseKeys);
  });
});