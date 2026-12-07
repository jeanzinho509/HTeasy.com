import { describe, it, expect } from 'vitest';
import ht from '../i18n/locales/ht.json';
import fr from '../i18n/locales/fr.json';
import en from '../i18n/locales/en.json';
import pt from '../i18n/locales/pt.json';

const ALL_LOCALES = { ht, fr, en, pt };

describe('Localization files (ht, fr, en, pt)', () => {
  it('contain all required marketplace and legal namespaces', () => {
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
      'cookieBanner',
      'legal',
      'footer',
    ];

    for (const locale of Object.values(ALL_LOCALES)) {
      for (const section of requiredSections) {
        expect(locale).toHaveProperty(section);
      }
    }
  });

  it('do not contain em dashes in any translation string', () => {
    for (const [code, locale] of Object.entries(ALL_LOCALES)) {
      expect(JSON.stringify(locale), `Em dash found in ${code}.json`).not.toContain('—');
    }
  });
});