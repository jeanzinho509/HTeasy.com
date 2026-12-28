import { useEffect, useState } from 'react';
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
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
  Download,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useInputShake } from '../../hooks/useInputShake';
import { ContactChangeCard } from '../../components/ContactChangeCard';
import { colors } from '../../theme/colors';
import type { User } from '../../types';

export default function SecurityPrivacyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, updateUser, logout } = useAuth();
  const { shakeStyle: pwdShakeStyle, triggerShake: triggerPwdShake } =
    useInputShake();

  const [locationPermission, setLocationPermission] = useState(
    Boolean(user?.locationPermission)
  );
  const [cookieAnalytics, setCookieAnalytics] = useState(
    user?.cookieAnalytics ?? true
  );
  const [cookieMarketing, setCookieMarketing] = useState(
    user?.cookieMarketing ?? false
  );
  const [marketingEmailsEnabled, setMarketingEmailsEnabled] = useState(
    user?.marketingEmailsEnabled ?? true
  );
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ user: User }>('/profile')
      .then((res) => {
        updateUser(res.data.user);
        setLocationPermission(Boolean(res.data.user.locationPermission));
        setCookieAnalytics(res.data.user.cookieAnalytics ?? true);
        setCookieMarketing(res.data.user.cookieMarketing ?? false);
        setMarketingEmailsEnabled(
          res.data.user.marketingEmailsEnabled ?? true
        );
      })
      .catch(() => {});
  }, [updateUser]);

  const [exporting, setExporting] = useState(false);
  const [deactivatePassword, setDeactivatePassword] = useState('');
  const [deactivating, setDeactivating] = useState(false);

  async function toggleLocationPermission(value: boolean) {
    const previous = locationPermission;
    setLocationPermission(value);

    try {
      const { data } = await api.patch<{ user: User }>('/profile/security', {
        locationPermission: value,
      });
      updateUser(data.user);
    } catch {
      setLocationPermission(previous);
      Alert.alert('HTEasy', t('profile.errors.GENERIC'));
    }
  }

  async function handleChangePassword() {
    setPwdError(null);
    if (!currentPassword || newPassword.length < 8) {
      setPwdError(t('profile.errors.VALIDATION_ERROR'));
      triggerPwdShake();
      return;
    }

    setChangingPwd(true);
    try {
      await api.post('/profile/security/password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      Alert.alert('HTEasy', t('profile.security.passwordUpdated'));
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      const msg = code
        ? t(`profile.errors.${code}`, t('profile.errors.GENERIC'))
        : t('profile.errors.GENERIC');
      setPwdError(msg);
      triggerPwdShake();
      Alert.alert('HTEasy', msg);
    } finally {
      setChangingPwd(false);
    }
  }

  async function handleSavePrivacy() {
    if (savingPrivacy) return;
    setSavingPrivacy(true);
    try {
      const { data } = await api.patch<{ user: User }>('/profile/privacy', {
        cookieAnalytics,
        cookieMarketing,
        marketingEmailsEnabled,
      });
      updateUser(data.user);
      setCookieAnalytics(data.user.cookieAnalytics ?? cookieAnalytics);
      setCookieMarketing(data.user.cookieMarketing ?? cookieMarketing);
      setMarketingEmailsEnabled(
        data.user.marketingEmailsEnabled ?? marketingEmailsEnabled
      );
      Alert.alert('HTEasy', t('profile.savedNotice'));
    } catch {
      Alert.alert('HTEasy', t('profile.errors.GENERIC'));
    } finally {
      setSavingPrivacy(false);
    }
  }

  async function handleExportData() {
    setExporting(true);
    try {
      const { data } = await api.get<{ report: unknown }>(
        '/profile/privacy/export'
      );
      await Share.share({
        message: JSON.stringify(data.report, null, 2),
      });
    } catch {
      Alert.alert('HTEasy', t('profile.errors.GENERIC'));
    } finally {
      setExporting(false);
    }
  }

  function handleDeactivateAccount() {
    if (!deactivatePassword.trim()) {
      Alert.alert('HTEasy', t('profile.privacy.confirmPasswordLabel'));
      return;
    }

    Alert.alert('HTEasy', t('profile.privacy.dangerDesc'), [
      { text: t('profile.addresses.form.cancel'), style: 'cancel' },
      {
        text: t('profile.privacy.deactivateButton'),
        style: 'destructive',
        onPress: async () => {
          setDeactivating(true);
          try {
            await api.post('/profile/privacy/deactivate', {
              password: deactivatePassword,
            });
            await logout();
            router.replace('/');
          } catch (err) {
            const code = axios.isAxiosError(err)
              ? (err.response?.data?.code as string | undefined)
              : undefined;
            Alert.alert(
              'HTEasy',
              code
                ? t(`profile.errors.${code}`, t('profile.errors.GENERIC'))
                : t('profile.errors.GENERIC')
            );
          } finally {
            setDeactivating(false);
          }
        },
      },
    ]);
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: `${t('profile.tabs.security')} / ${t('profile.tabs.privacy')}`,
        }}
      />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          {/* Permissões e status de 2FA */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {t('profile.security.permissionsTitle')}
            </Text>

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {t('profile.security.locationTitle')}
                </Text>
                <Text style={styles.mutedText}>
                  {t('profile.security.locationDesc')}
                </Text>
              </View>
              <Switch
                value={locationPermission}
                onValueChange={toggleLocationPermission}
                trackColor={{ false: '#d1d5db', true: colors.brandLight }}
                thumbColor={
                  locationPermission ? colors.brandPrimary : '#f3f4f6'
                }
              />
            </View>

            <View style={[styles.switchRow, styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {t('profile.security.twoFactorTitle')}
                </Text>
                <Text style={styles.mutedText}>
                  {t('profile.security.twoFactorDesc')}
                </Text>
              </View>
              <View style={styles.statusBadge}>
                <ShieldCheck size={14} color={colors.brandPrimary} />
                <Text style={styles.statusBadgeText}>
                  {user?.twoFactorEnabled ? 'ON' : 'OFF'}
                </Text>
              </View>
            </View>
          </View>

          {/* Troca protegida de E-mail e Telefone */}
          <ContactChangeCard />

          {/* Trocar Senha */}
          <View style={styles.card}>
            <View style={styles.rowHeader}>
              <Text style={styles.sectionTitle}>
                {t('profile.security.passwordTitle')}
              </Text>
              <Pressable
                onPress={() => setShowPasswords((p) => !p)}
                accessibilityLabel={
                  showPasswords
                    ? t('auth.hidePassword')
                    : t('auth.showPassword')
                }
              >
                {showPasswords ? (
                  <EyeOff size={18} color={colors.textMuted} />
                ) : (
                  <Eye size={18} color={colors.textMuted} />
                )}
              </Pressable>
            </View>

            {pwdError ? (
              <View style={styles.inlineErrorBox}>
                <Text style={styles.inlineErrorText}>{pwdError}</Text>
              </View>
            ) : null}

            <Animated.View style={[{ gap: 10 }, pwdShakeStyle]}>
              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.security.currentPassword')}
                </Text>
                <TextInput
                  value={currentPassword}
                  onChangeText={(v) => {
                    setCurrentPassword(v);
                    if (pwdError) setPwdError(null);
                  }}
                  secureTextEntry={!showPasswords}
                  placeholder={t('profile.security.currentPassword')}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, pwdError ? styles.inputError : null]}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.security.newPassword')}
                </Text>
                <TextInput
                  value={newPassword}
                  onChangeText={(v) => {
                    setNewPassword(v);
                    if (pwdError) setPwdError(null);
                  }}
                  secureTextEntry={!showPasswords}
                  placeholder={t('profile.security.newPassword')}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, pwdError ? styles.inputError : null]}
                />
                <Text style={styles.mutedText}>
                  {t('auth.passwordRulesHint')}
                </Text>
              </View>
            </Animated.View>

            <Pressable
              disabled={changingPwd}
              onPress={handleChangePassword}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && !changingPwd && { opacity: 0.88, transform: [{ scale: 0.98 }] },
                changingPwd && { opacity: 0.6 },
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {changingPwd
                  ? t('profile.info.saving')
                  : t('profile.security.changePasswordButton')}
              </Text>
            </Pressable>
          </View>

          {/* Preferências de E-mails Promocionais (separado de Cookies) */}
          <View style={styles.card}>
            <View style={styles.titleIconRow}>
              <Mail size={16} color={colors.brandPrimary} />
              <Text style={styles.sectionTitle}>
                {t('profile.privacy.emailsSectionTitle')}
              </Text>
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle}>
                  {t('profile.privacy.marketingEmailsTitle')}
                </Text>
                <Text style={styles.mutedText}>
                  {t('profile.privacy.marketingEmailsDesc')}
                </Text>
                <Text style={styles.statusValueText}>
                  {marketingEmailsEnabled
                    ? t('profile.privacy.statusEnabled')
                    : t('profile.privacy.statusDisabled')}
                </Text>
              </View>
              <Switch
                value={marketingEmailsEnabled}
                onValueChange={setMarketingEmailsEnabled}
                trackColor={{ false: '#d1d5db', true: colors.brandLight }}
                thumbColor={
                  marketingEmailsEnabled ? colors.brandPrimary : '#f3f4f6'
                }
              />
            </View>

            <View style={styles.infoNoteBox}>
              <Text style={styles.infoNoteText}>
                {t('profile.privacy.marketingEmailsCriticalNote')}
              </Text>
            </View>

            <Pressable
              disabled={savingPrivacy}
              onPress={handleSavePrivacy}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && !savingPrivacy && { opacity: 0.88, transform: [{ scale: 0.98 }] },
                savingPrivacy && { opacity: 0.6 },
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {savingPrivacy
                  ? t('profile.info.saving')
                  : t('profile.privacy.savePreferences')}
              </Text>
            </Pressable>
          </View>

          {/* Cookies e Exportação */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {t('profile.privacy.cookiesTitle')}
            </Text>

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {t('profile.privacy.analyticsTitle')}
                </Text>
                <Text style={styles.mutedText}>
                  {t('profile.privacy.analyticsDesc')}
                </Text>
              </View>
              <Switch
                value={cookieAnalytics}
                onValueChange={setCookieAnalytics}
                trackColor={{ false: '#d1d5db', true: colors.brandLight }}
                thumbColor={cookieAnalytics ? colors.brandPrimary : '#f3f4f6'}
              />
            </View>

            <View style={[styles.switchRow, styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {t('profile.privacy.marketingTitle')}
                </Text>
                <Text style={styles.mutedText}>
                  {t('profile.privacy.marketingDesc')}
                </Text>
              </View>
              <Switch
                value={cookieMarketing}
                onValueChange={setCookieMarketing}
                trackColor={{ false: '#d1d5db', true: colors.brandLight }}
                thumbColor={cookieMarketing ? colors.brandPrimary : '#f3f4f6'}
              />
            </View>

            <Pressable
              disabled={savingPrivacy}
              onPress={handleSavePrivacy}
              style={({ pressed }) => [
                styles.outlineBtn,
                pressed && !savingPrivacy && { opacity: 0.85 },
                savingPrivacy && { opacity: 0.6 },
              ]}
            >
              <Text style={styles.outlineBtnText}>
                {savingPrivacy
                  ? t('profile.info.saving')
                  : t('profile.privacy.saveCookies')}
              </Text>
            </Pressable>

            <View style={styles.rowBorder}>
              <Text style={[styles.rowTitle, { marginTop: 10 }]}>
                {t('profile.privacy.reportTitle')}
              </Text>
              <Text style={[styles.mutedText, { marginTop: 2 }]}>
                {t('profile.privacy.reportDesc')}
              </Text>
              <Pressable
                disabled={exporting}
                onPress={handleExportData}
                style={[styles.outlineBtn, { marginTop: 10 }]}
              >
                <Download size={15} color={colors.brandPrimary} />
                <Text style={styles.outlineBtnText}>
                  {exporting
                    ? t('profile.privacy.exporting')
                    : t('profile.privacy.exportButton')}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Zona de perigo (Exigência Apple App Store) */}
          <View style={styles.dangerCard}>
            <Text style={styles.dangerTitle}>
              {t('profile.privacy.dangerTitle')}
            </Text>
            <Text style={styles.mutedText}>
              {t('profile.privacy.dangerDesc')}
            </Text>

            <View style={styles.field}>
              <Text style={styles.label}>
                {t('profile.privacy.confirmPasswordLabel')}
              </Text>
              <TextInput
                value={deactivatePassword}
                onChangeText={setDeactivatePassword}
                secureTextEntry
                placeholder={t('profile.privacy.confirmPasswordLabel')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <Pressable
              disabled={deactivating}
              onPress={handleDeactivateAccount}
              style={({ pressed }) => [
                styles.dangerBtn,
                pressed && !deactivating && { opacity: 0.88, transform: [{ scale: 0.98 }] },
                deactivating && { opacity: 0.6 },
              ]}
            >
              <Trash2 size={15} color="#ffffff" />
              <Text style={styles.dangerBtnText}>
                {deactivating
                  ? t('profile.privacy.deactivating')
                  : t('profile.privacy.deactivateButton')}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 32 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 10,
  },
  dangerCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
    padding: 15,
    gap: 10,
  },
  titleIconRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  dangerTitle: { fontSize: 15, fontWeight: '800', color: colors.danger },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  rowTitle: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  mutedText: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  statusValueText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.brandPrimary,
    marginTop: 2,
  },
  infoNoteBox: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#dbeafe',
    borderRadius: 6,
    padding: 10,
  },
  infoNoteText: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  inlineErrorBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: 6,
    padding: 10,
  },
  inlineErrorText: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  inputError: {
    borderColor: colors.danger,
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 10,
  },
  outlineBtnText: {
    color: colors.brandPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.danger,
    borderRadius: 6,
    paddingVertical: 12,
  },
  dangerBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
});