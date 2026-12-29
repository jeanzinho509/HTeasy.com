import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Camera, Film, ImageIcon, Star, Trash2, Video } from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatCurrency } from '../../lib/formatPrice';
import {
  isVideoUrl,
  pickAndUploadMedia,
  resolveMobileUploadErrorCode,
  type UploadedMediaResult,
} from '../../lib/uploadImage';
import { VariantImage } from '../../components/VariantImage';
import { useCurrency } from '../../contexts/CurrencyContext';
import { colors } from '../../theme/colors';
import type { Category, Product } from '../../types';

export default function SellerProductFormScreen() {
  const { productId } = useLocalSearchParams<{ productId?: string }>();
  const isEditing = Boolean(productId);
  const { t } = useTranslation();
  const router = useRouter();
  const { htgRate } = useCurrency();

  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [priceUsd, setPriceUsd] = useState('');
  const [stock, setStock] = useState('1');
  const [description, setDescription] = useState('');
  const [mediaItems, setMediaItems] = useState<UploadedMediaResult[]>([]);
  const [active, setActive] = useState(true);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function bootstrap() {
      try {
        const catRes = await api.get<{ categories: Category[] }>('/categories');
        const cats = catRes.data.categories || [];
        setCategories(cats);

        if (productId) {
          const prodRes = await api.get<{ products: Product[] }>(
            '/seller/products'
          );
          const found = prodRes.data.products.find((p) => p.id === productId);
          if (found) {
            setTitle(found.title);
            setCategoryId(found.category.id);
            setPriceUsd((found.priceCents / 100).toFixed(2));
            setStock(String(found.stock));
            setDescription(found.description);
            setMediaItems(
              found.images.map((i) => ({
                url: i.url,
                mediaType: isVideoUrl(i.url, i.mediaType) ? 'VIDEO' : 'IMAGE',
              }))
            );
            setActive(found.active);
          }
        } else if (cats.length > 0) {
          setCategoryId(cats[0].id);
        }
      } catch {
        Alert.alert('HTEasy', t('seller.errors.GENERIC'));
      } finally {
        setLoading(false);
      }
    }

    bootstrap();
  }, [productId, t]);

  async function handleAddMedia(
    source: 'camera' | 'library',
    kind: 'image' | 'video'
  ) {
    if (mediaItems.length >= 8) return;
    setUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await pickAndUploadMedia(source, kind, {
        onProgress: (pct) => setUploadProgress(pct),
      });
      if (uploaded) {
        setMediaItems((prev) => [...prev, uploaded]);
      }
    } catch (err) {
      const code = resolveMobileUploadErrorCode(err);
      Alert.alert(
        'HTEasy',
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t('media.uploadError'),
            })
          : t('media.uploadError')
      );
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  function promptMediaSource(kind: 'image' | 'video') {
    Alert.alert(t('media.chooseSourceTitle'), '', [
      {
        text: t('media.camera'),
        onPress: () => handleAddMedia('camera', kind),
      },
      {
        text: t('media.gallery'),
        onPress: () => handleAddMedia('library', kind),
      },
      { text: t('seller.form.cancel'), style: 'cancel' },
    ]);
  }

  function makePrimary(index: number) {
    setMediaItems((prev) => {
      const target = prev[index];
      return [target, ...prev.filter((_, i) => i !== index)];
    });
  }

  function removeMedia(index: number) {
    setMediaItems((prev) => prev.filter((_, i) => i !== index));
  }

  const parsedPrice = Number(priceUsd.replace(',', '.'));
  const previewHtgCents =
    Number.isFinite(parsedPrice) && parsedPrice > 0
      ? Math.round(parsedPrice * 100 * htgRate)
      : 0;

  async function handleSave() {
    const priceCents = Math.round(parsedPrice * 100);
    const parsedStock = Number.parseInt(stock, 10);

    if (!Number.isFinite(priceCents) || priceCents <= 0) {
      Alert.alert('HTEasy', t('seller.errors.INVALID_PRICE'));
      return;
    }

    if (
      title.trim().length < 3 ||
      description.trim().length < 10 ||
      !categoryId ||
      Number.isNaN(parsedStock) ||
      parsedStock < 0
    ) {
      Alert.alert('HTEasy', t('seller.errors.VALIDATION_ERROR'));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        priceCents,
        stock: parsedStock,
        categoryId,
        images: mediaItems.map((m) => ({
          url: m.url,
          mediaType: m.mediaType,
        })),
      };

      if (isEditing && productId) {
        await api.patch(`/products/${productId}`, { ...payload, active });
      } else {
        await api.post('/products', payload);
      }

      Alert.alert('HTEasy', t('seller.savedNotice'), [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      Alert.alert(
        'HTEasy',
        code
          ? t(`seller.errors.${code}`, {
              defaultValue: t(`upload.errors.${code}`, {
                defaultValue: t('seller.errors.GENERIC'),
              }),
            })
          : t('seller.errors.GENERIC')
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: isEditing ? t('seller.editProduct') : t('seller.newProduct'),
        }}
      />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          {/* Fotos e Vídeos do Produto (até 8) */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {t('media.productMediaTitle')} ({mediaItems.length}/8)
            </Text>
            <Text style={styles.mutedText}>{t('media.productMediaHint')}</Text>

            {mediaItems.length < 8 && (
              <View style={styles.photoBtnRow}>
                <Pressable
                  disabled={uploading}
                  onPress={() => promptMediaSource('image')}
                  style={styles.photoBtn}
                >
                  <ImageIcon size={16} color={colors.brandPrimary} />
                  <Text style={styles.photoBtnText}>
                    {uploading
                      ? uploadProgress !== null
                        ? t('upload.uploadingProgress', {
                            percent: uploadProgress,
                          })
                        : t('upload.uploading')
                      : t('media.addPhoto')}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={uploading}
                  onPress={() => promptMediaSource('video')}
                  style={styles.photoBtn}
                >
                  <Video size={16} color={colors.brandPrimary} />
                  <Text style={styles.photoBtnText}>
                    {uploading ? t('upload.uploading') : t('media.addVideo')}
                  </Text>
                </Pressable>
              </View>
            )}

            {uploading && (
              <View style={{ gap: 4 }}>
                <ActivityIndicator color={colors.brandPrimary} />
                {uploadProgress !== null && (
                  <Text style={styles.mutedText}>
                    {t('upload.uploadingProgress', { percent: uploadProgress })}
                  </Text>
                )}
              </View>
            )}

            {mediaItems.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.galleryRow}
              >
                {mediaItems.map((item, idx) => (
                  <View key={`${item.url}-${idx}`} style={styles.imgCard}>
                    {item.mediaType === 'VIDEO' ? (
                      <View style={styles.videoThumb}>
                        <Film size={28} color="#ffffff" />
                        <Text style={styles.videoThumbText}>
                          {t('media.videoBadge')}
                        </Text>
                      </View>
                    ) : (
                      <VariantImage
                        url={item.url}
                        variant="thumb"
                        style={styles.imgPreview}
                        resizeMode="cover"
                      />
                    )}

                    {idx === 0 ? (
                      <View style={styles.primaryTag}>
                        <Text style={styles.primaryTagText}>
                          {t('upload.primaryBadge')}
                        </Text>
                      </View>
                    ) : (
                      <Pressable
                        onPress={() => makePrimary(idx)}
                        style={styles.makePrimaryBtn}
                      >
                        <Star size={11} color={colors.brandPrimary} />
                        <Text style={styles.makePrimaryText}>
                          {t('upload.makePrimary')}
                        </Text>
                      </Pressable>
                    )}

                    <Pressable
                      onPress={() => removeMedia(idx)}
                      style={styles.delImgBtn}
                    >
                      <Trash2 size={13} color={colors.danger} />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          {/* Dados do anúncio */}
          <View style={styles.card}>
            <View style={styles.field}>
              <Text style={styles.label}>{t('seller.form.titleLabel')}</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={t('seller.form.titlePlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('seller.form.categoryLabel')}</Text>
              <View style={styles.catWrap}>
                {categories.map((cat) => {
                  const selected = categoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCategoryId(cat.id)}
                      style={[styles.catBtn, selected && styles.catBtnActive]}
                    >
                      <Text
                        style={[
                          styles.catText,
                          selected && styles.catTextActive,
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>{t('seller.form.priceLabel')}</Text>
                <TextInput
                  value={priceUsd}
                  onChangeText={setPriceUsd}
                  keyboardType="decimal-pad"
                  placeholder={t('seller.form.pricePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
                {previewHtgCents > 0 && (
                  <Text style={styles.htgPreview}>
                    ≈ {formatCurrency(previewHtgCents, 'HTG')}
                  </Text>
                )}
              </View>

              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>{t('seller.form.stockLabel')}</Text>
                <TextInput
                  value={stock}
                  onChangeText={setStock}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                {t('seller.form.descriptionLabel')}
              </Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={4}
                placeholder={t('seller.form.descriptionPlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { minHeight: 96, textAlignVertical: 'top' }]}
              />
            </View>

            {isEditing && (
              <View style={styles.switchRow}>
                <Text style={[styles.label, { flex: 1 }]}>
                  {t('seller.form.activeLabel')}
                </Text>
                <Switch
                  value={active}
                  onValueChange={setActive}
                  trackColor={{ false: '#d1d5db', true: colors.brandLight }}
                  thumbColor={active ? colors.brandPrimary : '#f3f4f6'}
                />
              </View>
            )}

            <Pressable
              disabled={saving || uploading}
              onPress={handleSave}
              style={[styles.saveBtn, (saving || uploading) && { opacity: 0.6 }]}
            >
              <Text style={styles.saveBtnText}>
                {saving
                  ? t('seller.form.saving')
                  : isEditing
                    ? t('seller.form.saveUpdate')
                    : t('seller.form.saveCreate')}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  mutedText: { fontSize: 12, color: colors.textMuted },
  photoBtnRow: { flexDirection: 'row', gap: 10 },
  photoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 10,
  },
  photoBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  galleryRow: { gap: 10 },
  imgCard: {
    width: 112,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#f9fafb',
  },
  imgPreview: { width: 112, height: 96 },
  videoThumb: {
    width: 112,
    height: 96,
    backgroundColor: '#1f2937',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  videoThumbText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  primaryTag: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 4,
    alignItems: 'center',
  },
  primaryTagText: { color: '#ffffff', fontSize: 10, fontWeight: '800' },
  makePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 5,
    backgroundColor: colors.brandLight,
  },
  makePrimaryText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  delImgBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 4,
    padding: 4,
  },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  htgPreview: { fontSize: 11, fontWeight: '700', color: colors.brandPrimary },
  catWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  catBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  catText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  catTextActive: { color: '#ffffff' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  saveBtn: {
    marginTop: 4,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
});