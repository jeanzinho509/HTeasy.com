import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import axios from 'axios';
import {
  CheckCircle2,
  Gift,
  MessageCircle,
  Share2,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { colors } from '../../theme/colors';
import type { Currency, Order, PaymentProvider } from '../../types';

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
  const [loading, setLoading] = useState(true);
  const [provider, setProvider] = useState<PaymentProvider>('MONCASH');
  const [cardCurrency, setCardCurrency] = useState<Currency>('HTG');
  const [payerPhone, setPayerPhone] = useState('');
  const [pin, setPin] = useState('1234');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    try {
      const { data } = await api.get<{ order: Order }>(`/orders/${orderId}`);
      setOrder(data.order);
      if (data.order.payment) {
        setProvider(data.order.payment.provider);
        setCardCurrency(data.order.payment.currency);
        if (data.order.payment.payerPhone) {
          setPayerPhone(data.order.payment.payerPhone);
        }
      }
    } catch {
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandPrimary} />
        <Text style={styles.mutedText}>{t('payment.loading')}</Text>
      </View>
    );
  }

  if (!order || !order.payment) {
    return (
      <View style={styles.center}>
        <Text style={styles.mutedText}>{t('payment.notFound')}</Text>
        <Pressable
          onPress={() => router.replace('/(tabs)/orders')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('payment.backToOrders')}</Text>
        </Pressable>
      </View>
    );
  }

  const isPaid = order.payment.status === 'SUCCEEDED';
  const isCancelled =
    order.status === 'CANCELLED' || order.payment.status === 'REFUNDED';
  const isMobileWallet = provider === 'MONCASH' || provider === 'NATCASH';
  const isHaitiCard = provider === 'HAITI_CARD';
  const activeCurrency: Currency = isMobileWallet
    ? 'HTG'
    : isHaitiCard
      ? cardCurrency
      : 'USD';

  const rateToUse = order.payment.exchangeRate || htgRate;
  const chargeCents =
    activeCurrency === 'HTG'
      ? Math.round(order.totalCents * rateToUse)
      : order.totalCents;
  const formattedCharge = formatCurrency(chargeCents, activeCurrency);
  const providerShort = provider === 'MONCASH' ? 'MonCash' : 'NatCash';

  async function handleSimulate(event: 'payment.succeeded' | 'payment.failed') {
    if (!order) return;
    setError(null);

    if (event === 'payment.succeeded' && isMobileWallet && !payerPhone.trim()) {
      setError(t('payment.errors.PHONE_REQUIRED', { provider: providerShort }));
      return;
    }

    setProcessing(true);
    try {
      await api.post(`/payments/${order.id}/simulate`, {
        event,
        provider,
        currency: activeCurrency,
        payerPhone: isMobileWallet ? payerPhone.trim() : undefined,
      });

      await loadOrder();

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
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setError(
          code
            ? t(`payment.errors.${code}`, {
                defaultValue: t('payment.errors.GENERIC'),
              })
            : t('payment.errors.GENERIC')
        );
      } else {
        setError(t('payment.errors.GENERIC'));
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

  return (
    <>
      <Stack.Screen options={{ title: t('payment.title') }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          {/* Aviso Sandbox */}
          <View style={styles.sandboxBanner}>
            <ShieldCheck size={17} color={colors.warning} />
            <Text style={styles.sandboxText}>{t('payment.sandboxBanner')}</Text>
          </View>

          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Estado pago ou cancelado */}
          {isPaid && (
            <View style={styles.successCard}>
              <View style={styles.successHeader}>
                <CheckCircle2 size={22} color={colors.success} />
                <Text style={styles.successTitle}>
                  {t('payment.alreadyPaid')}
                </Text>
              </View>

              {order.fulfillmentType === 'PICKUP' && order.pickupCode && (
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
              )}

              <Pressable
                onPress={() => router.replace('/(tabs)/orders')}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {t('payment.backToOrders')}
                </Text>
              </Pressable>
            </View>
          )}

          {isCancelled && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>
                {t('payment.alreadyCancelled')}
              </Text>
            </View>
          )}

          {order.payment.status === 'FAILED' && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{t('payment.failedNotice')}</Text>
            </View>
          )}

          {/* Resumo do Pedido */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {t('orders.orderNumber', {
                id: order.id.slice(0, 8).toUpperCase(),
              })}
            </Text>

            {order.isGiftForOther && (
              <View style={styles.giftBadge}>
                <Gift size={13} color={colors.brandPrimary} />
                <Text style={styles.giftText}>{t('orders.giftBadge')}</Text>
              </View>
            )}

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
              {activeCurrency === 'HTG' && (
                <Text style={styles.rateHint}>
                  {t('payment.exchangeRateInfo', { rate: rateToUse })}
                </Text>
              )}
            </View>
          </View>

          {/* Formulário de pagamento (enquanto não pago nem cancelado) */}
          {!isPaid && !isCancelled && (
            <>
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
                        onPress={() => setProvider(item)}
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

              {/* Campos específicos do método */}
              <View style={styles.card}>
                {isMobileWallet && (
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
                        onChangeText={setPayerPhone}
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
                )}

                {isHaitiCard && (
                  <>
                    <Text style={styles.sectionTitle}>
                      {t('payment.cardTitle')}
                    </Text>

                    <View style={styles.currencyRow}>
                      {(['HTG', 'USD'] as Currency[]).map((curr) => (
                        <Pressable
                          key={curr}
                          onPress={() => setCardCurrency(curr)}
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
                )}

                {!isMobileWallet && !isHaitiCard && (
                  <Text style={styles.mutedText}>
                    {t('payment.walletRedirectHint', { provider })}
                  </Text>
                )}

                <Pressable
                  disabled={processing}
                  onPress={() => handleSimulate('payment.succeeded')}
                  style={[styles.approveBtn, processing && { opacity: 0.6 }]}
                >
                  <CheckCircle2 size={18} color="#ffffff" />
                  <Text style={styles.approveBtnText}>
                    {processing
                      ? t('payment.processing')
                      : t('payment.approveButton', { amount: formattedCharge })}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={processing}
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
  boldValue: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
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