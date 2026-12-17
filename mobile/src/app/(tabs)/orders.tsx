import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Gift,
  MapPin,
  MessageCircle,
  Package,
  RotateCcw,
  Share2,
  Star,
  Store,
  Truck,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../theme/colors';
import type { Order, OrderStatus, ShipmentStatus } from '../../types';

const SHIPMENT_STEPS: ShipmentStatus[] = [
  'PREPARING',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

function getStatusColors(status: OrderStatus) {
  switch (status) {
    case 'PAID':
      return { bg: colors.brandLight, text: colors.brandPrimary };
    case 'SHIPPED':
      return { bg: colors.warningBg, text: colors.warning };
    case 'DELIVERED':
      return { bg: colors.successBg, text: colors.success };
    case 'CANCELLED':
      return { bg: colors.dangerBg, text: colors.danger };
    default:
      return { bg: '#f3f4f6', text: colors.textSecondary };
  }
}

export default function OrdersTabScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!user) {
      setOrders([]);
      setLoading(false);
      return;
    }

    try {
      const { data } = await api.get<{ orders: Order[] }>('/orders');
      setOrders(data.orders || []);
    } catch {
      // Mantem lista atual
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadOrders();
    }, [loadOrders])
  );

  function openProduct(slug: string) {
    router.push({
      pathname: '/product/[slug]',
      params: { slug },
    });
  }

  function buildWhatsAppMessage(order: Order) {
    return t('orders.whatsappMessage', {
      recipient: order.recipientName || '',
      order: order.id.slice(0, 8).toUpperCase(),
      code: order.pickupCode || '',
      location: order.shippingAddress || '',
    });
  }

  async function handleShareWhatsApp(order: Order) {
    const message = buildWhatsAppMessage(order);
    const digits = (order.recipientPhone || '').replace(/\D/g, '');
    const waUrl = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    const supported = await Linking.canOpenURL(waUrl);
    if (supported) {
      await Linking.openURL(waUrl);
    } else {
      await Share.share({ message });
    }
  }

  function handleConfirmReceipt(order: Order) {
    Alert.alert('HTEasy', t('orders.confirmReceiptPrompt'), [
      { text: t('seller.form.cancel'), style: 'cancel' },
      {
        text: t('orders.confirmReceiptButton'),
        onPress: async () => {
          setConfirmingId(order.id);
          try {
            await api.post(`/orders/${order.id}/confirm-receipt`);
            Alert.alert('HTEasy', t('orders.receiptConfirmed'));
            await loadOrders();
          } catch {
            Alert.alert('HTEasy', t('payment.errors.GENERIC'));
          } finally {
            setConfirmingId(null);
          }
        },
      },
    ]);
  }

  function handleRefund(order: Order) {
    Alert.alert('HTEasy', t('orders.confirmRefund'), [
      { text: t('seller.form.cancel'), style: 'cancel' },
      {
        text: t('orders.simulateRefund'),
        style: 'destructive',
        onPress: async () => {
          setRefundingId(order.id);
          try {
            await api.post(`/payments/${order.id}/simulate`, {
              event: 'payment.refunded',
            });
            Alert.alert('HTEasy', t('orders.orderRefunded'));
            await loadOrders();
          } catch {
            Alert.alert('HTEasy', t('payment.errors.GENERIC'));
          } finally {
            setRefundingId(null);
          }
        },
      },
    ]);
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <Package size={42} color={colors.brandPrimary} />
        <Text style={styles.emptyTitle}>{t('orders.loginRequiredTitle')}</Text>
        <Text style={styles.emptyDesc}>{t('orders.loginRequiredDesc')}</Text>
        <Pressable
          onPress={() => router.push('/auth/login')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('header.signIn')}</Text>
        </Pressable>
      </View>
    );
  }

  if (loading && !refreshing) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandPrimary} />
        <Text style={styles.emptyDesc}>{t('orders.loading')}</Text>
      </View>
    );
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
            loadOrders();
          }}
        />
      }
    >
      {orders.length === 0 ? (
        <View style={styles.emptyCard}>
          <Package size={38} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>{t('orders.emptyTitle')}</Text>
          <Text style={styles.emptyDesc}>{t('orders.emptyDesc')}</Text>
          <Pressable
            onPress={() => router.push('/(tabs)/catalog')}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>{t('cart.browseCatalog')}</Text>
          </Pressable>
        </View>
      ) : (
        orders.map((order) => {
          const badge = getStatusColors(order.status);
          const isPaid =
            order.payment?.status === 'SUCCEEDED' ||
            order.status === 'PAID' ||
            order.status === 'SHIPPED' ||
            order.status === 'DELIVERED';
          const canPay =
            order.status !== 'CANCELLED' &&
            order.payment &&
            (order.payment.status === 'PENDING' ||
              order.payment.status === 'FAILED');
          const canConfirmReceipt =
            isPaid &&
            order.status !== 'DELIVERED' &&
            order.status !== 'CANCELLED';
          const canReviewItems = order.status === 'DELIVERED';
          const canRefund =
            order.payment?.status === 'SUCCEEDED' &&
            order.status !== 'DELIVERED' &&
            order.status !== 'CANCELLED';

          const stepIndex = order.shipment
            ? SHIPMENT_STEPS.indexOf(order.shipment.status)
            : -1;

          return (
            <View key={order.id} style={styles.card}>
              {/* Cabecalho do pedido */}
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.orderNum}>
                    {t('orders.orderNumber', {
                      id: order.id.slice(0, 8).toUpperCase(),
                    })}
                  </Text>
                  <Text style={styles.dateText}>
                    {new Date(order.createdAt).toLocaleDateString()}
                  </Text>
                </View>

                <View
                  style={[styles.statusBadge, { backgroundColor: badge.bg }]}
                >
                  <Text style={[styles.statusText, { color: badge.text }]}>
                    {t(`orders.status.${order.status}`)}
                  </Text>
                </View>
              </View>

              {/* Tipo de entrega + Diaspora */}
              <View style={styles.metaRow}>
                <View style={styles.metaTag}>
                  {order.fulfillmentType === 'PICKUP' ? (
                    <Store size={12} color={colors.brandPrimary} />
                  ) : (
                    <Truck size={12} color={colors.brandPrimary} />
                  )}
                  <Text style={styles.metaTagText}>
                    {t(`orders.fulfillment.${order.fulfillmentType}`)}
                  </Text>
                </View>

                {order.isGiftForOther && (
                  <View style={styles.giftTag}>
                    <Gift size={12} color={colors.brandSecondary} />
                    <Text style={styles.giftTagText}>
                      {t('orders.giftBadge')}
                    </Text>
                  </View>
                )}
              </View>

              {/* Itens clicaveis + botao de avaliar quando entregue/confirmado */}
              <View style={styles.itemsList}>
                {order.items.map((item) => {
                  const img = item.product.images?.[0]?.url;
                  return (
                    <View key={item.id} style={styles.itemBlock}>
                      <Pressable
                        onPress={() => openProduct(item.product.slug)}
                        style={({ pressed }) => [
                          styles.itemRow,
                          pressed && { opacity: 0.7 },
                        ]}
                      >
                        <View style={styles.thumbBox}>
                          {img ? (
                            <Image
                              source={{ uri: img }}
                              style={styles.thumb}
                              resizeMode="contain"
                            />
                          ) : (
                            <Package size={18} color={colors.textMuted} />
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle} numberOfLines={2}>
                            {item.product.title}
                          </Text>
                          <Text style={styles.itemSub}>
                            {t('orders.quantityShort', {
                              count: item.quantity,
                            })}{' '}
                            | {formatPrice(item.unitPriceCents)}
                          </Text>
                        </View>
                        <ChevronRight size={18} color={colors.textMuted} />
                      </Pressable>

                      {canReviewItems && (
                        <Pressable
                          onPress={() => openProduct(item.product.slug)}
                          style={styles.reviewBtn}
                        >
                          <Star size={14} color="#d97706" fill="#f59e0b" />
                          <Text style={styles.reviewBtnText}>
                            {t('orders.rateProduct')}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>

              {/* Destinatario / Endereco */}
              {(order.recipientName || order.shippingAddress) && (
                <View style={styles.addressBox}>
                  {order.recipientName ? (
                    <Text style={styles.addressText}>
                      <Text style={styles.boldLabel}>
                        {t('orders.recipientLabel')}:{' '}
                      </Text>
                      {order.recipientName}
                      {order.recipientPhone ? ` (${order.recipientPhone})` : ''}
                    </Text>
                  ) : null}
                  {order.shippingAddress ? (
                    <View style={styles.locationRow}>
                      <MapPin size={13} color={colors.textMuted} />
                      <Text style={[styles.addressText, { flex: 1 }]}>
                        {order.shippingAddress}
                      </Text>
                    </View>
                  ) : null}
                </View>
              )}

              {/* Codigo de retirada (PICKUP) */}
              {order.fulfillmentType === 'PICKUP' && (
                <View style={styles.pickupSection}>
                  {order.pickedUpAt ? (
                    <View style={styles.pickedUpRow}>
                      <CheckCircle2 size={16} color={colors.success} />
                      <Text style={styles.pickedUpText}>
                        {t('orders.pickupCompleted', {
                          date: new Date(order.pickedUpAt).toLocaleDateString(),
                        })}
                      </Text>
                    </View>
                  ) : isPaid && order.pickupCode ? (
                    <View style={styles.pickupCodeCard}>
                      <Text style={styles.pickupTitle}>
                        {t('orders.pickupCodeTitle')}
                      </Text>
                      <Text style={styles.pickupCode}>{order.pickupCode}</Text>
                      <Text style={styles.pickupHint}>
                        {t('orders.pickupCodeHint')}
                      </Text>
                      <View style={styles.shareRow}>
                        <Pressable
                          onPress={() => handleShareWhatsApp(order)}
                          style={styles.waBtn}
                        >
                          <MessageCircle size={15} color="#ffffff" />
                          <Text style={styles.waBtnText}>
                            {t('orders.shareWhatsApp')}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            Share.share({
                              message: buildWhatsAppMessage(order),
                            })
                          }
                          style={styles.shareIconBtn}
                        >
                          <Share2 size={15} color={colors.brandPrimary} />
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.pendingHint}>
                      {t('orders.pickupPendingPayment')}
                    </Text>
                  )}
                </View>
              )}

              {/* Rastreamento de entrega (DELIVERY) */}
              {order.fulfillmentType === 'DELIVERY' &&
                order.shipment &&
                order.status !== 'CANCELLED' && (
                  <View style={styles.shipmentBox}>
                    <View style={styles.shipmentHeader}>
                      <Text style={styles.shipmentTitle}>
                        {t('shipment.title')}
                      </Text>
                      <Text style={styles.shipmentStatus}>
                        {t(`shipment.status.${order.shipment.status}`)}
                      </Text>
                    </View>

                    {stepIndex >= 0 && (
                      <View style={styles.progressTrack}>
                        {SHIPMENT_STEPS.map((st, idx) => (
                          <View
                            key={st}
                            style={[
                              styles.progressSeg,
                              idx <= stepIndex && styles.progressSegActive,
                            ]}
                          />
                        ))}
                      </View>
                    )}

                    <Text style={styles.shipmentMeta}>
                      {order.shipment.carrier
                        ? `${order.shipment.carrier} | `
                        : ''}
                      {order.shipment.trackingCode || t('shipment.noTracking')}
                    </Text>
                  </View>
                )}

              {/* Pagamento e Total */}
              <View style={styles.footerRow}>
                <View style={{ flex: 1 }}>
                  {order.payment && (
                    <View style={styles.paymentRow}>
                      <CreditCard size={13} color={colors.textMuted} />
                      <Text style={styles.paymentText}>
                        {order.payment.provider} |{' '}
                        {t(`payment.status.${order.payment.status}`)}
                      </Text>
                    </View>
                  )}
                  {order.payment?.currency === 'HTG' && (
                    <Text style={styles.htgPaidText}>
                      {t('orders.paidInCurrency', {
                        amount: formatCurrency(
                          order.payment.chargedAmountCents,
                          'HTG'
                        ),
                      })}
                    </Text>
                  )}
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.totalLabel}>{t('orders.total')}</Text>
                  <Text style={styles.totalValue}>
                    {formatPrice(order.totalCents)}
                  </Text>
                </View>
              </View>

              {/* Acoes (Confirmar recebimento / Pagar agora / Reembolso Sandbox) */}
              {canConfirmReceipt && (
                <Pressable
                  disabled={confirmingId === order.id}
                  onPress={() => handleConfirmReceipt(order)}
                  style={[
                    styles.confirmReceiptBtn,
                    confirmingId === order.id && { opacity: 0.6 },
                  ]}
                >
                  <CheckCircle2 size={16} color="#ffffff" />
                  <Text style={styles.confirmReceiptText}>
                    {confirmingId === order.id
                      ? t('orders.confirmingReceipt')
                      : t('orders.confirmReceiptButton')}
                  </Text>
                </Pressable>
              )}

              {(canPay || canRefund) && (
                <View style={styles.actionsRow}>
                  {canPay && (
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/payment/[orderId]',
                          params: { orderId: order.id },
                        })
                      }
                      style={styles.payNowBtn}
                    >
                      <Text style={styles.payNowText}>
                        {t('orders.payNow')}
                      </Text>
                    </Pressable>
                  )}

                  {canRefund && (
                    <Pressable
                      disabled={refundingId === order.id}
                      onPress={() => handleRefund(order)}
                      style={styles.refundBtn}
                    >
                      <RotateCcw size={14} color={colors.danger} />
                      <Text style={styles.refundText}>
                        {t('orders.simulateRefund')}
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 28 },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  emptyDesc: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderNum: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  dateText: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  statusBadge: {
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusText: { fontSize: 11, fontWeight: '800' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#f3f4f6',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  metaTagText: { fontSize: 11, fontWeight: '700', color: colors.textPrimary },
  giftTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.brandLight,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  giftTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.brandSecondary,
  },
  itemsList: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    gap: 10,
  },
  itemBlock: { gap: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumbBox: {
    width: 48,
    height: 48,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f9fafb',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  thumb: { width: '100%', height: '100%' },
  itemTitle: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  itemSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  reviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#fcd34d',
    borderRadius: 6,
    paddingVertical: 8,
  },
  reviewBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#92400e',
  },
  addressBox: {
    backgroundColor: '#f9fafb',
    borderRadius: 6,
    padding: 10,
    gap: 4,
  },
  locationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  addressText: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  boldLabel: { fontWeight: '700', color: colors.textPrimary },
  pickupSection: { gap: 6 },
  pickedUpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 10,
  },
  pickedUpText: { fontSize: 12, fontWeight: '700', color: colors.success },
  pickupCodeCard: {
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 12,
    alignItems: 'center',
    gap: 6,
  },
  pickupTitle: { fontSize: 12, fontWeight: '700', color: '#166534' },
  pickupCode: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 2,
    color: '#14532d',
  },
  pickupHint: { fontSize: 11, color: '#166534', textAlign: 'center' },
  shareRow: { flexDirection: 'row', gap: 8, width: '100%', marginTop: 4 },
  waBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#16a34a',
    borderRadius: 6,
    paddingVertical: 9,
  },
  waBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  shareIconBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  pendingHint: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.warning,
    backgroundColor: colors.warningBg,
    borderRadius: 6,
    padding: 10,
  },
  shipmentBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 10,
    gap: 6,
  },
  shipmentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  shipmentTitle: { fontSize: 12, fontWeight: '800', color: colors.textPrimary },
  shipmentStatus: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  progressTrack: { flexDirection: 'row', gap: 4 },
  progressSeg: {
    flex: 1,
    height: 5,
    borderRadius: 2,
    backgroundColor: '#e5e7eb',
  },
  progressSegActive: { backgroundColor: colors.brandPrimary },
  shipmentMeta: { fontSize: 11, color: colors.textMuted },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  paymentRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  paymentText: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
  htgPaidText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
    marginTop: 2,
  },
  totalLabel: { fontSize: 11, color: colors.textMuted },
  totalValue: { fontSize: 17, fontWeight: '900', color: colors.textPrimary },
  confirmReceiptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#16a34a',
    borderRadius: 6,
    paddingVertical: 11,
  },
  confirmReceiptText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  actionsRow: { flexDirection: 'row', gap: 8 },
  payNowBtn: {
    flex: 1,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  payNowText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  refundBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 6,
    paddingVertical: 9,
  },
  refundText: { color: colors.danger, fontSize: 12, fontWeight: '700' },
});