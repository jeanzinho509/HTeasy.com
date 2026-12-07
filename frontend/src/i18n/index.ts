import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ht from './locales/ht.json';
import fr from './locales/fr.json';
import en from './locales/en.json';
import pt from './locales/pt.json';

export const LANGUAGE_STORAGE_KEY = '@hteasy:lang';

export const SUPPORTED_LANGUAGES = ['ht', 'fr', 'en', 'pt'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_OPTIONS: Array<{
  code: SupportedLanguage;
  shortLabel: string;
  label: string;
}> = [
  { code: 'ht', shortLabel: 'HT', label: 'Kreyòl Ayisyen' },
  { code: 'fr', shortLabel: 'FR', label: 'Français' },
  { code: 'en', shortLabel: 'EN', label: 'English' },
  { code: 'pt', shortLabel: 'PT', label: 'Português' },
];

function getInitialLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'ht';
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && SUPPORTED_LANGUAGES.includes(saved as SupportedLanguage)) {
      return saved as SupportedLanguage;
    }
  } catch {
    // Fallback para ht
  }
  return 'ht';
}

const initialLng = getInitialLanguage();

i18n.use(initReactI18next).init({
  resources: {
    ht: { translation: ht },
    fr: { translation: fr },
    en: { translation: en },
    pt: { translation: pt },
  },
  lng: initialLng,
  fallbackLng: 'ht',
  interpolation: {
    escapeValue: false,
  },
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLng;
}

i18n.on('languageChanged', (lng) => {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
    } catch {
      // Ignora erro de storage bloqueado
    }
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng;
  }
});

export default i18n;