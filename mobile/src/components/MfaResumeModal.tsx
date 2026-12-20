import { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import axios from 'axios';
import { LogOut, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../theme/colors';

export function MfaResumeModal() {
  const { user, mfaRequired, mfaFactorId, verifyMfa, logout } = useAuth();

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = Boolean(user && mfaRequired && mfaFactorId);

  async function handleConfirm() {
    if (!mfaFactorId || code.length !== 6) return;
    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(mfaFactorId, code);
      setCode('');
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || 'Kòd 2FA a pa kòrèk.'
          : 'Kòd 2FA a pa kòrèk.'
      );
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
            <Text style={styles.title}>Konfime kòd 2FA</Text>
          </View>

          <Text style={styles.subtitle}>
            Sesyon ou an rete ouvri. Kole kòd 6 chif aplikasyon Authenticator
            ou a pou kontinye.
          </Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TextInput
            value={code}
            onChangeText={(txt) =>
              setCode(txt.replace(/\D/g, '').slice(0, 6))
            }
            keyboardType="number-pad"
            maxLength={6}
            placeholder="000000"
            placeholderTextColor={colors.textMuted}
            style={styles.codeInput}
          />

          <View style={styles.actions}>
            <Pressable onPress={() => logout()} style={styles.outlineBtn}>
              <LogOut size={15} color={colors.textPrimary} />
              <Text style={styles.outlineBtnText}>Dekonekte</Text>
            </Pressable>

            <Pressable
              disabled={submitting || code.length !== 6}
              onPress={handleConfirm}
              style={[
                styles.primaryBtn,
                (submitting || code.length !== 6) && { opacity: 0.55 },
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {submitting ? 'Ap verifye...' : 'Konfime'}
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