import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { Check, Coins, Globe } from 'lucide-react-native';
import {
  changeAppLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '../i18n';
import {
  useCurrency,
  type DisplayCurrencyMode,
} from '../contexts/CurrencyContext';
import { colors } from '../theme/colors';

export const ONBOARDING_PREFS_KEY = '@hteasy:onboardingPreferencesDone';

export function FirstLaunchPreferencesModal() {
  const { t, i18n } = useTranslation();
  const { mode, setMode, htgRate } = useCurrency();

  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<'language' | 'currency'>('language');
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>('ht');
  const [selectedCurrency, setSelectedCurrency] =
    useState<DisplayCurrencyMode>(mode);

  useEffect(() => {
    let mounted = true;

    AsyncStorage.getItem(ONBOARDING_PREFS_KEY)
      .then((done) => {
        if (mounted && done !== 'true') {
          const current = i18n.language as SupportedLanguage;
          if (
            current === 'ht' ||
            current === 'fr' ||
            current === 'en' ||
            current === 'pt'
          ) {
            setSelectedLang(current);
          }
          setSelectedCurrency(mode);
          setVisible(true);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  const currencyOptions: Array<{ mode: DisplayCurrencyMode; label: string }> = [
    { mode: 'BOTH', label: t('preferences.currencyBoth') },
    { mode: 'USD', label: t('preferences.currencyUsd') },
    { mode: 'HTG', label: t('preferences.currencyHtg') },
  ];

  async function handleSelectLanguage(lang: SupportedLanguage) {
    setSelectedLang(lang);
    await changeAppLanguage(lang);
  }

  async function handleSelectCurrency(nextMode: DisplayCurrencyMode) {
    setSelectedCurrency(nextMode);
    await setMode(nextMode);
  }

  async function handleFinish() {
    await changeAppLanguage(selectedLang);
    await setMode(selectedCurrency);
    try {
      await AsyncStorage.setItem(ONBOARDING_PREFS_KEY, 'true');
    } catch {
      // Ignora erro de escrita
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {}}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.topRow}>
            <Text style={styles.brand}>HTEasy</Text>
            <View style={styles.stepTag}>
              <Text style={styles.stepTagText}>
                {t('preferences.stepOf', {
                  current: step === 'language' ? 1 : 2,
                })}
              </Text>
            </View>
          </View>

          {step === 'language' ? (
            <>
              <View style={styles.titleRow}>
                <Globe size={20} color={colors.brandPrimary} />
                <Text style={styles.title}>
                  {t('preferences.chooseLanguage')}
                </Text>
              </View>
              <Text style={styles.subtitle}>
                {t('preferences.welcomeTitle')}
              </Text>

              <View style={styles.optionsList}>
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = selectedLang === lang.code;
                  return (
                    <Pressable
                      key={lang.code}
                      onPress={() => handleSelectLanguage(lang.code)}
                      style={[styles.option, active && styles.optionActive]}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          active && styles.optionTextActive,
                        ]}
                      >
                        {lang.label}
                      </Text>
                      {active && (
                        <Check size={18} color={colors.brandPrimary} />
                      )}
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => setStep('currency')}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {t('preferences.nextButton')}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.titleRow}>
                <Coins size={20} color={colors.brandPrimary} />
                <Text style={styles.title}>
                  {t('preferences.chooseCurrency')}
                </Text>
              </View>
              <Text style={styles.subtitle}>1 USD = {htgRate} HTG</Text>

              <View style={styles.optionsList}>
                {currencyOptions.map((opt) => {
                  const active = selectedCurrency === opt.mode;
                  return (
                    <Pressable
                      key={opt.mode}
                      onPress={() => handleSelectCurrency(opt.mode)}
                      style={[styles.option, active && styles.optionActive]}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          active && styles.optionTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {active && (
                        <Check size={18} color={colors.brandPrimary} />
                      )}
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.hint}>{t('preferences.changeLaterHint')}</Text>

              <View style={styles.footerBtns}>
                <Pressable
                  onPress={() => setStep('language')}
                  style={styles.outlineBtn}
                >
                  <Text style={styles.outlineBtnText}>
                    {t('preferences.backButton')}
                  </Text>
                </Pressable>

                <Pressable onPress={handleFinish} style={styles.finishBtn}>
                  <Text style={styles.primaryBtnText}>
                    {t('preferences.finishButton')}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 18,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.brandPrimary,
  },
  stepTag: {
    backgroundColor: colors.brandLight,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  stepTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
  },
  optionsList: {
    gap: 8,
    marginVertical: 4,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  optionActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandLight,
  },
  optionText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  optionTextActive: {
    color: colors.brandPrimary,
    fontWeight: '800',
  },
  hint: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
  footerBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  outlineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  finishBtn: {
    flex: 2,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
});