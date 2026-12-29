import { describe, it, expect } from 'vitest';
import ht from '../i18n/locales/ht.json';
import fr from '../i18n/locales/fr.json';
import en from '../i18n/locales/en.json';
import pt from '../i18n/locales/pt.json';
import mobileHt from '../../../mobile/src/i18n/locales/ht.json';
import mobileFr from '../../../mobile/src/i18n/locales/fr.json';
import mobileEn from '../../../mobile/src/i18n/locales/en.json';
import mobilePt from '../../../mobile/src/i18n/locales/pt.json';

const ALL_LOCALES = { ht, fr, en, pt };
const MOBILE_LOCALES = {
  ht: mobileHt,
  fr: mobileFr,
  en: mobileEn,
  pt: mobilePt,
};

function flattenLocale(
  obj: Record<string, unknown>,
  prefix = ''
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(
        out,
        flattenLocale(value as Record<string, unknown>, nextKey)
      );
    } else {
      out[nextKey] = value;
    }
  }
  return out;
}

describe('Localization files (ht, fr, en, pt)', () => {
  it('contain all required marketplace, legal, and Stage 3.2 namespaces', () => {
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
      'financialErrors',
      'unsubscribe',
      'notFound',
      'kyc',
    ];

    for (const locale of Object.values(ALL_LOCALES)) {
      for (const section of requiredSections) {
        expect(locale).toHaveProperty(section);
      }
      expect(locale.seller.tabs).toHaveProperty('wallet');
      expect(locale.seller).toHaveProperty('wallet');
      expect(locale.orders).toHaveProperty('refund');
      expect(locale.payment).toHaveProperty('recovery');
      expect(locale.admin.tabs).toHaveProperty('withdrawals');
      expect(locale.admin.tabs).toHaveProperty('refunds');
      expect(locale.admin.tabs).toHaveProperty('audit');
      expect(locale.admin).toHaveProperty('withdrawals');
      expect(locale.admin).toHaveProperty('refunds');
      expect(locale.admin).toHaveProperty('emailUsage');
      expect(locale.admin).toHaveProperty('audit');
      expect(locale.admin).toHaveProperty('exports');
      expect(Object.keys(locale.admin.audit.actions)).toHaveLength(20);
      expect(locale.admin.audit.actions).toHaveProperty('TERMS_ACCEPTED');
      expect(locale.admin.audit.errors).toHaveProperty('EXPORT_LINK_EXPIRED');
      expect(locale.admin.audit.errors).toHaveProperty('EXPORT_ALREADY_USED');
      expect(locale.admin.audit.errors).toHaveProperty('INVALID_EXPORT_TOKEN');
      expect(locale.admin.audit.errors).toHaveProperty('EXPORT_NOT_FOUND');
      expect(locale.admin.audit.errors).toHaveProperty('RATE_LIMITED');
      expect(locale.admin.audit.errors).toHaveProperty(
        'MFA_VERIFICATION_REQUIRED'
      );
      expect(locale.auth).toHaveProperty('passwordRulesHint');
      expect(locale.auth).toHaveProperty('legal');
      expect(locale.auth.legal).toHaveProperty('adultConfirmationLabel');
      expect(locale.auth.errors).toHaveProperty('CAPTCHA_FAILED');
      expect(locale.auth.errors).toHaveProperty('RATE_LIMITED');
      expect(locale.auth.errors).toHaveProperty('TERMS_ACCEPTANCE_REQUIRED');
      expect(locale.auth.errors).toHaveProperty('ADULT_CONFIRMATION_REQUIRED');
      expect(locale.cart).toHaveProperty('refundPolicyTitle');
      expect(locale.cart).toHaveProperty('refundPolicyPreShip');
      expect(locale.cart).toHaveProperty('refundPolicyPostDelivery');
      expect(locale.cart).toHaveProperty('refundPolicyDispute');
      expect(locale.profile.privacy).toHaveProperty('marketingEmailsTitle');
      expect(locale.profile.privacy).toHaveProperty('reportIncludes');
      expect(locale.profile.privacy).toHaveProperty('retentionImmediate');
      expect(locale.profile.privacy).toHaveProperty('retentionFiscal');
      expect(locale.profile.privacy).toHaveProperty('retentionRecipients');
      expect(locale.profile.privacy).toHaveProperty('deleteConsentLabel');
      expect(locale.profile.errors).toHaveProperty(
        'ACCOUNT_DELETION_BLOCKED_PENDING_OBLIGATIONS'
      );
      expect(locale.upload).toHaveProperty('uploadingProgress');
      expect(locale.upload.errors).toHaveProperty('INVALID_FILE_TYPE');
      expect(locale.upload.errors).toHaveProperty('FILE_TOO_LARGE');
      expect(locale.upload.errors).toHaveProperty('IMAGE_DIMENSIONS_TOO_LARGE');
      expect(locale.upload.errors).toHaveProperty('UNTRUSTED_MEDIA_URL');
      expect(locale.upload.errors).toHaveProperty('MALWARE_DETECTED');
      expect(locale.upload.errors).toHaveProperty('MALWARE_SCANNER_UNAVAILABLE');
      expect(locale.upload.errors).toHaveProperty('STORAGE_NOT_CONFIGURED');
      expect(locale.upload.errors).toHaveProperty('SIGNED_URL_EXPIRED');
      expect(locale.upload.errors).toHaveProperty('INVALID_SIGNED_URL');
      expect(locale.upload.errors).toHaveProperty('DOCUMENT_NOT_FOUND');
    }
  });

  it('maintain 100% recursive leaf-key parity with non-empty values across ht, fr, en, and pt', () => {
    const flatByLang = Object.fromEntries(
      Object.entries(ALL_LOCALES).map(([code, data]) => [
        code,
        flattenLocale(data as Record<string, unknown>),
      ])
    );

    const htKeys = Object.keys(flatByLang.ht).sort();

    for (const [code, flat] of Object.entries(flatByLang)) {
      const langKeys = Object.keys(flat).sort();
      expect(langKeys, `Key mismatch in ${code}.json`).toEqual(htKeys);

      for (const key of langKeys) {
        const val = flat[key];
        expect(
          typeof val === 'string' && val.trim().length > 0,
          `Empty or non-string value for ${code}.${key}`
        ).toBe(true);
      }
    }
  });

  it('keep web and mobile locale JSON files in sync', () => {
    for (const [code, webLocale] of Object.entries(ALL_LOCALES) as Array<
      [keyof typeof MOBILE_LOCALES, unknown]
    >) {
      expect(
        MOBILE_LOCALES[code],
        `Mobile locale out of sync: ${code}.json`
      ).toEqual(webLocale);
    }
  });

  it('do not contain em dashes in any translation string', () => {
    for (const [code, locale] of Object.entries(ALL_LOCALES)) {
      expect(
        JSON.stringify(locale),
        `Em dash found in ${code}.json`
      ).not.toContain('—');
    }
  });

  it('do not contain the misspelled Kreyol word Dezinbskripsyon in ht.json', () => {
    expect(JSON.stringify(ht)).not.toMatch(/dezinbskripsyon/i);
    expect(JSON.stringify(mobileHt)).not.toMatch(/dezinbskripsyon/i);
  });
});