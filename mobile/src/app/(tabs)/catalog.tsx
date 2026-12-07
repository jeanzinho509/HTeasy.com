import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react-native';
import { api } from '../../lib/api';
import { ProductCard } from '../../components/ProductCard';
import { colors } from '../../theme/colors';
import type { Category, Product } from '../../types';

type SortOption = 'newest' | 'price_asc' | 'price_desc';

export default function CatalogScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ q?: string; category?: string }>();

  const [searchInput, setSearchInput] = useState(params.q || '');
  const [appliedQuery, setAppliedQuery] = useState(params.q || '');
  const [selectedCategory, setSelectedCategory] = useState(
    params.category || ''
  );
  const [sort, setSort] = useState<SortOption>('newest');

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (typeof params.q === 'string') {
      setSearchInput(params.q);
      setAppliedQuery(params.q);
    }
    if (typeof params.category === 'string') {
      setSelectedCategory(params.category);
    }
  }, [params.q, params.category]);

  useEffect(() => {
    api
      .get<{ categories: Category[] }>('/categories')
      .then((res) => setCategories(res.data.categories || []))
      .catch(() => {});
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ products: Product[] }>('/products', {
        params: {
          q: appliedQuery || undefined,
          category: selectedCategory || undefined,
          sort,
          limit: 30,
        },
      });
      setProducts(data.products || []);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [appliedQuery, selectedCategory, sort]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  function clearFilters() {
    setSearchInput('');
    setAppliedQuery('');
    setSelectedCategory('');
    setSort('newest');
  }

  return (
    <View style={styles.screen}>
      {/* Barra de busca e filtros */}
      <View style={styles.filtersBox}>
        <View style={styles.searchBar}>
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            onSubmitEditing={() => setAppliedQuery(searchInput.trim())}
            returnKeyType="search"
            placeholder={t('header.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          <Pressable
            onPress={() => setAppliedQuery(searchInput.trim())}
            style={styles.searchBtn}
          >
            <Search size={18} color={colors.brandPrimary} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <Pressable
            onPress={() => setSelectedCategory('')}
            style={[
              styles.chip,
              selectedCategory === '' && styles.chipActive,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                selectedCategory === '' && styles.chipTextActive,
              ]}
            >
              {t('catalog.allCategories')}
            </Text>
          </Pressable>

          {categories.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCategory(cat.slug)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sortRow}>
          {(
            [
              { key: 'newest', label: t('catalog.sortNewest') },
              { key: 'price_asc', label: t('catalog.sortPriceAsc') },
              { key: 'price_desc', label: t('catalog.sortPriceDesc') },
            ] as Array<{ key: SortOption; label: string }>
          ).map((opt) => {
            const active = sort === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => setSort(opt.key)}
                style={[styles.sortBtn, active && styles.sortBtnActive]}
              >
                <Text
                  style={[
                    styles.sortBtnText,
                    active && styles.sortBtnTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {loading && !refreshing ? (
        <ActivityIndicator
          color={colors.brandPrimary}
          style={{ marginTop: 40 }}
        />
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.columnWrap}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadProducts();
              }}
            />
          }
          ListHeaderComponent={
            <Text style={styles.resultsCount}>
              {t('catalog.resultsCount', { count: products.length })}
            </Text>
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>{t('catalog.emptyTitle')}</Text>
              <Text style={styles.emptyDesc}>{t('catalog.emptyDesc')}</Text>
              <Pressable onPress={clearFilters} style={styles.clearBtn}>
                <Text style={styles.clearBtnText}>
                  {t('catalog.clearFilters')}
                </Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.cardWrap}>
              <ProductCard product={item} />
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  filtersBox: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    padding: 12,
    gap: 10,
  },
  searchBar: {
    flexDirection: 'row',
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  searchInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.textPrimary,
  },
  searchBtn: {
    backgroundColor: colors.brandLight,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  chipRow: { gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  chipTextActive: { color: '#ffffff' },
  sortRow: { flexDirection: 'row', gap: 6 },
  sortBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  sortBtnActive: {
    backgroundColor: colors.brandLight,
    borderColor: colors.brandPrimary,
  },
  sortBtnText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
  sortBtnTextActive: { color: colors.brandPrimary, fontWeight: '700' },
  listContent: { padding: 12, gap: 10, paddingBottom: 24 },
  columnWrap: { gap: 10 },
  cardWrap: { flex: 1, maxWidth: '48.6%' },
  resultsCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 4,
  },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  emptyDesc: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  clearBtn: {
    marginTop: 6,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  clearBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});