import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ShoppingCart } from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { PriceDisplay } from '../../components/PriceDisplay';
import { colors } from '../../theme/colors';

export default function CartTabScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const { cart } = useCart();

  if (!user) {
    return (
      <View style={styles.center}>
        <ShoppingCart size={42} color={colors.brandPrimary} />
        <Text style={styles.title}>{t('cart.loginRequiredTitle')}</Text>
        <Text style={styles.desc}>{t('cart.loginRequiredDesc')}</Text>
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
      <ShoppingCart size={42} color={colors.brandPrimary} />
      <Text style={styles.title}>
        {t('cart.itemsLabel', { count: cart.itemCount })}
      </Text>
      {cart.itemCount > 0 ? (
        <PriceDisplay priceCents={cart.totalCents} size="lg" />
      ) : (
        <Text style={styles.desc}>{t('cart.emptyDesc')}</Text>
      )}
      <Pressable
        onPress={() => router.push('/(tabs)/catalog')}
        style={styles.primaryBtn}
      >
        <Text style={styles.primaryBtnText}>{t('cart.browseCatalog')}</Text>
      </Pressable>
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