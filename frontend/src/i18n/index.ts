import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ht from './locales/ht.json';

export const SUPPORTED_LANGUAGES = ['ht'] as const;
// Futuramente: ['ht', 'fr', 'en', 'pt']

i18n.use(initReactI18next).init({
  resources: {
    ht: { translation: ht },
  },
  lng: 'ht',
  fallbackLng: 'ht',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;