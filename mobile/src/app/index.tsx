import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import {
  changeAppLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '../i18n';
import { useCurrency } from '../contexts/CurrencyContext';
import { formatCurrency, formatPrice } from '../lib/formatPrice';
import { colors } from '../theme/colors';
import type { Product } from '../types';

export default function BootstrapScreen() {
  const { t, i18n } = useTranslation();
  const { htgRate } = useCurrency();
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [products, setProducts] = useState<Product[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  async function checkConnection() {
    setStatus('loading');
    setErrorMsg('');
    try {
      const res = await api.get<{ products: Product[] }>('/products', {
        params: { limit: 4 },
      });
      setProducts(res.data.products || []);
      setStatus('ok');
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach HTEasy API'
      );
    }
  }

  useEffect(() => {
    checkConnection();
  }, []);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
    >
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>{t('home.heroTitle')}</Text>
        <Text style={styles.heroSubtitle}>{t('home.heroSubtitle')}</Text>
        <Text style={styles.rateText}>1 USD = {htgRate} HTG</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Lang / Language</Text>
        <View style={styles.langRow}>
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = i18n.language === lang.code;
            return (
              <Pressable
                key={lang.code}
                onPress={() =>
                  changeAppLanguage(lang.code as SupportedLanguage)
                }
                style={[styles.langBtn, active && styles.langBtnActive]}
              >
                <Text
                  style={[
                    styles.langBtnText,
                    active && styles.langBtnTextActive,
                  ]}
                >
                  {lang.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('home.latestProducts')}</Text>
        {status === 'loading' && (
          <View style={styles.centerRow}>
            <ActivityIndicator color={colors.brandPrimary} />
            <Text style={styles.mutedText}>{t('catalog.loading')}</Text>
          </View>
        )}

        {status === 'error' && (
          <View>
            <Text style={styles.errorText}>{errorMsg}</Text>
            <Pressable style={styles.retryBtn} onPress={checkConnection}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        )}

        {status === 'ok' &&
          products.map((item) => (
            <View key={item.id} style={styles.productRow}>
              <Text style={styles.productTitle} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={styles.productPrice}>
                {formatPrice(item.priceCents)} |{' '}
                {formatCurrency(Math.round(item.priceCents * htgRate), 'HTG')}
              </Text>
            </View>
          ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 16, gap: 16 },
  hero: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 10,
    padding: 18,
    gap: 8,
  },
  heroTitle: { color: '#ffffff', fontSize: 22, fontWeight: '800' },
  heroSubtitle: { color: '#dbeafe', fontSize: 14, lineHeight: 20 },
  rateText: {
    color: colors.brandHighlight,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  langRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  langBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  langBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  langBtnText: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  langBtnTextActive: { color: '#ffffff' },
  centerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mutedText: { fontSize: 13, color: colors.textMuted },
  errorText: { fontSize: 13, color: colors.danger, marginBottom: 10 },
  retryBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  productRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    gap: 2,
  },
  productTitle: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  productPrice: { fontSize: 13, fontWeight: '700', color: colors.brandPrimary },
});