import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  Check,
  ChevronRight,
  Coins,
  CreditCard,
  Globe,
  LogOut,
  MapPin,
  Shield,
  Store,
  User as UserIcon,
  UserPen,
  X,
} from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
import { VariantImage } from '../../components/VariantImage';
import {
  useCurrency,
  type DisplayCurrencyMode,
} from '../../contexts/CurrencyContext';
import {
  changeAppLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '../../i18n';
import { colors } from '../../theme/colors';

export default function ProfileTabScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { mode, setMode, htgRate } = useCurrency();

  const [langModalOpen, setLangModalOpen] = useState(false);
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);

  const isSeller = user && (user.role === 'SELLER' || user.role === 'ADMIN');
  const currentLangLabel =
    SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language)?.label ||
    'Kreyòl';

  const currencyOptions: Array<{ mode: DisplayCurrencyMode; label: string }> = [
    { mode: 'BOTH', label: t('preferences.currencyBoth') },
    { mode: 'USD', label: t('preferences.currencyUsd') },
    { mode: 'HTG', label: t('preferences.currencyHtg') },
  ];

  const currentCurrencyLabel =
    currencyOptions.find((c) => c.mode === mode)?.label || 'USD + HTG';

  const baseAppVersion = Constants.expoConfig?.version || '1.0.0';
  const configuredEnv = (process.env.EXPO_PUBLIC_APP_ENV || 'beta').trim().toLowerCase();
  const explicitVersionLabel = process.env.EXPO_PUBLIC_APP_VERSION_LABEL?.trim();
  const appVersionLabel = explicitVersionLabel
    ? explicitVersionLabel.startsWith('v')
      ? explicitVersionLabel
      : `v${explicitVersionLabel}`
    : configuredEnv === 'production'
      ? `v${baseAppVersion}`
      : `v${baseAppVersion}-${configuredEnv}`;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
    >
      {!user ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {t('profile.loginRequiredTitle')}
          </Text>
          <Text style={styles.mutedText}>
            {t('profile.loginRequiredDesc')}
          </Text>
          <View style={styles.authBtns}>
            <Pressable
              onPress={() => router.push('/auth/login')}
              style={[styles.btn, styles.btnPrimary]}
            >
              <Text style={styles.btnPrimaryText}>{t('header.signIn')}</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/auth/register')}
              style={[styles.btn, styles.btnOutline]}
            >
              <Text style={styles.btnOutlineText}>
                {t('auth.createAccountLink')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <View style={styles.userRow}>
              <View style={styles.avatar}>
                {user.avatarUrl ? (
                  <VariantImage
                    url={user.avatarUrl}
                    variant="thumb"
                    style={styles.avatarImg}
                  />
                ) : (
                  <UserIcon size={26} color={colors.brandPrimary} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.userName}>
                  {user.preferredName || user.name}
                </Text>
                <Text style={styles.mutedText}>{user.email}</Text>
                <View style={styles.roleTag}>
                  <Text style={styles.roleTagText}>
                    {t(`admin.roles.${user.role}`)}
                  </Text>
                </View>
              </View>
            </View>

            {isSeller && (
              <Pressable
                onPress={() => router.push('/seller')}
                style={styles.sellerNotice}
              >
                <Store size={18} color={colors.brandPrimary} />
                <Text style={[styles.sellerNoticeText, { flex: 1 }]}>
                  {t('seller.title')}
                </Text>
                <ChevronRight size={18} color={colors.brandPrimary} />
              </Pressable>
            )}
          </View>

            {!isSeller && (
          <Pressable
            onPress={() => router.push('/become-seller' as never)}
            style={styles.sellerNotice}
          >
            <Store size={18} color={colors.brandPrimary} />
            <Text style={[styles.sellerNoticeText, { flex: 1 }]}>
              {user.sellerStatus === 'UNDER_REVIEW'
                ? 'Demann vandè an kou verifikasyon'
                : 'Konplete enskripsyon vandè'}
            </Text>
            <ChevronRight size={18} color={colors.brandPrimary} />
          </Pressable>
        )}

          <View style={styles.menuCard}>
            <Pressable
              onPress={() => router.push('/profile/edit')}
              style={styles.menuRow}
            >
              <UserPen size={18} color={colors.brandPrimary} />
              <Text style={styles.menuLabel}>{t('profile.tabs.info')}</Text>
              <ChevronRight size={18} color={colors.textMuted} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/profile/addresses')}
              style={[styles.menuRow, styles.menuBorder]}
            >
              <MapPin size={18} color={colors.brandPrimary} />
              <Text style={styles.menuLabel}>{t('cart.manageAddresses')}</Text>
              <ChevronRight size={18} color={colors.textMuted} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/profile/preferences')}
              style={[styles.menuRow, styles.menuBorder]}
            >
              <CreditCard size={18} color={colors.brandPrimary} />
              <Text style={styles.menuLabel}>{t('profile.tabs.payment')}</Text>
              <ChevronRight size={18} color={colors.textMuted} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/profile/security')}
              style={[styles.menuRow, styles.menuBorder]}
            >
              <Shield size={18} color={colors.brandPrimary} />
              <Text style={styles.menuLabel}>
                {t('profile.tabs.security')} / {t('profile.tabs.privacy')}
              </Text>
              <ChevronRight size={18} color={colors.textMuted} />
            </Pressable>
          </View>
        </>
      )}

      {/* Preferências do App (Idioma e Moeda em Pop-ups) */}
      <View style={styles.menuCard}>
        <Text style={styles.sectionHeader}>
          {t('preferences.appSection')}
        </Text>

        <Pressable
          onPress={() => setLangModalOpen(true)}
          style={[styles.menuRow, styles.menuBorder]}
        >
          <Globe size={18} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.menuLabel}>{t('preferences.languageRow')}</Text>
            <Text style={styles.menuValue}>{currentLangLabel}</Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => setCurrencyModalOpen(true)}
          style={[styles.menuRow, styles.menuBorder]}
        >
          <Coins size={18} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.menuLabel}>{t('preferences.currencyRow')}</Text>
            <Text style={styles.menuValue}>
              {currentCurrencyLabel} (1 USD = {htgRate} HTG)
            </Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      {user && (
        <Pressable onPress={logout} style={styles.logoutBtn}>
          <LogOut size={16} color={colors.danger} />
          <Text style={styles.logoutText}>{t('header.signOut')}</Text>
        </Pressable>
      )}

      <View style={styles.versionFooter}>
        <Text style={styles.versionText}>HTEasy {appVersionLabel}</Text>
      </View>

      {/* Pop-up de Idioma */}
      <Modal
        visible={langModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLangModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {t('preferences.chooseLanguage')}
              </Text>
              <Pressable onPress={() => setLangModalOpen(false)}>
                <X size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            <View style={{ gap: 8 }}>
              {SUPPORTED_LANGUAGES.map((lang) => {
                const active = i18n.language === lang.code;
                return (
                  <Pressable
                    key={lang.code}
                    onPress={async () => {
                      await changeAppLanguage(lang.code as SupportedLanguage);
                      setLangModalOpen(false);
                    }}
                    style={[
                      styles.modalOption,
                      active && styles.modalOptionActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        active && styles.modalOptionTextActive,
                      ]}
                    >
                      {lang.label}
                    </Text>
                    {active && <Check size={18} color={colors.brandPrimary} />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      {/* Pop-up de Moeda */}
      <Modal
        visible={currencyModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCurrencyModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {t('preferences.chooseCurrency')}
              </Text>
              <Pressable onPress={() => setCurrencyModalOpen(false)}>
                <X size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={styles.mutedText}>1 USD = {htgRate} HTG</Text>

            <View style={{ gap: 8 }}>
              {currencyOptions.map((opt) => {
                const active = mode === opt.mode;
                return (
                  <Pressable
                    key={opt.mode}
                    onPress={async () => {
                      await setMode(opt.mode);
                      setCurrencyModalOpen(false);
                    }}
                    style={[
                      styles.modalOption,
                      active && styles.modalOptionActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        active && styles.modalOptionTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {active && <Check size={18} color={colors.brandPrimary} />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 28 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  menuCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#f9fafb',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  menuBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  menuLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  menuValue: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  mutedText: { fontSize: 13, color: colors.textMuted },
  authBtns: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1,
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
  },
  btnPrimary: { backgroundColor: colors.brandPrimary },
  btnPrimaryText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  btnOutline: {
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surface,
  },
  btnOutlineText: {
    color: colors.brandPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 8,
    backgroundColor: colors.brandLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  userName: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  roleTag: {
    alignSelf: 'flex-start',
    marginTop: 4,
    backgroundColor: colors.brandLight,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  roleTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  sellerNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    padding: 10,
  },
  sellerNoticeText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 6,
    paddingVertical: 12,
  },
  logoutText: { color: colors.danger, fontSize: 14, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 16,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modalOptionActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandLight,
  },
  modalOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  modalOptionTextActive: {
    color: colors.brandPrimary,
    fontWeight: '800',
  },
  versionFooter: {
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 4,
  },
  versionText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
});