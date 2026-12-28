import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Gift,
  MessageCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';
import {
  extractApiErrorCode,
  resolveIdempotencyKey,
  shouldResetIdempotencyKeyOnError,
  type IdempotencySlot,
} from '../../lib/idempotency';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { colors } from '../../theme/colors';
import type {
  Currency,
  Order,
  PaymentProvider,
  PaymentStatusResponse,
} from '../../types';

const ALL_PROVIDERS: PaymentProvider[] = [
  'MONCASH',
  'NATCASH',
  'HAITI_CARD',
  'STRIPE',
  'PAYPAL',
  'CASHAPP',
];

export default function PaymentCheckoutScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { htgRate } = useCurrency();
  const { refreshNotifications } = useNotifications();

  const [order, setOrder] = useState<Order | null>(null);
  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [provider, setProvider] = useState<PaymentProvider>('MONCASH');
  const [cardCurrency, setCardCurrency] = useState<Currency>('HTG');
  const [payerPhone, setPayerPhone] = useState('');
  const [pin, setPin] = useState('1234');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paymentIdempotencyRef = useRef<IdempotencySlot | null>(null);

  const mapError = useCallback(
    (err: unknown) => {
      const code = extractApiErrorCode(err);
      if (code) {
        return t(`payment.errors.${code}`, {
          defaultValue: t(`financialErrors.${code}`, {
            defaultValue: t('payment.errors.GENERIC'),
          }),
        });
      }
      const hasResponse = Boolean(
        (err as { response?: unknown } | undefined)?.response
      );
      return hasResponse
        ? t('payment.errors.GENERIC')
        : t('financialErrors.NETWORK_ERROR');
    },
    [t]
  );

  const fetchServerStatus = useCallback(async (targetOrderId: string) => {
    const { data } = await api.get<PaymentStatusResponse>(
      `/payments/${targetOrderId}/status`
    );
    setPaymentStatus(data);
    setOrder((prev) =>
      prev
        ? {
            ...prev,
            status: data.orderStatus,
            payment: prev.payment
              ? {
                  ...prev.payment,
                  provider: data.payment.provider,
                  status: data.payment.status,
                  currency: data.payment.currency,
                  chargedAmountCents: data.payment.chargedAmountCents,
                  exchangeRate:
                    data.payment.exchangeRate ?? prev.payment.exchangeRate,
                  failureReason: data.payment.failureReason ?? null,
                }
              : prev.payment,
          }
        : prev
    );
    return data;
  }, []);

  const loadOrderAndStatus = useCallback(async () => {
    if (!orderId) return;
    try {
      const [orderRes, statusRes] = await Promise.all([
        api.get<{ order: Order }>(`/orders/${orderId}`),
        api.get<PaymentStatusResponse>(`/payments/${orderId}/status`),
      ]);
      setOrder(orderRes.data.order);
      setPaymentStatus(statusRes.data);
      setProvider(statusRes.data.payment.provider);
      setCardCurrency(statusRes.data.payment.currency);
      if (orderRes.data.order.payment?.payerPhone) {
        setPayerPhone(orderRes.data.order.payment.payerPhone);
      }
    } catch (err) {
      setError(mapError(err));
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [orderId, mapError]);

  useEffect(() => {
    loadOrderAndStatus();
  }, [loadOrderAndStatus]);

  // Re-check server truth when app returns from background (never auto-charge)
  useEffect(() => {
    if (!orderId) return;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        fetchServerStatus(orderId).catch(() => {});
      }
    });
    return () => {
      subscription.remove();
    };
  }, [orderId, fetchServerStatus]);

  async function handleManualCheck() {
    if (!orderId) return;
    setCheckingStatus(true);
    setError(null);
    try {
      await fetchServerStatus(orderId);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setCheckingStatus(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandPrimary} />
        <Text style={styles.mutedText}>
          {t('payment.recovery.checkingStatus')}
        </Text>
      </View>
    );
  }

  if (!order || !order.payment || !paymentStatus) {
    return (
      <View style={styles.center}>
        <Text style={styles.mutedText}>{t('payment.notFound')}</Text>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <Pressable
          onPress={() => router.replace('/(tabs)/orders')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('payment.backToOrders')}</Text>
        </Pressable>
      </View>
    );
  }

  const recoveryState = paymentStatus.recoveryState;
  const isPaid = recoveryState === 'CONFIRMED';
  const isConfirming = recoveryState === 'CONFIRMING';
  const isRefunded = recoveryState === 'REFUNDED';
  const isCancelled = paymentStatus.orderStatus === 'CANCELLED';
  const isFailed =
    recoveryState === 'NOT_CHARGED' &&
    paymentStatus.payment.status === 'FAILED' &&
    !isCancelled;
  const canAttemptPayment =
    recoveryState === 'NOT_CHARGED' && !isCancelled && !isRefunded;

  const isMobileWallet = provider === 'MONCASH' || provider === 'NATCASH';
  const isHaitiCard = provider === 'HAITI_CARD';
  const activeCurrency: Currency = isMobileWallet
    ? 'HTG'
    : isHaitiCard
      ? cardCurrency
      : 'USD';

  const rateToUse = paymentStatus.payment.exchangeRate || htgRate;
  const chargeCents =
    activeCurrency === 'HTG'
      ? Math.round(order.totalCents * rateToUse)
      : order.totalCents;
  const formattedCharge = formatCurrency(chargeCents, activeCurrency);
  const providerShort = provider === 'MONCASH' ? 'MonCash' : 'NatCash';

  async function handleSimulate(event: 'payment.succeeded' | 'payment.failed') {
    if (!order || !canAttemptPayment) return;
    setError(null);

    if (event === 'payment.succeeded' && isMobileWallet && !payerPhone.trim()) {
      setError(t('payment.errors.PHONE_REQUIRED', { provider: providerShort }));
      return;
    }

    setProcessing(true);
    const payload = {
      event,
      provider,
      currency: activeCurrency,
      payerPhone: isMobileWallet ? payerPhone.trim() : undefined,
    };
    const slot = resolveIdempotencyKey(paymentIdempotencyRef.current, {
      orderId: order.id,
      ...payload,
    });
    paymentIdempotencyRef.current = slot;

    try {
      await api.post(`/payments/${order.id}/simulate`, payload, {
        headers: {
          'Idempotency-Key': slot.key,
        },
      });
      paymentIdempotencyRef.current = null;
      await loadOrderAndStatus();

      if (event === 'payment.succeeded') {
        refreshNotifications(true);
        if (order.fulfillmentType !== 'PICKUP') {
          Alert.alert('HTEasy', t('orders.orderPaid'), [
            {
              text: t('payment.backToOrders'),
              onPress: () => router.replace('/(tabs)/orders'),
            },
          ]);
        }
      }
    } catch (err) {
      const hasResponse = Boolean(
        (err as { response?: unknown } | undefined)?.response
      );
      if (shouldResetIdempotencyKeyOnError(err)) {
        paymentIdempotencyRef.current = null;
      }
      setError(mapError(err));
      if (!hasResponse) {
        await fetchServerStatus(order.id).catch(() => {});
      }
    } finally {
      setProcessing(false);
    }
  }

  function buildWhatsAppMessage(): string {
    if (!order) return '';
    return t('orders.whatsappMessage', {
      recipient: order.recipientName || '',
      order: order.id.slice(0, 8).toUpperCase(),
      code: order.pickupCode || '',
      location: order.shippingAddress || '',
    });
  }

  async function handleShareWhatsApp() {
    if (!order) return;
    const message = buildWhatsAppMessage();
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

  async function handleNativeShare() {
    const message = buildWhatsAppMessage();
    await Share.share({ message });
  }

  const recoveryStyle = isPaid
    ? { bg: '#f0fdf4', border: '#bbf7d0', fg: '#166534' }
    : isConfirming
      ? { bg: '#eff6ff', border: '#bfdbfe', fg: '#1e40af' }
      : isRefunded || isCancelled
        ? { bg: '#f3f4f6', border: '#d1d5db', fg: '#374151' }
        : isFailed
          ? { bg: '#fef2f2', border: '#fecaca', fg: '#991b1b' }
          : { bg: '#fffbeb', border: '#fcd34d', fg: '#92400e' };

  return (
    <>
      <Stack.Screen options={{ title: t('payment.title') }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          {/* Interrupted Payment Recovery Banner */}
          <View
            style={[
              styles.recoveryCard,
              {
                backgroundColor: recoveryStyle.bg,
                borderColor: recoveryStyle.border,
              },
            ]}
          >
            <View style={styles.recoveryTop}>
              {isPaid ? (
                <CheckCircle2 size={18} color={recoveryStyle.fg} />
              ) : isConfirming ? (
                <Clock size={18} color={recoveryStyle.fg} />
              ) : isRefunded || isCancelled || isFailed ? (
                <XCircle size={18} color={recoveryStyle.fg} />
              ) : (
                <AlertTriangle size={18} color={recoveryStyle.fg} />
              )}
              <View style={{ flex: 1, gap: 3 }}>
                <Text
                  style={[styles.recoveryTitle, { color: recoveryStyle.fg }]}
                >
                  {isPaid
                    ? t('payment.recovery.confirmedTitle')
                    : isConfirming
                      ? t('payment.recovery.confirmingTitle')
                      : isRefunded
                        ? t('payment.recovery.refundedTitle')
                        : isCancelled
                          ? t('payment.recovery.cancelledTitle')
                          : isFailed
                            ? t('payment.recovery.notChargedFailedTitle')
                            : t('payment.recovery.notChargedPendingTitle')}
                </Text>
                <Text
                  style={[styles.recoveryBody, { color: recoveryStyle.fg }]}
                >
                  {isPaid
                    ? t('payment.recovery.confirmedBody')
                    : isConfirming
                      ? t('payment.recovery.confirmingBody')
                      : isRefunded
                        ? t('payment.recovery.refundedBody')
                        : isCancelled
                          ? t('payment.recovery.cancelledBody')
                          : isFailed
                            ? paymentStatus.payment.failureReason ||
                              t('payment.recovery.notChargedFailedBody')
                            : t('payment.recovery.notChargedPendingBody')}
                </Text>
                <Text
                  style={[styles.recoveryTime, { color: recoveryStyle.fg }]}
                >
                  {t('payment.recovery.lastCheckedAt', {
                    time: new Date(
                      paymentStatus.checkedAt
                    ).toLocaleTimeString(),
                  })}
                </Text>
              </View>
            </View>

            <Pressable
              disabled={checkingStatus || processing}
              onPress={handleManualCheck}
              style={[
                styles.recheckBtn,
                { borderColor: recoveryStyle.fg },
                (checkingStatus || processing) && { opacity: 0.6 },
              ]}
            >
              <RefreshCw size={13} color={recoveryStyle.fg} />
              <Text style={[styles.recheckText, { color: recoveryStyle.fg }]}>
                {checkingStatus
                  ? t('payment.recovery.checkingAgain')
                  : t('payment.recovery.checkAgainButton')}
              </Text>
            </Pressable>
          </View>

          {/* Sandbox Notice */}
          <View style={styles.sandboxBanner}>
            <ShieldCheck size={17} color={colors.warning} />
            <Text style={styles.sandboxText}>{t('payment.sandboxBanner')}</Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {isPaid ? (
            <View style={styles.successCard}>
              <View style={styles.successHeader}>
                <CheckCircle2 size={22} color={colors.success} />
                <Text style={styles.successTitle}>
                  {t('payment.alreadyPaid')}
                </Text>
              </View>

              {order.fulfillmentType === 'PICKUP' && order.pickupCode ? (
                <View style={styles.pickupBox}>
                  <Text style={styles.pickupTitle}>
                    {t('orders.pickupCodeTitle')}
                  </Text>
                  <Text style={styles.pickupCode}>{order.pickupCode}</Text>
                  <Text style={styles.pickupHint}>
                    {t('orders.pickupCodeHint')}
                  </Text>

                  <View style={styles.shareRow}>
                    <Pressable
                      onPress={handleShareWhatsApp}
                      style={styles.waBtn}
                    >
                      <MessageCircle size={16} color="#ffffff" />
                      <Text style={styles.waBtnText}>
                        {t('orders.shareWhatsApp')}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handleNativeShare}
                      style={styles.shareBtn}
                    >
                      <Share2 size={16} color={colors.brandPrimary} />
                    </Pressable>
                  </View>
                </View>
              ) : null}

              <Pressable
                onPress={() => router.replace('/(tabs)/orders')}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {t('payment.recovery.viewOrdersButton')}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {(isRefunded || isCancelled) && (
            <Pressable
              onPress={() => router.replace('/(tabs)/orders')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>
                {t('payment.recovery.viewOrdersButton')}
              </Text>
            </Pressable>
          )}

          {/* Order Summary */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {t('orders.orderNumber', {
                id: order.id.slice(0, 8).toUpperCase(),
              })}
            </Text>

            {order.isGiftForOther ? (
              <View style={styles.giftBadge}>
                <Gift size={13} color={colors.brandPrimary} />
                <Text style={styles.giftText}>{t('orders.giftBadge')}</Text>
              </View>
            ) : null}

            {order.recipientName ? (
              <Text style={styles.mutedText}>
                {t('orders.recipientLabel')}: {order.recipientName}
                {order.recipientPhone ? ` (${order.recipientPhone})` : ''}
              </Text>
            ) : null}

            <View style={styles.summaryRow}>
              <Text style={styles.mutedText}>{t('payment.totalToPay')}</Text>
              <Text style={styles.boldValue}>
                {formatPrice(order.totalCents)}
              </Text>
            </View>

            <View style={styles.chargeHighlight}>
              <Text style={styles.chargeLabel}>
                {t('payment.chargedAmountLabel', { currency: activeCurrency })}
              </Text>
              <Text style={styles.chargeAmount}>{formattedCharge}</Text>
              {activeCurrency === 'HTG' ? (
                <Text style={styles.rateHint}>
                  {t('payment.exchangeRateInfo', { rate: rateToUse })}
                </Text>
              ) : null}
            </View>
          </View>

          {canAttemptPayment ? (
            <>
              <Text style={styles.hintText}>
                {t('payment.recovery.retryAllowedHint')}
              </Text>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>
                  {t('payment.chooseProvider')}
                </Text>
                <View style={{ gap: 8 }}>
                  {ALL_PROVIDERS.map((item) => {
                    const active = provider === item;
                    return (
                      <Pressable
                        key={item}
                        onPress={() => {
                          setProvider(item);
                          paymentIdempotencyRef.current = null;
                        }}
                        style={[
                          styles.providerBtn,
                          active && styles.providerBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.providerText,
                            active && styles.providerTextActive,
                          ]}
                        >
                          {t(`payment.providers.${item}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.card}>
                {isMobileWallet ? (
                  <>
                    <Text style={styles.sectionTitle}>
                      {t('payment.mobileWalletTitle', {
                        provider: providerShort,
                      })}
                    </Text>

                    <View style={styles.field}>
                      <Text style={styles.label}>
                        {t('payment.mobilePhoneLabel', {
                          provider: providerShort,
                        })}
                      </Text>
                      <TextInput
                        value={payerPhone}
                        onChangeText={(txt) => {
                          setPayerPhone(txt);
                          paymentIdempotencyRef.current = null;
                        }}
                        keyboardType="phone-pad"
                        placeholder={t('payment.mobilePhonePlaceholder')}
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                    </View>

                    <View style={styles.field}>
                      <Text style={styles.label}>
                        {t('payment.mobilePinLabel')}
                      </Text>
                      <TextInput
                        value={pin}
                        onChangeText={setPin}
                        keyboardType="number-pad"
                        maxLength={4}
                        secureTextEntry
                        style={styles.input}
                      />
                      <Text style={styles.hintText}>
                        {t('payment.mobilePinHint')}
                      </Text>
                    </View>
                  </>
                ) : null}

                {isHaitiCard ? (
                  <>
                    <Text style={styles.sectionTitle}>
                      {t('payment.cardTitle')}
                    </Text>

                    <View style={styles.currencyRow}>
                      {(['HTG', 'USD'] as Currency[]).map((curr) => (
                        <Pressable
                          key={curr}
                          onPress={() => {
                            setCardCurrency(curr);
                            paymentIdempotencyRef.current = null;
                          }}
                          style={[
                            styles.currencyBtn,
                            cardCurrency === curr && styles.currencyBtnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.currencyText,
                              cardCurrency === curr &&
                                styles.currencyTextActive,
                            ]}
                          >
                            {curr}
                          </Text>
                        </Pressable>
                      ))}
                    </View>

                    <View style={styles.field}>
                      <Text style={styles.label}>
                        {t('payment.cardNumberLabel')}
                      </Text>
                      <TextInput
                        value={cardNumber}
                        onChangeText={setCardNumber}
                        keyboardType="number-pad"
                        placeholder="4242 4242 4242 4242"
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                    </View>

                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={styles.label}>
                          {t('payment.cardExpiryLabel')}
                        </Text>
                        <TextInput
                          value={cardExpiry}
                          onChangeText={setCardExpiry}
                          placeholder="12/29"
                          placeholderTextColor={colors.textMuted}
                          style={styles.input}
                        />
                      </View>
                      <View style={[styles.field, { flex: 1 }]}>
                        <Text style={styles.label}>
                          {t('payment.cardCvvLabel')}
                        </Text>
                        <TextInput
                          value={cardCvv}
                          onChangeText={setCardCvv}
                          keyboardType="number-pad"
                          maxLength={4}
                          placeholder="123"
                          placeholderTextColor={colors.textMuted}
                          style={styles.input}
                        />
                      </View>
                    </View>

                    <Text style={styles.hintText}>
                      {t('payment.cardSandboxHint')}
                    </Text>
                  </>
                ) : null}

                {!isMobileWallet && !isHaitiCard ? (
                  <Text style={styles.mutedText}>
                    {t('payment.walletRedirectHint', { provider })}
                  </Text>
                ) : null}

                <Pressable
                  disabled={processing || checkingStatus}
                  onPress={() => handleSimulate('payment.succeeded')}
                  style={[
                    styles.approveBtn,
                    (processing || checkingStatus) && { opacity: 0.6 },
                  ]}
                >
                  <CheckCircle2 size={18} color="#ffffff" />
                  <Text style={styles.approveBtnText}>
                    {processing
                      ? t('payment.processing')
                      : t('payment.approveButton', { amount: formattedCharge })}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={processing || checkingStatus}
                  onPress={() => handleSimulate('payment.failed')}
                  style={styles.declineBtn}
                >
                  <XCircle size={16} color={colors.danger} />
                  <Text style={styles.declineBtnText}>
                    {t('payment.declineButton')}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : null}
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
  recoveryCard: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 13,
    gap: 10,
  },
  recoveryTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  recoveryTitle: { fontSize: 13, fontWeight: '800' },
  recoveryBody: { fontSize: 12, lineHeight: 17 },
  recoveryTime: { fontSize: 11, opacity: 0.8 },
  recheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.75)',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  recheckText: { fontSize: 12, fontWeight: '700' },
  sandboxBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.warningBg,
    borderRadius: 6,
    padding: 12,
  },
  sandboxText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#92400e',
    lineHeight: 17,
  },
  errorBox: { backgroundColor: colors.dangerBg, borderRadius: 6, padding: 12 },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  successCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    padding: 16,
    gap: 12,
  },
  successHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  successTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: colors.success,
  },
  pickupBox: {
    backgroundColor: colors.successBg,
    borderRadius: 8,
    padding: 14,
    gap: 8,
    alignItems: 'center',
  },
  pickupTitle: { fontSize: 12, fontWeight: '700', color: '#166534' },
  pickupCode: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 2,
    color: '#14532d',
  },
  pickupHint: {
    fontSize: 12,
    color: '#166534',
    textAlign: 'center',
    lineHeight: 17,
  },
  shareRow: { flexDirection: 'row', gap: 8, width: '100%', marginTop: 4 },
  waBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#16a34a',
    borderRadius: 6,
    paddingVertical: 11,
  },
  waBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  shareBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 10,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  giftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: colors.brandLight,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  giftText: { fontSize: 11, fontWeight: '700', color: colors.brandPrimary },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  boldValue: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  chargeHighlight: {
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    padding: 12,
    gap: 3,
  },
  chargeLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandSecondary,
  },
  chargeAmount: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.brandPrimary,
    fontVariant: ['tabular-nums'],
  },
  rateHint: { fontSize: 11, color: colors.textSecondary },
  providerBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  providerBtnActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandLight,
  },
  providerText: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  providerTextActive: { color: colors.brandPrimary, fontWeight: '800' },
  currencyRow: { flexDirection: 'row', gap: 8 },
  currencyBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 9,
    alignItems: 'center',
  },
  currencyBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  currencyText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  currencyTextActive: { color: '#ffffff' },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.textPrimary,
  },
  hintText: { fontSize: 11, color: colors.textMuted },
  mutedText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  approveBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
  },
  approveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  declineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 6,
    paddingVertical: 10,
  },
  declineBtnText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
});