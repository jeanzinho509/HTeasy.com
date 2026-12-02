import { describe, it, expect } from 'vitest';
import ht from '../i18n/locales/ht.json';

describe('Kreyòl Ayisyen localization (ht.json)', () => {
  it('contains all required marketplace translation namespaces', () => {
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
});