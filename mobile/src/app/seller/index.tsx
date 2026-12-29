import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  CheckCircle2,
  Gift,
  KeyRound,
  Package,
  Pause,
  Pencil,
  Phone,
  Play,
  Plus,
  Store,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { VariantImage } from '../../components/VariantImage';
import { SellerWalletSection } from '../../components/seller/SellerWalletSection';
import { colors } from '../../theme/colors';
import type {
  OrderStatus,
  Product,
  SellerOrder,
  SellerStats,
  ShipmentStatus,
} from '../../types';
import type { TFunction } from 'i18next';

const ORDER_STATUSES: OrderStatus[] = [
  'PENDING',
  'PAID',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

const SHIPMENT_STATUSES: ShipmentStatus[] = [
  'PREPARING',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RETURNED',
];

function extractSellerError(err: unknown, t: TFunction) {
  if (axios.isAxiosError(err)) {
    const code = err.response?.data?.code as string | undefined;
    if (code) {
      return t(`seller.errors.${code}`, {
        defaultValue: t('seller.errors.GENERIC'),
      });
    }
  }
  return t('seller.errors.GENERIC');
}

function PickupVerifierCard({
  order,
  onVerified,
}: {
  order: SellerOrder;
  onVerified: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  if (order.pickedUpAt) {
    return (
      <View style={styles.pickupDoneBox}>
        <CheckCircle2 size={15} color={colors.success} />
        <Text style={styles.pickupDoneText}>
          {t('seller.pickup.alreadyPickedUp', {
            date: new Date(order.pickedUpAt).toLocaleDateString(),
          })}
        </Text>
      </View>
    );
  }

  const isPaid = order.payment?.status === 'SUCCEEDED';

  async function handleVerify() {
    if (!code.trim()) return;
    setVerifying(true);
    try {
      await api.post(`/seller/orders/${order.id}/verify-pickup`, {
        pickupCode: code.trim().toUpperCase(),
      });
      setCode('');
      Alert.alert('HTEasy', t('seller.pickup.verifiedNotice'));
      await onVerified();
    } catch (err) {
      Alert.alert('HTEasy', extractSellerError(err, t));
    } finally {
      setVerifying(false);
    }
  }

  return (
    <View style={styles.pickupBox}>
      <View style={styles.inlineRow}>
        <KeyRound size={14} color="#166534" />
        <Text style={styles.pickupTitle}>{t('seller.pickup.title')}</Text>
      </View>

      {!isPaid ? (
        <Text style={styles.waitingPaymentText}>
          {t('seller.pickup.waitingPayment')}
        </Text>
      ) : (
        <View style={styles.pickupInputRow}>
          <TextInput
            value={code}
            onChangeText={(txt) => setCode(txt.toUpperCase())}
            autoCapitalize="characters"
            placeholder={t('seller.pickup.codePlaceholder')}
            placeholderTextColor={colors.textMuted}
            style={styles.pickupInput}
          />
          <Pressable
            disabled={verifying || !code.trim() || order.status === 'CANCELLED'}
            onPress={handleVerify}
            style={[
              styles.verifyBtn,
              (verifying || !code.trim()) && { opacity: 0.5 },
            ]}
          >
            <Text style={styles.verifyBtnText}>
              {verifying
                ? t('seller.pickup.verifying')
                : t('seller.pickup.verifyButton')}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function ShipmentEditorCard({
  order,
  onSaved,
}: {
  order: SellerOrder;
  onSaved: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [carrier, setCarrier] = useState(order.shipment?.carrier || '');
  const [trackingCode, setTrackingCode] = useState(
    order.shipment?.trackingCode || ''
  );
  const [status, setStatus] = useState<ShipmentStatus>(
    order.shipment?.status || 'PREPARING'
  );
  const [saving, setSaving] = useState(false);

  async function handleSaveShipment() {
    setSaving(true);
    try {
      await api.patch(`/seller/orders/${order.id}/shipment`, {
        carrier: carrier.trim() || undefined,
        trackingCode: trackingCode.trim() || undefined,
        status,
      });
      Alert.alert('HTEasy', t('shipment.updatedNotice'));
      await onSaved();
    } catch (err) {
      Alert.alert('HTEasy', extractSellerError(err, t));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.shipmentBox}>
      <View style={styles.inlineRow}>
        <Truck size={14} color={colors.brandPrimary} />
        <Text style={styles.shipmentTitle}>{t('shipment.title')}</Text>
      </View>

      <TextInput
        value={carrier}
        onChangeText={setCarrier}
        placeholder={t('shipment.carrierPlaceholder')}
        placeholderTextColor={colors.textMuted}
        style={styles.smallInput}
      />

      <TextInput
        value={trackingCode}
        onChangeText={setTrackingCode}
        placeholder={t('shipment.trackingPlaceholder')}
        placeholderTextColor={colors.textMuted}
        style={styles.smallInput}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {SHIPMENT_STATUSES.map((st) => {
          const active = status === st;
          return (
            <Pressable
              key={st}
              onPress={() => setStatus(st)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {t(`shipment.status.${st}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        disabled={saving || order.status === 'CANCELLED'}
        onPress={handleSaveShipment}
        style={[
          styles.saveShipmentBtn,
          (saving || order.status === 'CANCELLED') && { opacity: 0.5 },
        ]}
      >
        <Text style={styles.saveShipmentText}>
          {saving ? t('shipment.saving') : t('shipment.saveButton')}
        </Text>
      </Pressable>
    </View>
  );
}

export default function SellerDashboardScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const { htgRate } = useCurrency();

  const [activeTab, setActiveTab] = useState<'products' | 'orders' | 'wallet'>(
    'products'
  );
  const [walletRefreshTick, setWalletRefreshTick] = useState(0);
  const [stats, setStats] = useState<SellerStats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const isAuthorized = Boolean(
    user && (user.role === 'SELLER' || user.role === 'ADMIN')
  );

  const loadData = useCallback(async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }

    try {
      const [statsRes, prodRes, ordRes] = await Promise.all([
        api.get<{ stats: SellerStats }>('/seller/stats'),
        api.get<{ products: Product[] }>('/seller/products'),
        api.get<{ orders: SellerOrder[] }>('/seller/orders'),
      ]);
      setStats(statsRes.data.stats);
      setProducts(prodRes.data.products || []);
      setOrders(ordRes.data.orders || []);
    } catch {
      // Mantém dados atuais
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAuthorized]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  async function handleToggleActive(product: Product) {
    try {
      await api.patch(`/products/${product.id}`, { active: !product.active });
      await loadData();
    } catch (err) {
      Alert.alert('HTEasy', extractSellerError(err, t));
    }
  }

  function handleDeleteProduct(product: Product) {
    Alert.alert('HTEasy', t('seller.confirmDelete', { title: product.title }), [
      { text: t('seller.form.cancel'), style: 'cancel' },
      {
        text: t('seller.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/products/${product.id}`);
            await loadData();
          } catch (err) {
            Alert.alert('HTEasy', extractSellerError(err, t));
          }
        },
      },
    ]);
  }

  async function handleOrderStatus(order: SellerOrder, status: OrderStatus) {
    if (order.status === status) return;
    try {
      await api.patch(`/seller/orders/${order.id}/status`, { status });
      await loadData();
    } catch (err) {
      Alert.alert('HTEasy', extractSellerError(err, t));
    }
  }

  if (!isAuthorized) {
    return (
      <>
        <Stack.Screen options={{ title: t('seller.title') }} />
        <View style={styles.center}>
          <Store size={42} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>{t('seller.accessDeniedTitle')}</Text>
          <Text style={styles.emptyDesc}>{t('seller.accessDeniedDesc')}</Text>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t('seller.title') }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadData();
                if (activeTab === 'wallet') {
                  setWalletRefreshTick((tick) => tick + 1);
                }
              }}
            />
          }
        >
          {/* Indicadores principais */}
          {stats && (
            <View style={styles.statsGrid}>
              <View style={[styles.statCard, styles.statCardFull]}>
                <Text style={styles.statLabel}>
                  {t('seller.stats.revenue')}
                </Text>
                <Text style={styles.statValueLg}>
                  {formatPrice(stats.netPayoutCents)}
                </Text>
                <Text style={styles.statHint}>
                  {t('seller.stats.grossAndFee', {
                    gross: formatPrice(stats.revenueCents),
                    fee: formatPrice(stats.platformFeeCents),
                  })}
                </Text>
              </View>

              <View style={styles.statCard}>
                <Text style={styles.statLabel}>{t('seller.stats.orders')}</Text>
                <Text style={styles.statValue}>{stats.totalOrders}</Text>
                <Text style={styles.statHint}>
                  {t('seller.stats.unitsSold')}: {stats.unitsSold}
                </Text>
              </View>

              <View style={styles.statCard}>
                <Text style={styles.statLabel}>
                  {t('seller.stats.products')}
                </Text>
                <Text style={styles.statValue}>
                  {stats.activeProducts}/{stats.totalProducts}
                </Text>
                <Text style={styles.statHint}>
                  {t('seller.stats.lowStock', {
                    count: stats.lowStockProducts,
                  })}
                </Text>
              </View>
            </View>
          )}

          {/* Abas Produtos / Pedidos / Carteira */}
          <View style={styles.tabsRow}>
            <Pressable
              onPress={() => setActiveTab('products')}
              style={[
                styles.tabBtn,
                activeTab === 'products' && styles.tabBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === 'products' && styles.tabTextActive,
                ]}
              >
                {t('seller.tabs.products', { count: products.length })}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab('orders')}
              style={[
                styles.tabBtn,
                activeTab === 'orders' && styles.tabBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === 'orders' && styles.tabTextActive,
                ]}
              >
                {t('seller.tabs.orders', { count: orders.length })}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab('wallet')}
              style={[
                styles.tabBtn,
                activeTab === 'wallet' && styles.tabBtnActive,
                { flexDirection: 'row', gap: 5 },
              ]}
            >
              <Wallet
                size={13}
                color={
                  activeTab === 'wallet'
                    ? '#ffffff'
                    : colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.tabText,
                  activeTab === 'wallet' && styles.tabTextActive,
                ]}
              >
                {t('seller.tabs.wallet')}
              </Text>
            </Pressable>
          </View>

          {loading && !refreshing ? (
            <ActivityIndicator
              color={colors.brandPrimary}
              style={{ marginVertical: 28 }}
            />
          ) : activeTab === 'products' ? (
            <View style={{ gap: 12 }}>
              <Pressable
                onPress={() => router.push('/seller/product-form')}
                style={styles.newProductBtn}
              >
                <Plus size={18} color="#ffffff" />
                <Text style={styles.newProductText}>
                  {t('seller.newProduct')}
                </Text>
              </Pressable>

              {products.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.emptyDesc}>
                    {t('seller.emptyProducts')}
                  </Text>
                </View>
              ) : (
                products.map((product) => {
                  const thumb = product.images?.[0]?.url;
                  const htgCents = Math.round(product.priceCents * htgRate);

                  return (
                    <View key={product.id} style={styles.card}>
                      <View style={styles.prodRow}>
                        <View style={styles.thumbBox}>
                          {thumb ? (
                            <VariantImage
                              url={thumb}
                              variant="thumb"
                              style={styles.thumb}
                              resizeMode="contain"
                            />
                          ) : (
                            <Package size={22} color={colors.textMuted} />
                          )}
                        </View>

                        <View style={{ flex: 1, gap: 3 }}>
                          <View style={styles.prodHeader}>
                            <Text style={styles.prodTitle} numberOfLines={2}>
                              {product.title}
                            </Text>
                            <View
                              style={[
                                styles.badge,
                                {
                                  backgroundColor: product.active
                                    ? colors.successBg
                                    : '#f3f4f6',
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.badgeText,
                                  {
                                    color: product.active
                                      ? colors.success
                                      : colors.textMuted,
                                  },
                                ]}
                              >
                                {product.active
                                  ? t('seller.activeBadge')
                                  : t('seller.pausedBadge')}
                              </Text>
                            </View>
                          </View>

                          <Text style={styles.prodPrice}>
                            {formatPrice(product.priceCents)} |{' '}
                            {formatCurrency(htgCents, 'HTG')}
                          </Text>
                          <Text style={styles.mutedText}>
                            {product.category.name} |{' '}
                            {t('seller.stockLabel', { count: product.stock })}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.actionRow}>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: '/seller/product-form',
                              params: { productId: product.id },
                            })
                          }
                          style={styles.actionBtn}
                        >
                          <Pencil size={13} color={colors.textPrimary} />
                          <Text style={styles.actionBtnText}>
                            {t('seller.edit')}
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => handleToggleActive(product)}
                          style={styles.actionBtn}
                        >
                          {product.active ? (
                            <Pause size={13} color={colors.warning} />
                          ) : (
                            <Play size={13} color={colors.success} />
                          )}
                          <Text style={styles.actionBtnText}>
                            {product.active
                              ? t('seller.pause')
                              : t('seller.activate')}
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => handleDeleteProduct(product)}
                          style={[
                            styles.actionBtn,
                            { borderColor: '#fecaca' },
                          ]}
                        >
                          <Trash2 size={13} color={colors.danger} />
                          <Text
                            style={[
                              styles.actionBtnText,
                              { color: colors.danger },
                            ]}
                          >
                            {t('seller.delete')}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          ) : activeTab === 'wallet' ? (
            <SellerWalletSection refreshTrigger={walletRefreshTick} />
          ) : orders.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.emptyDesc}>{t('seller.emptyOrders')}</Text>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {orders.map((order) => (
                <View key={order.id} style={styles.card}>
                  <View style={styles.orderHeader}>
                    <View>
                      <Text style={styles.orderNum}>
                        {t('orders.orderNumber', {
                          id: order.id.slice(0, 8).toUpperCase(),
                        })}
                      </Text>
                      <Text style={styles.mutedText}>
                        {t('seller.buyerLabel')}: {order.buyer.name}
                      </Text>
                    </View>

                    <View style={styles.statusTag}>
                      <Text style={styles.statusTagText}>
                        {t(`orders.status.${order.status}`)}
                      </Text>
                    </View>
                  </View>

                  {/* Pagamento e Tipo */}
                  <View style={styles.metaWrap}>
                    <View style={styles.metaChip}>
                      <Text style={styles.metaChipText}>
                        {t(`orders.fulfillment.${order.fulfillmentType}`)}
                      </Text>
                    </View>
                    {order.payment && (
                      <View style={styles.metaChip}>
                        <Text style={styles.metaChipText}>
                          {order.payment.provider} |{' '}
                          {t(`payment.status.${order.payment.status}`)}
                        </Text>
                      </View>
                    )}
                    {order.payment?.currency === 'HTG' && (
                      <View style={styles.metaChip}>
                        <Text style={styles.metaChipText}>
                          {t('orders.paidInCurrency', {
                            amount: formatCurrency(
                              order.payment.chargedAmountCents,
                              'HTG'
                            ),
                          })}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Destinatário / Diáspora */}
                  {(order.isGiftForOther || order.recipientName) && (
                    <View style={styles.recipientBox}>
                      {order.isGiftForOther && (
                        <View style={styles.inlineRow}>
                          <Gift size={13} color={colors.brandPrimary} />
                          <Text style={styles.giftLabel}>
                            {t('orders.giftBadge')}
                          </Text>
                        </View>
                      )}
                      {order.recipientName ? (
                        <Text style={styles.recipientText}>
                          {t('orders.recipientLabel')}: {order.recipientName}
                        </Text>
                      ) : null}
                      {order.recipientPhone ? (
                        <View style={styles.inlineRow}>
                          <Phone size={12} color={colors.brandPrimary} />
                          <Text style={styles.recipientText}>
                            {order.recipientPhone}
                          </Text>
                        </View>
                      ) : null}
                      {order.recipientNote ? (
                        <Text style={styles.mutedText}>
                          {t('orders.recipientNote')}: {order.recipientNote}
                        </Text>
                      ) : null}
                    </View>
                  )}

                  {/* Itens */}
                  <View style={styles.orderItems}>
                    {order.items.map((item) => (
                      <Text key={item.id} style={styles.itemLine}>
                        {item.product.title} |{' '}
                        {t('orders.quantityShort', { count: item.quantity })} |{' '}
                        {formatPrice(item.unitPriceCents * item.quantity)}
                      </Text>
                    ))}
                  </View>

                  <Text style={styles.payoutText}>
                    {t('seller.sellerSubtotal', {
                      gross: formatPrice(order.sellerTotalCents),
                      fee: formatPrice(order.sellerFeeCents),
                      net: formatPrice(order.sellerNetCents),
                    })}
                  </Text>

                  {/* Alterar status do pedido */}
                  {order.status !== 'CANCELLED' && (
                    <View style={{ gap: 6 }}>
                      <Text style={styles.smallLabel}>
                        {t('seller.statusLabel')}
                      </Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.chipRow}
                      >
                        {ORDER_STATUSES.map((st) => {
                          const active = order.status === st;
                          return (
                            <Pressable
                              key={st}
                              onPress={() => handleOrderStatus(order, st)}
                              style={[
                                styles.chip,
                                active && styles.chipActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  active && styles.chipTextActive,
                                ]}
                              >
                                {t(`orders.status.${st}`)}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  )}

                  {/* Validação de Retirada OU Editor de Rastreamento */}
                  {order.fulfillmentType === 'PICKUP' ? (
                    <PickupVerifierCard order={order} onVerified={loadData} />
                  ) : (
                    <ShipmentEditorCard order={order} onSaved={loadData} />
                  )}
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 32 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  emptyDesc: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    flex: 1,
    minWidth: '47%',
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 4,
  },
  statCardFull: { minWidth: '100%', borderColor: '#bfdbfe' },
  statLabel: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  statValueLg: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.brandPrimary,
  },
  statValue: { fontSize: 20, fontWeight: '900', color: colors.textPrimary },
  statHint: { fontSize: 11, color: colors.textSecondary },
  tabsRow: { flexDirection: 'row', gap: 8 },
  tabBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  tabTextActive: { color: '#ffffff' },
  newProductBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
  },
  newProductText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  prodRow: { flexDirection: 'row', gap: 12 },
  thumbBox: {
    width: 68,
    height: 68,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f9fafb',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  thumb: { width: '100%', height: '100%' },
  prodHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  prodTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  badge: { borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  prodPrice: { fontSize: 13, fontWeight: '800', color: colors.brandPrimary },
  mutedText: { fontSize: 12, color: colors.textMuted },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderNum: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  statusTag: {
    backgroundColor: colors.brandLight,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  metaWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaChip: {
    backgroundColor: '#f3f4f6',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  recipientBox: {
    backgroundColor: '#fffbeb',
    borderRadius: 6,
    padding: 10,
    gap: 4,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  giftLabel: { fontSize: 11, fontWeight: '800', color: colors.brandPrimary },
  recipientText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  orderItems: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    gap: 4,
  },
  itemLine: { fontSize: 12, color: colors.textSecondary },
  payoutText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  smallLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  chipRow: { gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: { fontSize: 11, fontWeight: '700', color: colors.textSecondary },
  chipTextActive: { color: '#ffffff' },
  pickupDoneBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 10,
  },
  pickupDoneText: { fontSize: 12, fontWeight: '700', color: colors.success },
  pickupBox: {
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 12,
    gap: 8,
  },
  pickupTitle: { fontSize: 12, fontWeight: '800', color: '#166534' },
  waitingPaymentText: { fontSize: 12, fontWeight: '600', color: '#92400e' },
  pickupInputRow: { flexDirection: 'row', gap: 8 },
  pickupInput: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#86efac',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  verifyBtn: {
    backgroundColor: '#16a34a',
    borderRadius: 6,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  verifyBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  shipmentBox: {
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 12,
    gap: 8,
  },
  shipmentTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  smallInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.textPrimary,
  },
  saveShipmentBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  saveShipmentText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
});