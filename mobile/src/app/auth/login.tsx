import { useState } from 'react';
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useInputShake } from '../../hooks/useInputShake';
import { colors } from '../../theme/colors';
import type { User } from '../../types';

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    user,
    mfaRequired,
    mfaFactorId: sessionMfaFactorId,
    login,
    verifyMfa,
    logout,
  } = useAuth();
  const { shakeStyle: pwdShakeStyle, triggerShake: triggerPwdShake } =
    useInputShake();
  const { shakeStyle: mfaShakeStyle, triggerShake: triggerMfaShake } =
    useInputShake();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [localMfaFactorId, setLocalMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const activeMfaFactorId =
    localMfaFactorId || (mfaRequired ? sessionMfaFactorId : null);

  function finishNavigation(loggedUser: User, setupRequired: boolean) {
    if (loggedUser.emailVerified === false) {
      router.replace({
        pathname: '/auth/verify-email',
        params: { email: loggedUser.email, autoSend: '1' },
      });
      return;
    }

    if (setupRequired) {
      Alert.alert('HTEasy', t('profile.security.twoFactorDesc'));
      router.replace('/profile/security');
      return;
    }

    if (
      loggedUser.role === 'BUYER' &&
      loggedUser.wantsToSell &&
      loggedUser.sellerStatus === 'ONBOARDING_PENDING'
    ) {
      router.replace('/become-seller');
      return;
    }

    router.replace('/');
  }

  async function handleLogin() {
    if (submitting) return;
    setError(null);

    if (!email.trim() || !password) {
      const msg = t('auth.errors.VALIDATION_ERROR');
      setError(msg);
      triggerPwdShake();
      return;
    }

    setSubmitting(true);
    try {
      const result = await login({ email: email.trim(), password });

      if (result.mfaRequired && result.mfaFactorId) {
        setLocalMfaFactorId(result.mfaFactorId);
        return;
      }

      finishNavigation(result.user, result.mfaSetupRequired);
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      const msg = code
        ? t(`auth.errors.${code}`, t('auth.errors.GENERIC'))
        : t('auth.errors.GENERIC');
      setError(msg);
      triggerPwdShake();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyMfa() {
    if (!activeMfaFactorId || mfaCode.length !== 6 || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const verifiedUser = await verifyMfa(activeMfaFactorId, mfaCode);
      setLocalMfaFactorId(null);
      setMfaCode('');
      finishNavigation(verifiedUser, false);
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      const msg = code
        ? t(`auth.errors.${code}`, t('profile.security.mfaResume.invalidCode'))
        : axios.isAxiosError(err) && typeof err.response?.data?.message === 'string'
          ? err.response.data.message
          : t('profile.security.mfaResume.invalidCode');
      setError(msg);
      triggerMfaShake();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelMfa() {
    setError(null);
    setLocalMfaFactorId(null);
    setMfaCode('');
    await logout();
  }

  return (
    <>
      <Stack.Screen options={{ title: t('auth.loginTitle') }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            {activeMfaFactorId ? (
              <>
                <View style={styles.mfaHeader}>
                  <ShieldCheck size={22} color={colors.brandPrimary} />
                  <Text style={styles.title}>
                    {t('profile.security.mfaResume.title')}
                  </Text>
                </View>
                <Text style={styles.subtitle}>
                  {user?.email
                    ? t('profile.security.mfaResume.subtitle', {
                        email: user.email,
                      })
                    : t('profile.security.twoFactorDesc')}
                </Text>

                {error ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}

                <Animated.View style={[styles.field, mfaShakeStyle]}>
                  <Text style={styles.label}>
                    {t('profile.security.mfaResume.codeLabel')}
                  </Text>
                  <TextInput
                    value={mfaCode}
                    onChangeText={(txt) => {
                      setMfaCode(txt.replace(/\D/g, '').slice(0, 6));
                      if (error) setError(null);
                    }}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    placeholder="000000"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      styles.codeInput,
                      error ? styles.inputError : null,
                    ]}
                  />
                </Animated.View>

                <Pressable
                  disabled={submitting || mfaCode.length !== 6}
                  onPress={handleVerifyMfa}
                  style={({ pressed }) => [
                    styles.submitBtn,
                    pressed &&
                      !(submitting || mfaCode.length !== 6) && {
                        opacity: 0.88,
                        transform: [{ scale: 0.98 }],
                      },
                    (submitting || mfaCode.length !== 6) && { opacity: 0.6 },
                  ]}
                >
                  <Text style={styles.submitBtnText}>
                    {submitting
                      ? t('profile.security.mfaResume.verifying')
                      : t('profile.security.mfaResume.confirm')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleCancelMfa}
                  style={{ alignItems: 'center', paddingVertical: 6 }}
                >
                  <Text style={styles.linkText}>
                    {t('profile.security.mfaResume.signOut')}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.title}>{t('auth.loginTitle')}</Text>
                <Text style={styles.subtitle}>{t('auth.loginSubtitle')}</Text>

                {error ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}

                <View style={styles.field}>
                  <Text style={styles.label}>{t('auth.emailLabel')}</Text>
                  <TextInput
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      if (error) setError(null);
                    }}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    placeholder={t('auth.emailPlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>

                <Animated.View style={[styles.field, pwdShakeStyle]}>
                  <Text style={styles.label}>{t('auth.passwordLabel')}</Text>
                  <View
                    style={[
                      styles.pwdWrap,
                      error ? styles.inputError : null,
                    ]}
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
                </Animated.View>

                <Pressable
                  onPress={() => router.push('/auth/forgot-password')}
                  style={styles.forgotLink}
                >
                  <Text style={styles.linkText}>
                    {t('auth.forgotPasswordLink')}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={submitting}
                  onPress={handleLogin}
                  style={({ pressed }) => [
                    styles.submitBtn,
                    pressed &&
                      !submitting && {
                        opacity: 0.88,
                        transform: [{ scale: 0.98 }],
                      },
                    submitting && { opacity: 0.6 },
                  ]}
                >
                  <Text style={styles.submitBtnText}>
                    {submitting ? t('auth.submitting') : t('auth.loginSubmit')}
                  </Text>
                </Pressable>

                <View style={styles.footerRow}>
                  <Text style={styles.footerText}>{t('auth.noAccount')} </Text>
                  <Pressable onPress={() => router.replace('/auth/register')}>
                    <Text style={styles.linkText}>
                      {t('auth.createAccountLink')}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 16, paddingTop: 24 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 12,
  },
  mfaHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
  codeInput: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 6,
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
  forgotLink: { alignSelf: 'flex-end' },
  submitBtn: {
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