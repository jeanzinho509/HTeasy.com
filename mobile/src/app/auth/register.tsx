import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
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
import { Eye, EyeOff } from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../theme/colors';

export default function RegisterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { register } = useAuth();
  const submittingRef = useRef(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'BUYER' | 'SELLER'>('BUYER');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (submittingRef.current) return;

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2 || !cleanEmail || cleanPhone.length < 7 || password.length < 8) {
      setError(t('auth.errors.VALIDATION_ERROR'));
      return;
    }

    submittingRef.current = true;
    setError(null);
    setSubmitting(true);

    try {
      const result = await register({
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        password,
        role,
      });

      const targetEmail = result?.user?.email || cleanEmail;

      router.replace({
        pathname: '/auth/verify-email',
        params: {
          email: targetEmail,
          ...(result?.devVerificationCode
            ? { devCode: result.devVerificationCode }
            : {}),
        },
      });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setError(
          code
            ? t(`auth.errors.${code}`, t('auth.errors.GENERIC'))
            : t('auth.errors.GENERIC')
        );
      } else {
        setError(t('auth.errors.GENERIC'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>{t('auth.registerTitle')}</Text>
          <Text style={styles.subtitle}>{t('auth.registerSubtitle')}</Text>

          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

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
            <Text style={styles.label}>{t('auth.phoneLabel')}</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder={t('auth.phonePlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{t('auth.passwordLabel')}</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholder={t('auth.passwordHint')}
                placeholderTextColor={colors.textMuted}
                style={styles.passwordInput}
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

          <View style={styles.field}>
            <Text style={styles.label}>{t('auth.roleLabel')}</Text>
            <View style={styles.roleRow}>
              <Pressable
                onPress={() => setRole('BUYER')}
                style={[styles.roleBtn, role === 'BUYER' && styles.roleActive]}
              >
                <Text
                  style={[
                    styles.roleText,
                    role === 'BUYER' && styles.roleTextActive,
                  ]}
                >
                  {t('admin.roles.BUYER')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setRole('SELLER')}
                style={[styles.roleBtn, role === 'SELLER' && styles.roleActive]}
              >
                <Text
                  style={[
                    styles.roleText,
                    role === 'SELLER' && styles.roleTextActive,
                  ]}
                >
                  {t('admin.roles.SELLER')}
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={handleSubmit}
            disabled={submitting}
            style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
          >
            <Text style={styles.submitText}>
              {submitting ? t('auth.submitting') : t('auth.registerSubmit')}
            </Text>
          </Pressable>

          <View style={styles.footerRow}>
            <Text style={styles.mutedText}>{t('auth.hasAccount')} </Text>
            <Pressable onPress={() => router.replace('/auth/login')}>
              <Text style={styles.linkText}>{t('auth.signInLink')}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 16, paddingTop: 20, paddingBottom: 32 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 14,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textMuted },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: 6,
    padding: 10,
  },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  eyeBtn: { paddingHorizontal: 12, paddingVertical: 10 },
  roleRow: { flexDirection: 'row', gap: 10 },
  roleBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  roleActive: {
    backgroundColor: colors.brandLight,
    borderColor: colors.brandPrimary,
  },
  roleText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  roleTextActive: { color: colors.brandPrimary },
  submitBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 4 },
  mutedText: { fontSize: 13, color: colors.textMuted },
  linkText: { fontSize: 13, fontWeight: '700', color: colors.brandPrimary },
});