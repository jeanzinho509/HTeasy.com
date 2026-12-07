import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Package } from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../theme/colors';

export default function OrdersTabScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();

  if (!user) {
    return (
      <View style={styles.center}>
        <Package size={42} color={colors.brandPrimary} />
        <Text style={styles.title}>{t('orders.loginRequiredTitle')}</Text>
        <Text style={styles.desc}>{t('orders.loginRequiredDesc')}</Text>
        <Pressable
          onPress={() => router.push('/auth/login')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('header.signIn')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.center}>
      <Package size={42} color={colors.brandPrimary} />
      <Text style={styles.title}>{t('orders.title')}</Text>
      <Text style={styles.desc}>{user.email}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  desc: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
});