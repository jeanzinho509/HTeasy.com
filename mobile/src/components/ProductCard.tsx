import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Package, Star } from 'lucide-react-native';
import { PriceDisplay } from './PriceDisplay';
import { colors } from '../theme/colors';
import type { Product } from '../types';
import { isVideoUrl } from '../lib/uploadImage';
import { getMediaVariantUrl } from '../lib/mediaVariants';

export function ProductCard({ product }: { product: Product }) {
  const router = useRouter();
  const [fallbackToOriginal, setFallbackToOriginal] = useState(false);
  const firstImage = product.images?.find(
    (img) => !isVideoUrl(img.url, img.mediaType)
  );
  const cover = firstImage?.url;
  const displayUri =
    cover && !fallbackToOriginal ? getMediaVariantUrl(cover, 'list') : cover;

  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: '/product/[slug]',
          params: { slug: product.slug },
        })
      }
      style={styles.card}
    >
      <View style={styles.imageBox}>
        {displayUri ? (
          <Image
            source={{ uri: displayUri }}
            style={styles.image}
            resizeMode="contain"
            onError={() => {
              if (!fallbackToOriginal && displayUri !== cover) {
                setFallbackToOriginal(true);
              }
            }}
          />
        ) : (
          <Package size={32} color={colors.textMuted} />
        )}
      </View>

      <View style={styles.body}>
        <Text style={styles.category} numberOfLines={1}>
          {product.category.name}
        </Text>
        <Text style={styles.title} numberOfLines={2}>
          {product.title}
        </Text>

        {(product.reviewCount ?? 0) > 0 && (
          <View style={styles.ratingRow}>
            <Star size={12} color="#f59e0b" fill="#f59e0b" />
            <Text style={styles.ratingText}>
              {(product.ratingAverage ?? 0).toFixed(1)} ({product.reviewCount})
            </Text>
          </View>
        )}

        <View style={styles.priceWrap}>
          <PriceDisplay priceCents={product.priceCents} size="sm" />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  imageBox: {
    height: 132,
    backgroundColor: '#f9fafb',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  image: { width: '100%', height: '100%' },
  body: { padding: 10, gap: 4 },
  category: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    minHeight: 34,
  },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
  priceWrap: { marginTop: 4 },
});