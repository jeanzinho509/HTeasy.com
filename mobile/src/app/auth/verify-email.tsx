import { useEffect, useRef, useState } from 'react';
import {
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { CheckCircle2, MailCheck, RefreshCw } from 'lucide-react-native';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useInputShake } from '../../hooks/useInputShake';
import { colors } from '../../theme/colors';
import type { User } from '../../types';

export default function VerifyEmailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, setAuthSession } = useAuth();
  const { shakeStyle, triggerShake } = useInputShake();
  const params = useLocalSearchParams<{
    email?: string;
    devCode?: string;
    autoSend?: string;
  }>();

  const email =
    (typeof params.email === 'string' && params.email) || user?.email || '';

  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | undefined>(
    typeof params.devCode === 'string' && params.devCode
      ? params.devCode
      : undefined
  );
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(params.devCode ? 60 : 0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);

  const autoSentRef = useRef(false);

  useEffect(() => {
    if (user?.emailVerified) {
      router.replace(user.role === 'SELLER' ? '/seller' : '/(tabs)');
    }
  }, [user, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (params.autoSend !== '1' || !email || autoSentRef.current) return;
    autoSentRef.current = true;

    api
      .post<{ sent: boolean; devVerificationCode?: string }>(
        '/auth/resend-verification',
        { email }
      )
      .then(({ data }) => {
        if (data.devVerificationCode) {
          setDevCode(data.devVerificationCode);
        }
        setCooldown(60);
      })
      .catch(() => {
        // Ignora se ja houve envio dentro da janela de 1 minuto
      });
  }, [params.autoSend, email]);

  function extractError(err: unknown): string {
    if (axios.isAxiosError(err)) {
      const apiCode = err.response?.data?.code as string | undefined;
      if (apiCode) {
        const translated = t(`auth.errors.${apiCode}`, { defaultValue: '' });
        if (translated) return translated;
      }
      if (typeof err.response?.data?.message === 'string') {
        return err.response.data.message;
      }
    }
    return t('auth.errors.GENERIC');
  }

  async function handleConfirm() {
    if (!email || code.length !== 6 || submitting) return;

    setSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const { data } = await api.post<{
        verified: boolean;
        user: User;
        token: string;
      }>('/auth/verify-email', {
        email,
        code,
      });

      await setAuthSession(data.user, data.token);
      setVerifiedSuccess(true);

      setTimeout(() => {
        router.replace(data.user.role === 'SELLER' ? '/seller' : '/(tabs)');
      }, 1000);
    } catch (err) {
      setErrorMessage(extractError(err));
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (!email || cooldown > 0 || resending) return;

    setResending(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const { data } = await api.post<{
        sent: boolean;
        devVerificationCode?: string;
      }>('/auth/resend-verification', { email });

      if (data.devVerificationCode) {
        setDevCode(data.devVerificationCode);
      }
      setCooldown(60);
      setInfoMessage(t('auth.resendCodeSuccess'));
    } catch (err) {
      setErrorMessage(extractError(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <View style={styles.iconBadge}>
            <MailCheck size={28} color={colors.brandPrimary} />
          </View>

          <Text style={styles.title}>{t('auth.verifyTitle')}</Text>
          <Text style={styles.subtitle}>
            {t('auth.verifySubtitle', { email })}
          </Text>

          {devCode ? (
            <View style={styles.devBox}>
              <Text style={styles.devText}>
                {t('auth.devVerificationCodeLabel', { code: devCode })}
              </Text>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {infoMessage ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{infoMessage}</Text>
            </View>
          ) : null}

          {verifiedSuccess ? (
            <View style={styles.successBox}>
              <CheckCircle2 size={32} color={colors.success} />
              <Text style={styles.successTitle}>
                {t('auth.verifySuccessTitle')}
              </Text>
              <Text style={styles.successDesc}>
                {t('auth.verifySuccessDesc')}
              </Text>
            </View>
          ) : (
            <>
              <Animated.View style={[styles.field, shakeStyle]}>
                <Text style={styles.label}>{t('auth.verifyCodeLabel')}</Text>
                <TextInput
                  value={code}
                  onChangeText={(text) => {
                    setCode(text.replace(/\D/g, '').slice(0, 6));
                    if (errorMessage) setErrorMessage(null);
                  }}
                  keyboardType="number-pad"
                  maxLength={6}
                  textContentType="oneTimeCode"
                  placeholder={t('auth.verifyCodePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.codeInput,
                    errorMessage ? styles.inputError : null,
                  ]}
                />
              </Animated.View>

              <Pressable
                onPress={handleConfirm}
                disabled={submitting || code.length !== 6}
                style={({ pressed }) => [
                  styles.submitBtn,
                  pressed &&
                    !(submitting || code.length !== 6) && {
                      opacity: 0.88,
                      transform: [{ scale: 0.98 }],
                    },
                  (submitting || code.length !== 6) && { opacity: 0.55 },
                ]}
              >
                <Text style={styles.submitText}>
                  {submitting ? t('auth.verifying') : t('auth.verifySubmit')}
                </Text>
              </Pressable>

              <View style={styles.footerActions}>
                <Pressable
                  onPress={handleResend}
                  disabled={cooldown > 0 || resending}
                  style={styles.resendBtn}
                >
                  <RefreshCw
                    size={15}
                    color={
                      cooldown > 0 ? colors.textMuted : colors.brandPrimary
                    }
                  />
                  <Text
                    style={[
                      styles.resendText,
                      cooldown > 0 && { color: colors.textMuted },
                    ]}
                  >
                    {cooldown > 0
                      ? t('auth.resendCodeCountdown', { seconds: cooldown })
                      : t('auth.resendCodeButton')}
                  </Text>
                </Pressable>

                <Pressable onPress={() => router.replace('/(tabs)')}>
                  <Text style={styles.laterLink}>
                    {t('auth.verifyLaterLink')}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 16, paddingTop: 28 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    gap: 14,
  },
  iconBadge: {
    alignSelf: 'center',
    width: 52,
    height: 52,
    borderRadius: 8,
    backgroundColor: colors.brandLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  devBox: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 6,
    padding: 10,
  },
  devText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandSecondary,
    textAlign: 'center',
  },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: 6,
    padding: 10,
  },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  infoBox: {
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 10,
  },
  infoText: { color: colors.success, fontSize: 13, fontWeight: '600' },
  successBox: {
    backgroundColor: colors.successBg,
    borderRadius: 8,
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  successTitle: { fontSize: 16, fontWeight: '800', color: colors.success },
  successDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  codeInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 14,
    paddingHorizontal: 12,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 10,
    textAlign: 'center',
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  inputError: {
    borderColor: colors.danger,
  },
  submitBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
  },
  submitText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  footerActions: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 14,
    alignItems: 'center',
    gap: 12,
  },
  resendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resendText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  laterLink: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    textDecorationLine: 'underline',
  },
});