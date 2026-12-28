import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { CheckCircle2 } from 'lucide-react-native';
import { api } from '../../lib/api';
import { colors } from '../../theme/colors';

export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      setError(
        code
          ? t(`auth.errors.${code}`, t('auth.errors.GENERIC'))
          : t('auth.errors.GENERIC')
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
    >
      <View style={styles.card}>
        {sent ? (
          <View style={styles.successBox}>
            <CheckCircle2 size={32} color={colors.success} />
            <Text style={styles.title}>{t('auth.forgotSuccessTitle')}</Text>
            <Text style={styles.subtitle}>{t('auth.forgotSuccessDesc')}</Text>
            <Pressable
              onPress={() => router.replace('/auth/login')}
              style={({ pressed }) => [
                styles.submitBtn,
                pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
              ]}
            >
              <Text style={styles.submitText}>{t('auth.backToLogin')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={styles.title}>{t('auth.forgotTitle')}</Text>
            <Text style={styles.subtitle}>{t('auth.forgotSubtitle')}</Text>

            {error && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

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

            <Pressable
              onPress={handleSubmit}
              disabled={submitting}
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
              <Text style={styles.submitText}>
                {submitting ? t('auth.submitting') : t('auth.forgotSubmit')}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </ScrollView>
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
    gap: 14,
  },
  successBox: { alignItems: 'center', gap: 10 },
  title: { fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  errorBox: { backgroundColor: colors.dangerBg, borderRadius: 6, padding: 10 },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  submitBtn: {
    width: '100%',
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
});