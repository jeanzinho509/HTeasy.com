import { useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  CheckSquare,
  Eye,
  EyeOff,
  Square,
  Store,
} from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useInputShake } from '../../hooks/useInputShake';
import { colors } from '../../theme/colors';

const PUBLIC_WEB_ORIGIN = 'https://hteasycom.vercel.app';

export default function RegisterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { register } = useAuth();
  const { shakeStyle, triggerShake } = useInputShake();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [wantsToSell, setWantsToSell] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = acceptTerms && isAdultConfirmed && !submitting;

  async function handleRegister() {
    if (submitting) return;
    setError(null);

    if (!acceptTerms) {
      setError(t('auth.errors.TERMS_ACCEPTANCE_REQUIRED'));
      triggerShake();
      return;
    }

    if (!isAdultConfirmed) {
      setError(t('auth.errors.ADULT_CONFIRMATION_REQUIRED'));
      triggerShake();
      return;
    }

    if (
      name.trim().length < 2 ||
      !email.trim().includes('@') ||
      password.length < 8
    ) {
      setError(t('auth.errors.VALIDATION_ERROR'));
      triggerShake();
      return;
    }

    setSubmitting(true);
    try {
      const result = await register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
        wantsToSell,
        acceptTerms: true,
        isAdultConfirmed: true,
      });

      router.replace({
        pathname: '/auth/verify-email',
        params: {
          email: result.user.email,
          ...(result.devVerificationCode
            ? { devCode: result.devVerificationCode }
            : {}),
          ...(result.sellerOnboardingRequired ? { wantsToSell: '1' } : {}),
        },
      });
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      setError(
        code
          ? t(`auth.errors.${code}`, t('auth.errors.GENERIC'))
          : t('auth.errors.GENERIC')
      );
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t('auth.registerTitle') }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            <Text style={styles.title}>{t('auth.registerTitle')}</Text>
            <Text style={styles.subtitle}>{t('auth.registerSubtitle')}</Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>{t('auth.nameLabel')}</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t('auth.namePlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('auth.emailLabel')}</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder={t('auth.emailPlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                {t('auth.phoneLabel')}{' '}
                <Text style={styles.optionalTag}>
                  ({t('auth.optionalTag')})
                </Text>
              </Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder={t('auth.phonePlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <Animated.View style={[styles.field, shakeStyle]}>
              <Text style={styles.label}>{t('auth.passwordLabel')}</Text>
              <View
                style={[styles.pwdWrap, error ? styles.inputError : null]}
              >
                <TextInput
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (error) setError(null);
                  }}
                  secureTextEntry={!showPassword}
                  style={styles.pwdInput}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeBtn}
                  accessibilityLabel={
                    showPassword
                      ? t('auth.hidePassword')
                      : t('auth.showPassword')
                  }
                >
                  {showPassword ? (
                    <EyeOff size={18} color={colors.textMuted} />
                  ) : (
                    <Eye size={18} color={colors.textMuted} />
                  )}
                </Pressable>
              </View>
              <Text style={styles.hint}>{t('auth.passwordRulesHint')}</Text>
            </Animated.View>

            <View style={styles.sellerOptBox}>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.sellerOptTitleRow}>
                  <Store size={15} color={colors.brandPrimary} />
                  <Text style={styles.sellerOptTitle}>
                    {t('auth.roleSeller')}
                  </Text>
                </View>
                <Text style={styles.hint}>
                  {t('auth.sellerOnboardingNote')}
                </Text>
              </View>
              <Switch
                value={wantsToSell}
                onValueChange={setWantsToSell}
                trackColor={{ false: '#d1d5db', true: colors.brandLight }}
                thumbColor={wantsToSell ? colors.brandPrimary : '#f3f4f6'}
              />
            </View>

            {/* Aceite legal obrigatório: Termos, Privacidade e Idade Mínima (18+) */}
            <View style={styles.legalBox}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: acceptTerms }}
                onPress={() => {
                  setAcceptTerms((v) => !v);
                  if (error) setError(null);
                }}
                style={styles.checkboxRow}
              >
                {acceptTerms ? (
                  <CheckSquare size={18} color={colors.brandPrimary} />
                ) : (
                  <Square size={18} color={colors.textMuted} />
                )}
                <Text style={styles.legalText}>
                  {t('auth.legal.acceptPrefix')}{' '}
                  <Text
                    style={styles.legalLink}
                    onPress={() =>
                      Linking.openURL(`${PUBLIC_WEB_ORIGIN}/terms`).catch(
                        () => {}
                      )
                    }
                  >
                    {t('legal.terms.title')}
                  </Text>{' '}
                  {t('auth.legal.andWord')}{' '}
                  <Text
                    style={styles.legalLink}
                    onPress={() =>
                      Linking.openURL(`${PUBLIC_WEB_ORIGIN}/privacy`).catch(
                        () => {}
                      )
                    }
                  >
                    {t('legal.privacy.title')}
                  </Text>
                  .
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isAdultConfirmed }}
                onPress={() => {
                  setIsAdultConfirmed((v) => !v);
                  if (error) setError(null);
                }}
                style={styles.checkboxRow}
              >
                {isAdultConfirmed ? (
                  <CheckSquare size={18} color={colors.brandPrimary} />
                ) : (
                  <Square size={18} color={colors.textMuted} />
                )}
                <Text style={styles.legalText}>
                  {t('auth.legal.adultConfirmationLabel')}
                </Text>
              </Pressable>
            </View>

            <Pressable
              disabled={!canSubmit}
              onPress={handleRegister}
              style={({ pressed }) => [
                styles.submitBtn,
                pressed &&
                  canSubmit && {
                    opacity: 0.88,
                    transform: [{ scale: 0.98 }],
                  },
                !canSubmit && { opacity: 0.55 },
              ]}
            >
              <Text style={styles.submitBtnText}>
                {submitting ? t('auth.submitting') : t('auth.registerSubmit')}
              </Text>
            </Pressable>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>{t('auth.hasAccount')} </Text>
              <Pressable onPress={() => router.replace('/auth/login')}>
                <Text style={styles.linkText}>{t('auth.signInLink')}</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 16, paddingBottom: 32 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textMuted },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: 6,
    padding: 10,
  },
  errorText: { color: colors.danger, fontSize: 12, fontWeight: '600' },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  optionalTag: { fontWeight: '400', color: colors.textMuted },
  hint: { fontSize: 11, color: colors.textMuted, lineHeight: 16 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.textPrimary,
  },
  inputError: {
    borderColor: colors.danger,
  },
  pwdWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
  },
  pwdInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.textPrimary,
  },
  eyeBtn: { paddingHorizontal: 12 },
  sellerOptBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 12,
  },
  sellerOptTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sellerOptTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  legalBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 12,
    gap: 10,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  legalText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  legalLink: {
    color: colors.brandPrimary,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  submitBtn: {
    marginTop: 4,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
  },
  submitBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 6,
  },
  footerText: { fontSize: 13, color: colors.textMuted },
  linkText: { fontSize: 13, fontWeight: '700', color: colors.brandPrimary },
});