import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  BadgeCheck,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  ShoppingCart,
  Star,
  Trash2,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { PriceDisplay } from '../../components/PriceDisplay';
import { colors } from '../../theme/colors';
import type {
  Product,
  ProductReview,
  ReviewsResponse,
  ReviewsSummary,
} from '../../types';

const SCREEN_WIDTH = Dimensions.get('window').width;

export default function ProductDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const { addItem } = useCart();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [addedNotice, setAddedNotice] = useState(false);

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [summary, setSummary] = useState<ReviewsSummary>({
    averageRating: 0,
    reviewCount: 0,
    distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
  });
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const loadReviews = useCallback(
    async (productId: string) => {
      try {
        const { data } = await api.get<ReviewsResponse>(
          `/products/${productId}/reviews`
        );
        setReviews(data.reviews || []);
        setSummary(data.summary);
        if (user) {
          const own = data.reviews.find((r) => r.userId === user.id);
          if (own) {
            setRating(own.rating);
            setComment(own.comment || '');
          }
        }
      } catch {
        // Ignora erro de reviews
      }
    },
    [user]
  );

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    api
      .get<{ product: Product }>(`/products/${slug}`)
      .then((res) => {
        setProduct(res.data.product);
        loadReviews(res.data.product.id);
      })
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [slug, loadReviews]);

  async function handleAddToCart() {
    if (!product) return;
    if (!user) {
      router.push('/auth/login');
      return;
    }

    setAdding(true);
    try {
      await addItem(product.id, quantity);
      setAddedNotice(true);
    } catch {
      Alert.alert('HTEasy', t('cart.errors.GENERIC'));
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveReview() {
    if (!product) return;
    setSavingReview(true);
    try {
      await api.post(`/products/${product.id}/reviews`, {
        rating,
        comment: comment.trim() || undefined,
      });
      await loadReviews(product.id);
      Alert.alert('HTEasy', t('reviews.savedNotice'));
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      Alert.alert(
        'HTEasy',
        code
          ? t(`reviews.errors.${code}`, t('reviews.errors.GENERIC'))
          : t('reviews.errors.GENERIC')
      );
    } finally {
      setSavingReview(false);
    }
  }

  function handleDeleteReview(reviewId: string) {
    if (!product) return;
    Alert.alert('HTEasy', t('reviews.confirmDelete'), [
      { text: t('seller.form.cancel'), style: 'cancel' },
      {
        text: t('reviews.deleteButton'),
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/products/${product.id}/reviews/${reviewId}`);
            setRating(5);
            setComment('');
            await loadReviews(product.id);
          } catch {
            Alert.alert('HTEasy', t('reviews.errors.GENERIC'));
          }
        },
      },
    ]);
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={styles.center}>
        <Text style={styles.mutedText}>{t('product.notFound')}</Text>
      </View>
    );
  }

  const isOwnProduct = Boolean(user && user.id === product.seller.id);
  const existingReview = user
    ? reviews.find((r) => r.userId === user.id)
    : undefined;

  return (
    <>
      <Stack.Screen options={{ title: product.title }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.container}
      >
        {/* Galeria de imagens */}
        <View style={styles.galleryBox}>
          {product.images.length > 0 ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
            >
              {product.images.map((img) => (
                <View key={img.id} style={styles.slide}>
                  <Image
                    source={{ uri: img.url }}
                    style={styles.slideImg}
                    resizeMode="contain"
                  />
                </View>
              ))}
            </ScrollView>
          ) : (
            <View style={styles.slide}>
              <Package size={48} color={colors.textMuted} />
            </View>
          )}
        </View>

        {/* Informações principais */}
        <View style={styles.card}>
          <Text style={styles.catLabel}>{product.category.name}</Text>
          <Text style={styles.title}>{product.title}</Text>

          {summary.reviewCount > 0 && (
            <View style={styles.ratingRow}>
              <Star size={15} color="#f59e0b" fill="#f59e0b" />
              <Text style={styles.ratingValue}>
                {summary.averageRating.toFixed(1)}
              </Text>
              <Text style={styles.mutedText}>
                ({t('reviews.count', { count: summary.reviewCount })})
              </Text>
            </View>
          )}

          <PriceDisplay priceCents={product.priceCents} size="lg" />

          <Text style={styles.sellerText}>
            {t('product.soldBy')}:{' '}
            <Text style={{ fontWeight: '700', color: colors.textPrimary }}>
              {product.seller.name}
            </Text>
          </Text>

          <Text
            style={[
              styles.stockText,
              { color: product.stock > 0 ? colors.success : colors.danger },
            ]}
          >
            {product.stock > 0
              ? t('product.inStock', { count: product.stock })
              : t('product.outOfStock')}
          </Text>

          {product.stock > 0 && (
            <View style={styles.buyBox}>
              <View style={styles.qtyRow}>
                <Text style={styles.qtyLabel}>{t('product.quantity')}</Text>
                <View style={styles.stepper}>
                  <Pressable
                    onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                    style={styles.stepBtn}
                  >
                    <Minus size={16} color={colors.textPrimary} />
                  </Pressable>
                  <Text style={styles.qtyValue}>{quantity}</Text>
                  <Pressable
                    onPress={() =>
                      setQuantity((q) => Math.min(product.stock, q + 1))
                    }
                    style={styles.stepBtn}
                  >
                    <Plus size={16} color={colors.textPrimary} />
                  </Pressable>
                </View>
              </View>

              <Pressable
                onPress={handleAddToCart}
                disabled={adding}
                style={[styles.addBtn, adding && { opacity: 0.6 }]}
              >
                <ShoppingCart size={18} color="#ffffff" />
                <Text style={styles.addBtnText}>
                  {adding
                    ? t('product.addingToCart')
                    : t('product.addToCart')}
                </Text>
              </Pressable>

              {addedNotice && (
                <View style={styles.addedBanner}>
                  <CheckCircle2 size={16} color={colors.success} />
                  <Text style={styles.addedText}>
                    {t('product.addedToCart')}
                  </Text>
                  <Pressable onPress={() => router.push('/(tabs)/cart')}>
                    <Text style={styles.viewCartLink}>
                      {t('product.viewCart')}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Descrição */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('product.description')}</Text>
          <Text style={styles.description}>{product.description}</Text>
        </View>

        {/* Avaliações */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('reviews.title')}</Text>

          {user && !isOwnProduct && (
            <View style={styles.reviewForm}>
              <Text style={styles.subLabel}>
                {existingReview
                  ? t('reviews.editTitle')
                  : t('reviews.writeTitle')}
              </Text>
              <View style={styles.starsInput}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Pressable
                    key={star}
                    onPress={() => setRating(star)}
                    style={{ padding: 4 }}
                  >
                    <Star
                      size={24}
                      color={star <= rating ? '#f59e0b' : '#d1d5db'}
                      fill={star <= rating ? '#f59e0b' : 'transparent'}
                    />
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={comment}
                onChangeText={setComment}
                multiline
                numberOfLines={3}
                placeholder={t('reviews.commentPlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.textArea}
              />
              <Pressable
                onPress={handleSaveReview}
                disabled={savingReview}
                style={styles.reviewBtn}
              >
                <Text style={styles.reviewBtnText}>
                  {savingReview
                    ? t('reviews.submitting')
                    : existingReview
                      ? t('reviews.updateButton')
                      : t('reviews.submitButton')}
                </Text>
              </Pressable>
            </View>
          )}

          {reviews.length === 0 ? (
            <Text style={styles.mutedText}>{t('reviews.noReviewsYet')}</Text>
          ) : (
            reviews.map((rev) => {
              const author = rev.user.preferredName || rev.user.name;
              const canDelete =
                user && (user.id === rev.userId || user.role === 'ADMIN');

              return (
                <View key={rev.id} style={styles.reviewItem}>
                  <View style={styles.reviewHeader}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.authorRow}>
                        <Text style={styles.authorName}>{author}</Text>
                        {rev.verifiedPurchase && (
                          <View style={styles.verifiedTag}>
                            <BadgeCheck size={12} color={colors.success} />
                            <Text style={styles.verifiedText}>
                              {t('reviews.verifiedPurchase')}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.starsSmall}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            size={12}
                            color={s <= rev.rating ? '#f59e0b' : '#d1d5db'}
                            fill={s <= rev.rating ? '#f59e0b' : 'transparent'}
                          />
                        ))}
                      </View>
                    </View>
                    {canDelete && (
                      <Pressable onPress={() => handleDeleteReview(rev.id)}>
                        <Trash2 size={16} color={colors.danger} />
                      </Pressable>
                    )}
                  </View>
                  {rev.comment ? (
                    <Text style={styles.reviewComment}>{rev.comment}</Text>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { paddingBottom: 30, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  galleryBox: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  slide: {
    width: SCREEN_WIDTH,
    height: 270,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  slideImg: { width: '100%', height: '100%' },
  card: {
    marginHorizontal: 14,
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 10,
  },
  catLabel: { fontSize: 12, fontWeight: '700', color: colors.brandPrimary },
  title: { fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ratingValue: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  sellerText: { fontSize: 13, color: colors.textSecondary },
  stockText: { fontSize: 13, fontWeight: '700' },
  buyBox: { marginTop: 6, gap: 10 },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qtyLabel: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
  },
  stepBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  qtyValue: {
    minWidth: 32,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
  },
  addBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  addedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 10,
  },
  addedText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.success,
  },
  viewCartLink: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  description: { fontSize: 14, lineHeight: 21, color: colors.textSecondary },
  mutedText: { fontSize: 13, color: colors.textMuted },
  reviewForm: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 12,
    gap: 8,
  },
  subLabel: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  starsInput: { flexDirection: 'row', gap: 4 },
  textArea: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 10,
    fontSize: 13,
    color: colors.textPrimary,
    textAlignVertical: 'top',
    minHeight: 72,
  },
  reviewBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  reviewBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  reviewItem: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    gap: 6,
  },
  reviewHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorName: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.successBg,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  verifiedText: { fontSize: 10, fontWeight: '700', color: colors.success },
  starsSmall: { flexDirection: 'row', gap: 2 },
  reviewComment: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
});