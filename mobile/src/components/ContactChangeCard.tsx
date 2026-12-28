import { useState } from 'react';
import {
  Alert,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
} from 'lucide-react-native';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useInputShake } from '../hooks/useInputShake';
import { colors } from '../theme/colors';
import type { User } from '../types';

type ContactChangeType = 'EMAIL' | 'PHONE';

interface ContactChangeRequestResponse {
  requestId: string;
  type: ContactChangeType;
  expiresAt: string;
  devOldCode?: string;
  devNewCode?: string;
}

interface ContactChangeConfirmResponse {
  user: User;
  withdrawalLockedUntil: string;
}

function formatDateTime(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function ContactChangeCard() {
  const { t, i18n } = useTranslation();
  const { user, updateUser } = useAuth();
  const { shakeStyle: step1ShakeStyle, triggerShake: triggerStep1Shake } =
    useInputShake();
  const { shakeStyle: step2ShakeStyle, triggerShake: triggerStep2Shake } =
    useInputShake();

  const [changeType, setChangeType] = useState<ContactChangeType>('EMAIL');
  const [newValue, setNewValue] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [pendingRequest, setPendingRequest] =
    useState<ContactChangeRequestResponse | null>(null);
  const [oldCode, setOldCode] = useState('');
  const [newCode, setNewCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lockUntil = user?.withdrawalLockedUntil ?? null;
  const isWithdrawalLocked = Boolean(
    lockUntil && new Date(lockUntil).getTime() > nowMs
  );

  function extractError(err: unknown): string {
    if (axios.isAxiosError(err)) {
      const code = err.response?.data?.code as string | undefined;
      if (code) {
        return t(`profile.errors.${code}`, t('profile.errors.GENERIC'));
      }
      if (typeof err.response?.data?.message === 'string') {
        return err.response.data.message;
      }
    }
    return t('profile.errors.GENERIC');
  }

  function handleSwitchType(nextType: ContactChangeType) {
    if (pendingRequest) return;
    setChangeType(nextType);
    setNewValue('');
    setError(null);
    setNotice(null);
  }

  function handleCancelPending() {
    setPendingRequest(null);
    setOldCode('');
    setNewCode('');
    setError(null);
  }

  async function handleRequestChange() {
    const trimmed = newValue.trim();
    if (!trimmed || !currentPassword) {
      setError(t('profile.errors.VALIDATION_ERROR'));
      triggerStep1Shake();
      return;
    }

    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data } = await api.post<ContactChangeRequestResponse>(
        '/profile/security/contact-change/request',
        {
          type: changeType,
          newValue: trimmed,
          currentPassword,
        }
      );
      setPendingRequest(data);
      setCurrentPassword('');
      setOldCode('');
      setNewCode('');
    } catch (err) {
      setError(extractError(err));
      triggerStep1Shake();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmChange() {
    if (!pendingRequest || oldCode.length !== 6 || newCode.length !== 6) {
      setError(t('profile.errors.VALIDATION_ERROR'));
      triggerStep2Shake();
      return;
    }

    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data } = await api.post<ContactChangeConfirmResponse>(
        '/profile/security/contact-change/confirm',
        {
          requestId: pendingRequest.requestId,
          oldCode: oldCode.trim(),
          newCode: newCode.trim(),
        }
      );
      const changedType = pendingRequest.type;
      setNowMs(Date.now());
      updateUser(data.user);
      setPendingRequest(null);
      setNewValue('');
      setOldCode('');
      setNewCode('');
      const successMsg =
        changedType === 'EMAIL'
          ? t('profile.security.contactChange.successEmail')
          : t('profile.security.contactChange.successPhone');
      setNotice(successMsg);
      Alert.alert('HTEasy', successMsg);
    } catch (err) {
      setError(extractError(err));
      triggerStep2Shake();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Lock size={17} color={colors.brandPrimary} />
          <Text style={styles.sectionTitle}>
            {t('profile.security.contactChange.title')}
          </Text>
        </View>
        <View style={styles.stepBadge}>
          <Text style={styles.stepBadgeText}>
            {t('profile.security.contactChange.stepProgress', {
              current: pendingRequest ? 2 : 1,
              total: 2,
            })}
          </Text>
        </View>
      </View>

      <Text style={styles.mutedText}>
        {t('profile.security.contactChange.subtitle')}
      </Text>

      {/* Valores atuais visíveis na linha */}
      <View style={styles.currentBox}>
        <View style={styles.currentItem}>
          <Mail size={14} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.currentLabel}>
              {t('profile.security.contactChange.currentEmail')}
            </Text>
            <Text style={styles.currentValue} numberOfLines={1}>
              {user?.email || t('profile.security.contactChange.notSet')}
            </Text>
          </View>
        </View>

        <View style={[styles.currentItem, styles.currentDivider]}>
          <Phone size={14} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.currentLabel}>
              {t('profile.security.contactChange.currentPhone')}
            </Text>
            <Text style={styles.currentValue} numberOfLines={1}>
              {user?.phone || t('profile.security.contactChange.notSet')}
            </Text>
          </View>
        </View>
      </View>

      {isWithdrawalLocked && lockUntil && (
        <View style={styles.lockBanner}>
          <Clock size={15} color="#b45309" />
          <View style={{ flex: 1 }}>
            <Text style={styles.lockTitle}>
              {t('profile.security.contactChange.withdrawalLockTitle')}
            </Text>
            <Text style={styles.lockDesc}>
              {t('profile.security.contactChange.withdrawalLockDesc', {
                date: formatDateTime(lockUntil, i18n.language),
              })}
            </Text>
          </View>
        </View>
      )}

      {notice && (
        <View style={styles.successBox}>
          <CheckCircle2 size={15} color="#15803d" />
          <Text style={styles.successText}>{notice}</Text>
        </View>
      )}

      {error && (
        <View style={styles.errorBox}>
          <ShieldAlert size={15} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <View style={styles.tabRow}>
        <Pressable
          disabled={Boolean(pendingRequest)}
          onPress={() => handleSwitchType('EMAIL')}
          style={[
            styles.tabBtn,
            changeType === 'EMAIL' && styles.tabBtnActive,
            pendingRequest && { opacity: 0.6 },
          ]}
        >
          <Mail
            size={14}
            color={changeType === 'EMAIL' ? '#ffffff' : colors.textPrimary}
          />
          <Text
            style={[
              styles.tabBtnText,
              changeType === 'EMAIL' && styles.tabBtnTextActive,
            ]}
          >
            {t('profile.security.contactChange.tabEmail')}
          </Text>
        </Pressable>

        <Pressable
          disabled={Boolean(pendingRequest)}
          onPress={() => handleSwitchType('PHONE')}
          style={[
            styles.tabBtn,
            changeType === 'PHONE' && styles.tabBtnActive,
            pendingRequest && { opacity: 0.6 },
          ]}
        >
          <Phone
            size={14}
            color={changeType === 'PHONE' ? '#ffffff' : colors.textPrimary}
          />
          <Text
            style={[
              styles.tabBtnText,
              changeType === 'PHONE' && styles.tabBtnTextActive,
            ]}
          >
            {t('profile.security.contactChange.tabPhone')}
          </Text>
        </Pressable>
      </View>

      {!pendingRequest ? (
        <Animated.View style={[styles.formGap, step1ShakeStyle]}>
          {changeType === 'PHONE' && (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>
                {t('profile.security.contactChange.phoneProdNote')}
              </Text>
            </View>
          )}

          <Text style={styles.fieldLabel}>
            {changeType === 'EMAIL'
              ? t('profile.security.contactChange.newEmailLabel')
              : t('profile.security.contactChange.newPhoneLabel')}
          </Text>
          <TextInput
            value={newValue}
            onChangeText={(v) => {
              setNewValue(v);
              if (error) setError(null);
            }}
            autoCapitalize="none"
            keyboardType={
              changeType === 'EMAIL' ? 'email-address' : 'phone-pad'
            }
            placeholder={
              changeType === 'EMAIL'
                ? t('profile.security.contactChange.newEmailPlaceholder')
                : t('profile.security.contactChange.newPhonePlaceholder')
            }
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>
            {t('profile.security.contactChange.currentPasswordLabel')}
          </Text>
          <View
            style={[
              styles.pwdWrap,
              error ? { borderColor: colors.danger } : null,
            ]}
          >
            <TextInput
              value={currentPassword}
              onChangeText={(v) => {
                setCurrentPassword(v);
                if (error) setError(null);
              }}
              secureTextEntry={!showPassword}
              placeholder={t('profile.security.currentPassword')}
              placeholderTextColor={colors.textMuted}
              style={styles.pwdInput}
            />
            <Pressable
              onPress={() => setShowPassword((prev) => !prev)}
              style={styles.eyeBtn}
            >
              {showPassword ? (
                <EyeOff size={17} color={colors.textMuted} />
              ) : (
                <Eye size={17} color={colors.textMuted} />
              )}
            </Pressable>
          </View>

          <Pressable
            disabled={busy}
            onPress={handleRequestChange}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed &&
                !busy && { opacity: 0.88, transform: [{ scale: 0.98 }] },
              busy && { opacity: 0.6 },
            ]}
          >
            <Text style={styles.primaryBtnText}>
              {busy
                ? t('profile.security.contactChange.requesting')
                : t('profile.security.contactChange.requestButton')}
            </Text>
          </Pressable>
        </Animated.View>
      ) : (
        <Animated.View style={[styles.formGap, step2ShakeStyle]}>
          <Text style={styles.mutedText}>
            {t('profile.security.contactChange.codesSentHint')}
          </Text>

          {(pendingRequest.devOldCode || pendingRequest.devNewCode) && (
            <View style={styles.lockBanner}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.lockTitle}>
                  {t('profile.security.contactChange.devCodesTitle')}
                </Text>
                {pendingRequest.devOldCode && (
                  <Text style={styles.devCodeLine}>
                    {t('profile.security.contactChange.devOldCode')}:{' '}
                    {pendingRequest.devOldCode}
                  </Text>
                )}
                {pendingRequest.devNewCode && (
                  <Text style={styles.devCodeLine}>
                    {t('profile.security.contactChange.devNewCode')}:{' '}
                    {pendingRequest.devNewCode}
                  </Text>
                )}
              </View>
            </View>
          )}

          <Text style={styles.fieldLabel}>
            {t('profile.security.contactChange.oldCodeLabel')}
          </Text>
          <TextInput
            value={oldCode}
            onChangeText={(txt) => {
              setOldCode(txt.replace(/\D/g, '').slice(0, 6));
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
              error ? { borderColor: colors.danger } : null,
            ]}
          />

          <Text style={styles.fieldLabel}>
            {pendingRequest.type === 'EMAIL'
              ? t('profile.security.contactChange.newCodeEmailLabel')
              : t('profile.security.contactChange.newCodePhoneLabel')}
          </Text>
          <TextInput
            value={newCode}
            onChangeText={(txt) => {
              setNewCode(txt.replace(/\D/g, '').slice(0, 6));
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
              error ? { borderColor: colors.danger } : null,
            ]}
          />

          <View style={styles.confirmActions}>
            <Pressable
              disabled={busy}
              onPress={handleCancelPending}
              style={({ pressed }) => [
                styles.outlineBtn,
                pressed && !busy && { opacity: 0.85 },
              ]}
            >
              <Text style={styles.outlineBtnText}>
                {t('profile.security.contactChange.cancelButton')}
              </Text>
            </Pressable>

            <Pressable
              disabled={busy || oldCode.length !== 6 || newCode.length !== 6}
              onPress={handleConfirmChange}
              style={({ pressed }) => [
                styles.primaryBtn,
                { flex: 1 },
                pressed &&
                  !(busy || oldCode.length !== 6 || newCode.length !== 6) && {
                    opacity: 0.88,
                    transform: [{ scale: 0.98 }],
                  },
                (busy || oldCode.length !== 6 || newCode.length !== 6) && {
                  opacity: 0.6,
                },
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {busy
                  ? t('profile.security.contactChange.confirming')
                  : t('profile.security.contactChange.confirmButton')}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  stepBadge: {
    backgroundColor: '#f3f4f6',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  stepBadgeText: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  mutedText: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  currentBox: {
    backgroundColor: '#f9fafb',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 8,
  },
  currentItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  currentDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  currentLabel: { fontSize: 11, color: colors.textMuted },
  currentValue: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 6,
    padding: 10,
  },
  lockTitle: { fontSize: 12, fontWeight: '800', color: '#92400e' },
  lockDesc: { fontSize: 12, color: '#92400e', marginTop: 2, lineHeight: 16 },
  devCodeLine: { fontSize: 12, fontWeight: '700', color: '#78350f' },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f0fdf4',
    borderRadius: 6,
    padding: 10,
  },
  successText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#166534' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.dangerBg,
    borderRadius: 6,
    padding: 10,
  },
  errorText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.danger },
  infoBox: {
    backgroundColor: '#eff6ff',
    borderRadius: 6,
    padding: 10,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  infoText: { fontSize: 12, color: '#1e3a8a', lineHeight: 16 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 9,
    backgroundColor: colors.surface,
  },
  tabBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  tabBtnText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  tabBtnTextActive: { color: '#ffffff' },
  formGap: { gap: 8 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  pwdWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    backgroundColor: colors.surface,
  },
  pwdInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  eyeBtn: { paddingHorizontal: 12, paddingVertical: 10 },
  codeInput: {
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 6,
  },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
});
