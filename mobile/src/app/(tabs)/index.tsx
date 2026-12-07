import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react-native';
import { api } from '../../lib/api';
import {
  useCurrency,
  type DisplayCurrencyMode,
} from '../../contexts/CurrencyContext';
import { ProductCard } from '../../components/ProductCard';
import { colors } from '../../theme/colors';
import type { Category, Product } from '../../types';

const CURRENCY_MODES: Array<{ mode: DisplayCurrencyMode; label: string }> = [
  { mode: 'BOTH', label: 'USD + HTG' },
  { mode: 'USD', label: 'USD' },
  { mode: 'HTG', label: 'HTG' },
];

export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { mode, setMode, htgRate } = useCurrency();

  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadHome = useCallback(async () => {
    try {
      const [catRes, prodRes] = await Promise.all([
        api.get<{ categories: Category[] }>('/categories'),
        api.get<{ products: Product[] }>('/products', {
          params: { limit: 8, sort: 'newest' },
        }),
      ]);
      setCategories(catRes.data.categories || []);
      setProducts(prodRes.data.products || []);
    } catch {
      // Mantém estado anterior
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  function handleSearch() {
    const trimmed = query.trim();
    router.push({
      pathname: '/(tabs)/catalog',
      params: trimmed ? { q: trimmed } : {},
    });
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadHome();
          }}
        />
      }
    >
      {/* Busca */}
      <View style={styles.searchBar}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={handleSearch}
          returnKeyType="search"
          placeholder={t('header.searchPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
        />
        <Pressable onPress={handleSearch} style={styles.searchBtn}>
          <Search size={18} color={colors.brandPrimary} />
        </Pressable>
      </View>

      {/* Banner Principal */}
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>{t('home.heroTitle')}</Text>
        <Text style={styles.heroSubtitle}>{t('home.heroSubtitle')}</Text>
        <View style={styles.heroFooter}>
          <Pressable
            onPress={() => router.push('/(tabs)/catalog')}
            style={styles.heroBtn}
          >
            <Text style={styles.heroBtnText}>{t('home.exploreOffers')}</Text>
          </Pressable>
          <Text style={styles.rateLabel}>1 USD = {htgRate} HTG</Text>
        </View>
      </View>

      {/* Seletor rápido de moeda */}
      <View style={styles.currencyRow}>
        {CURRENCY_MODES.map((item) => {
          const active = mode === item.mode;
          return (
            <Pressable
              key={item.mode}
              onPress={() => setMode(item.mode)}
              style={[
                styles.currencyBtn,
                active && styles.currencyBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.currencyBtnText,
                  active && styles.currencyBtnTextActive,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Categorias */}
      {categories.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {t('home.popularCategories')}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catList}
          >
            {categories.map((cat) => (
              <Pressable
                key={cat.id}
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/catalog',
                    params: { category: cat.slug },
                  })
                }
                style={styles.catCard}
              >
                <Text style={styles.catName}>{cat.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Últimos Produtos */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('home.latestProducts')}</Text>
          <Pressable onPress={() => router.push('/(tabs)/catalog')}>
            <Text style={styles.viewAll}>{t('home.viewAll')}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator
            color={colors.brandPrimary}
            style={{ marginVertical: 24 }}
          />
        ) : (
          <View style={styles.grid}>
            {products.map((product) => (
              <View key={product.id} style={styles.gridItem}>
                <ProductCard product={product} />
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 16, paddingBottom: 28 },
  searchBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  searchInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  searchBtn: {
    backgroundColor: colors.brandLight,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  hero: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 8,
    padding: 16,
    gap: 8,
  },
  heroTitle: { color: '#ffffff', fontSize: 20, fontWeight: '900' },
  heroSubtitle: { color: '#dbeafe', fontSize: 13, lineHeight: 19 },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  heroBtn: {
    backgroundColor: colors.brandHighlight,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  heroBtnText: {
    color: colors.brandSecondary,
    fontSize: 13,
    fontWeight: '800',
  },
  rateLabel: {
    color: colors.brandHighlight,
    fontSize: 12,
    fontWeight: '700',
  },
  currencyRow: { flexDirection: 'row', gap: 8 },
  currencyBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: 'center',
  },
  currencyBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  currencyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  currencyBtnTextActive: { color: '#ffffff' },
  section: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  viewAll: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  catList: { gap: 8 },
  catCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  catName: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridItem: {
    width: '48.4%',
  },
});