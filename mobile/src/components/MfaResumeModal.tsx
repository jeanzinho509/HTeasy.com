import { useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { LogOut, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import { useInputShake } from '../hooks/useInputShake';
import { colors } from '../theme/colors';

export function MfaResumeModal() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const { user, mfaRequired, mfaFactorId, verifyMfa, logout } = useAuth();
  const { shakeStyle, triggerShake } = useInputShake();

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = Boolean(
    user && mfaRequired && mfaFactorId && pathname !== '/auth/login'
  );

  async function handleConfirm() {
    if (!mfaFactorId || code.length !== 6 || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(mfaFactorId, code);
      setCode('');
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message ||
              t('profile.security.mfaResume.invalidCode')
          : t('profile.security.mfaResume.invalidCode')
      );
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <ShieldCheck size={22} color={colors.brandPrimary} />
            <Text style={styles.title}>
              {t('profile.security.mfaResume.title')}
            </Text>
          </View>

          <Text style={styles.subtitle}>
            {user?.email
              ? t('profile.security.mfaResume.subtitle', { email: user.email })
              : t('profile.security.twoFactorDesc')}
          </Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Animated.View style={[styles.field, shakeStyle]}>
            <Text style={styles.label}>
              {t('profile.security.mfaResume.codeLabel')}
            </Text>
            <TextInput
              value={code}
              onChangeText={(txt) => {
                setCode(txt.replace(/\D/g, '').slice(0, 6));
                if (error) setError(null);
              }}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              maxLength={6}
              placeholder="000000"
              placeholderTextColor={colors.textMuted}
              style={[styles.codeInput, error ? styles.inputError : null]}
            />
          </Animated.View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => logout()}
              style={({ pressed }) => [
                styles.outlineBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <LogOut size={15} color={colors.textPrimary} />
              <Text style={styles.outlineBtnText}>
                {t('profile.security.mfaResume.signOut')}
              </Text>
            </Pressable>

            <Pressable
              disabled={submitting || code.length !== 6}
              onPress={handleConfirm}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed &&
                  !(submitting || code.length !== 6) && {
                    opacity: 0.88,
                    transform: [{ scale: 0.98 }],
                  },
                (submitting || code.length !== 6) && { opacity: 0.55 },
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {submitting
                  ? t('profile.security.mfaResume.verifying')
                  : t('profile.security.mfaResume.confirm')}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 18,
    gap: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  error: { fontSize: 12, fontWeight: '700', color: colors.danger },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  codeInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 11,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 6,
    color: colors.textPrimary,
  },
  inputError: {
    borderColor: colors.danger,
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
});