import { useState } from 'react';
import {
  Alert,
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

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      Alert.alert(
        'HTEasy',
        t('profile.security.twoFactorDesc')
      );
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
    if (!email.trim() || !password) {
      Alert.alert('HTEasy', t('auth.errors.VALIDATION_ERROR'));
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
      Alert.alert(
        'HTEasy',
        code
          ? t(`auth.errors.${code}`, t('auth.errors.GENERIC'))
          : t('auth.errors.GENERIC')
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyMfa() {
    if (!activeMfaFactorId || mfaCode.length !== 6) return;
    setSubmitting(true);
    try {
      const verifiedUser = await verifyMfa(activeMfaFactorId, mfaCode);
      setLocalMfaFactorId(null);
      setMfaCode('');
      finishNavigation(verifiedUser, false);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message ||
          t('profile.security.mfaResume.invalidCode')
        : t('profile.security.mfaResume.invalidCode');
      Alert.alert('HTEasy', msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelMfa() {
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

                <TextInput
                  value={mfaCode}
                  onChangeText={(txt) =>
                    setMfaCode(txt.replace(/\D/g, '').slice(0, 6))
                  }
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, styles.codeInput]}
                />

                <Pressable
                  disabled={submitting || mfaCode.length !== 6}
                  onPress={handleVerifyMfa}
                  style={[
                    styles.submitBtn,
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
                  <Text style={styles.label}>{t('auth.passwordLabel')}</Text>
                  <View style={styles.pwdWrap}>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!showPassword}
                      style={styles.pwdInput}
                    />
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      style={styles.eyeBtn}
                    >
                      {showPassword ? (
                        <EyeOff size={18} color={colors.textMuted} />
                      ) : (
                        <Eye size={18} color={colors.textMuted} />
                      )}
                    </Pressable>
                  </View>
                </View>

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
                  style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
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