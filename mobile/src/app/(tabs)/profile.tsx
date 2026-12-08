import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ChevronRight,
  CreditCard,
  LogOut,
  MapPin,
  Shield,
  Store,
  User as UserIcon,
  UserPen,
} from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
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

const CURRENCY_OPTIONS: Array<{ mode: DisplayCurrencyMode; label: string }> = [
  { mode: 'BOTH', label: 'USD + HTG' },
  { mode: 'USD', label: 'USD ($)' },
  { mode: 'HTG', label: 'HTG' },
];

export default function ProfileTabScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { mode, setMode, htgRate } = useCurrency();

  const isSeller = user && (user.role === 'SELLER' || user.role === 'ADMIN');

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
                  <Image
                    source={{ uri: user.avatarUrl }}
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

          {/* Menu da conta */}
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
              <Text style={styles.menuLabel}>
                {t('cart.manageAddresses')}
              </Text>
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

      {/* Idioma */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Lang / Language</Text>
        <View style={styles.rowWrap}>
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = i18n.language === lang.code;
            return (
              <Pressable
                key={lang.code}
                onPress={() =>
                  changeAppLanguage(lang.code as SupportedLanguage)
                }
                style={[styles.optionBtn, active && styles.optionBtnActive]}
              >
                <Text
                  style={[
                    styles.optionText,
                    active && styles.optionTextActive,
                  ]}
                >
                  {lang.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Moeda */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          USD / HTG (1 USD = {htgRate} HTG)
        </Text>
        <View style={styles.rowWrap}>
          {CURRENCY_OPTIONS.map((opt) => {
            const active = mode === opt.mode;
            return (
              <Pressable
                key={opt.mode}
                onPress={() => setMode(opt.mode)}
                style={[styles.optionBtn, active && styles.optionBtnActive]}
              >
                <Text
                  style={[
                    styles.optionText,
                    active && styles.optionTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {user && (
        <Pressable onPress={logout} style={styles.logoutBtn}>
          <LogOut size={16} color={colors.danger} />
          <Text style={styles.logoutText}>{t('header.signOut')}</Text>
        </Pressable>
      )}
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
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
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
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  optionText: { fontSize: 12, fontWeight: '600', color: colors.textPrimary },
  optionTextActive: { color: '#ffffff' },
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
});