import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';

import ht from './locales/ht.json';
import fr from './locales/fr.json';
import en from './locales/en.json';
import pt from './locales/pt.json';
import { MOBILE_EXTRA_TRANSLATIONS } from './mobileExtra';

export const LANGUAGE_STORAGE_KEY = '@hteasy:language';
export type SupportedLanguage = 'ht' | 'fr' | 'en' | 'pt';

export const SUPPORTED_LANGUAGES: Array<{
  code: SupportedLanguage;
  label: string;
}> = [
  { code: 'ht', label: 'Kreyòl' },
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'pt', label: 'Português' },
];

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: {
      ht: { translation: ht },
      fr: { translation: fr },
      en: { translation: en },
      pt: { translation: pt },
    },
    lng: 'ht',
    fallbackLng: 'ht',
    interpolation: {
      escapeValue: false,
    },
  });
}

(['ht', 'fr', 'en', 'pt'] as SupportedLanguage[]).forEach((lang) => {
  i18n.addResourceBundle(
    lang,
    'translation',
    MOBILE_EXTRA_TRANSLATIONS[lang],
    true,
    true
  );
});

export async function loadSavedLanguage(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'ht' || saved === 'fr' || saved === 'en' || saved === 'pt') {
      await i18n.changeLanguage(saved);
    }
  } catch {
    // Mantém ht
  }
}

export async function changeAppLanguage(
  lang: SupportedLanguage
): Promise<void> {
  await i18n.changeLanguage(lang);
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignora falha de escrita
  }
}

export default i18n;