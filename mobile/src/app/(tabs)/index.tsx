import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, Search, Tag, Ticket, X } from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/formatPrice';
import { getRecentlyViewed } from '../../lib/recentlyViewed';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { HTEasyLogo } from '../../components/HTEasyLogo';
import { ProductCard } from '../../components/ProductCard';
import { colors } from '../../theme/colors';
import type { Category, Product } from '../../types';

interface ActiveCoupon {
  id: string;
  code: string;
  description: string;
  discountType: 'PERCENTAGE' | 'FIXED_CENTS';
  discountValue: number;
  minOrderCents: number;
  firstOrderOnly: boolean;
  expiresAt?: string | null;
}

export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { htgRate } = useCurrency();
  const { unreadCount, refreshNotifications } = useNotifications();

  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>([]);
  const [activeCoupons, setActiveCoupons] = useState<ActiveCoupon[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCoupons, setShowCoupons] = useState(false);

  const loadHome = useCallback(async () => {
    try {
      const [catRes, prodRes, viewed, couponsRes] = await Promise.all([
        api.get<{ categories: Category[] }>('/categories'),
        api.get<{ products: Product[] }>('/products', {
          params: { limit: 24, sort: 'newest' },
        }),
        getRecentlyViewed(),
        api
          .get<{ coupons: ActiveCoupon[] }>('/coupons/active')
          .catch(() => ({ data: { coupons: [] as ActiveCoupon[] } })),
      ]);

      setCategories(catRes.data.categories || []);
      setProducts(prodRes.data.products || []);
      setRecentlyViewed(viewed);
      setActiveCoupons(couponsRes.data.coupons || []);
    } catch {
      // Mantém os dados atuais caso a rede oscile
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadHome();
      refreshNotifications(true);
    }, [loadHome, refreshNotifications])
  );

  const recommendedProducts = useMemo(() => {
    if (products.length === 0) return [];
    const viewedIds = new Set(recentlyViewed.map((p) => p.id));
    const viewedCategorySlugs = new Set(
      recentlyViewed.map((p) => p.category?.slug).filter(Boolean)
    );

    const sameCategory = products.filter(
      (p) => !viewedIds.has(p.id) && viewedCategorySlugs.has(p.category.slug)
    );
    const others = products.filter(
      (p) => !viewedIds.has(p.id) && !viewedCategorySlugs.has(p.category.slug)
    );

    const merged = [...sameCategory, ...others];
    return (merged.length > 0 ? merged : products).slice(0, 6);
  }, [products, recentlyViewed]);

  function handleSearch() {
    const trimmed = query.trim();
    router.push({
      pathname: '/(tabs)/catalog',
      params: trimmed ? { q: trimmed } : {},
    });
  }

  function handleOpenNotifications() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    router.push('/notifications' as never);
  }

  function handleApplyCouponFromModal(code: string) {
    setShowCoupons(false);
    router.push({
      pathname: '/(tabs)/cart',
      params: { couponCode: code },
    });
  }

  return (
    <View style={styles.screen}>
      {/* Cabeçalho: Logo + HTEasy | Campo de Busca | Sino de Notificações */}
      <View style={[styles.topHeader, { paddingTop: insets.top + 8 }]}>
        <View style={styles.brandRow}>
          <HTEasyLogo size={20} variant="onBlue" />
          <Text style={styles.brandLogo}>HTEasy</Text>
        </View>

        <View style={styles.headerSearch}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
            placeholder={t('header.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            style={styles.headerSearchInput}
          />
          <Pressable onPress={handleSearch} style={styles.headerSearchBtn}>
            <Search size={16} color={colors.brandPrimary} />
          </Pressable>
        </View>

        <Pressable
          onPress={handleOpenNotifications}
          style={styles.bellBtn}
          accessibilityLabel={t('notifications.ariaLabel', {
            defaultValue: 'Notifikasyon yo',
          })}
        >
          <Bell size={20} color="#ffffff" />
          {unreadCount > 0 && (
            <View style={styles.redBellBadge}>
              <Text style={styles.redBellBadgeText}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </Text>
            </View>
          )}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadHome();
              refreshNotifications(true);
            }}
          />
        }
      >
        {/* Categorias: Tudo, Cupons e demais categorias */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catList}
        >
          <Pressable
            onPress={() => router.push('/(tabs)/catalog')}
            style={[styles.catCard, styles.catCardPrimary]}
          >
            <Text style={styles.catNamePrimary}>
              {t('home.allTab', { defaultValue: 'Tout' })}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShowCoupons(true)}
            style={[styles.catCard, styles.catCardCoupon]}
          >
            <Ticket size={14} color={colors.brandSecondary} />
            <Text style={styles.catNameCoupon}>
              {t('home.couponsTab', { defaultValue: 'Koupon' })}
            </Text>
          </Pressable>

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

        {/* Últimos produtos visualizados */}
        {recentlyViewed.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('home.recentlyViewed')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalProducts}
            >
              {recentlyViewed.map((item) => (
                <View key={item.id} style={styles.horizontalCardWrap}>
                  <ProductCard product={item} />
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Produtos que talvez você se interesse */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {t('home.recommendedForYou')}
            </Text>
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
              {recommendedProducts.map((product) => (
                <View key={product.id} style={styles.gridItem}>
                  <ProductCard product={product} />
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Últimos lançamentos */}
        {!loading && products.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                {t('home.latestProducts')}
              </Text>
              <Pressable onPress={() => router.push('/(tabs)/catalog')}>
                <Text style={styles.viewAll}>{t('home.viewAll')}</Text>
              </Pressable>
            </View>

            <View style={styles.grid}>
              {products.slice(0, 6).map((product) => (
                <View key={product.id} style={styles.gridItem}>
                  <ProductCard product={product} />
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Pop-up de Cupons e Ofertas */}
      <Modal
        visible={showCoupons}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCoupons(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {t('coupons.activeCouponsTitle', {
                  defaultValue: t('home.couponsTitle', {
                    defaultValue: 'Koupon aktif yo',
                  }),
                })}
              </Text>
              <Pressable onPress={() => setShowCoupons(false)}>
                <X size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: 380 }}
              contentContainerStyle={{ gap: 10 }}
            >
              {activeCoupons.map((coupon) => {
                const discountLabel =
                  coupon.discountType === 'PERCENTAGE'
                    ? `-${coupon.discountValue}%`
                    : `-${formatPrice(coupon.discountValue)}`;

                return (
                  <View key={coupon.id} style={styles.couponBox}>
                    <View style={styles.couponTopRow}>
                      <View style={styles.couponHeader}>
                        <Tag size={15} color={colors.brandPrimary} />
                        <Text style={styles.couponCode}>{coupon.code}</Text>
                        <View style={styles.discountTag}>
                          <Text style={styles.discountTagText}>
                            {discountLabel}
                          </Text>
                        </View>
                      </View>

                      <Pressable
                        onPress={() => handleApplyCouponFromModal(coupon.code)}
                        style={styles.applyCouponBtn}
                      >
                        <Text style={styles.applyCouponText}>
                          {t('coupons.apply', { defaultValue: 'Aplike' })}
                        </Text>
                      </Pressable>
                    </View>

                    <Text style={styles.couponDesc}>{coupon.description}</Text>

                    {coupon.minOrderCents > 0 && (
                      <Text style={styles.couponHint}>
                        {t('coupons.minOrderHint', {
                          amount: formatPrice(coupon.minOrderCents),
                        })}
                      </Text>
                    )}

                    {coupon.firstOrderOnly && (
                      <Text style={styles.couponHint}>
                        {t('coupons.firstOrderBadge')}
                      </Text>
                    )}
                  </View>
                );
              })}

              {/* Benefícios automáticos do HTEasy */}
              {[
                { code: 'FIRSTFREE', desc: t('home.couponFirstOrder') },
                { code: 'HT50FREE', desc: t('home.couponThreshold') },
                { code: 'PICKUP0', desc: t('home.couponPickup') },
              ].map((perk) => (
                <View key={perk.code} style={styles.perkBox}>
                  <View style={styles.couponHeader}>
                    <Tag size={14} color={colors.success} />
                    <Text style={styles.perkTitle}>{perk.desc}</Text>
                  </View>
                  <Text style={styles.couponActive}>
                    {t('home.couponActive')}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <Pressable
              onPress={() => {
                setShowCoupons(false);
                router.push('/(tabs)/catalog');
              }}
              style={styles.modalCloseBtn}
            >
              <Text style={styles.modalCloseText}>
                {t('home.exploreOffers')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandLogo: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  headerSearch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 6,
    overflow: 'hidden',
    height: 36,
  },
  headerSearchInput: {
    flex: 1,
    paddingHorizontal: 10,
    fontSize: 13,
    color: colors.textPrimary,
  },
  headerSearchBtn: {
    backgroundColor: colors.brandLight,
    height: '100%',
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  bellBtn: {
    position: 'relative',
    padding: 6,
  },
  redBellBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  redBellBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#ffffff',
  },
  container: { padding: 14, gap: 16, paddingBottom: 28 },
  catList: { gap: 8 },
  catCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  catCardPrimary: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  catCardCoupon: {
    backgroundColor: '#fef9c3',
    borderColor: colors.brandHighlight,
  },
  catName: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  catNamePrimary: { fontSize: 13, fontWeight: '800', color: '#ffffff' },
  catNameCoupon: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.brandSecondary,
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
  horizontalProducts: { gap: 10 },
  horizontalCardWrap: { width: 160 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridItem: { width: '48.4%' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 16,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  couponBox: {
    borderWidth: 1,
    borderColor: '#bfdbfe',
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    padding: 12,
    gap: 5,
  },
  couponTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  couponHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  couponCode: { fontSize: 14, fontWeight: '900', color: colors.brandPrimary },
  discountTag: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  discountTagText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  applyCouponBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  applyCouponText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  couponDesc: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  couponHint: { fontSize: 11, color: colors.textSecondary },
  perkBox: {
    borderWidth: 1,
    borderColor: '#bbf7d0',
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 11,
    gap: 4,
  },
  perkTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  couponActive: { fontSize: 11, fontWeight: '700', color: colors.success },
  modalCloseBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalCloseText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
});