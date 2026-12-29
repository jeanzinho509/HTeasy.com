import { useCallback, useEffect, useRef, useState } from 'react';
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
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  Gift,
  MapPin,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';
import { VariantImage } from '../../components/VariantImage';
import {
  resolveIdempotencyKey,
  shouldResetIdempotencyKeyOnError,
  type IdempotencySlot,
} from '../../lib/idempotency';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { colors } from '../../theme/colors';
import type {
  Address,
  AppliedCoupon,
  Currency,
  DiscountType,
  FulfillmentType,
  Order,
  PaymentProvider,
} from '../../types';

const HAITI_PROVIDERS: PaymentProvider[] = ['MONCASH', 'NATCASH', 'HAITI_CARD'];
const INTL_PROVIDERS: PaymentProvider[] = ['STRIPE', 'PAYPAL', 'CASHAPP'];

export default function CartTabScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ coupon?: string }>();
  const { user } = useAuth();
  const { cart, isLoading, refreshCart, updateItem, removeItem, clearCart } =
    useCart();
  const { htgRate } = useCurrency();

  const [fulfillmentType, setFulfillmentType] =
    useState<FulfillmentType>('DELIVERY');
  const [isGiftForOther, setIsGiftForOther] = useState(false);

  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [useManualAddress, setUseManualAddress] = useState(false);
  const [manualAddress, setManualAddress] = useState('');

  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientNote, setRecipientNote] = useState('');

  const [paymentProvider, setPaymentProvider] =
    useState<PaymentProvider>('MONCASH');
  const [cardCurrency, setCardCurrency] = useState<Currency>('HTG');
  const [payerPhone, setPayerPhone] = useState('');

  // Cupom de desconto
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(
    null
  );
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const orderIdempotencyRef = useRef<IdempotencySlot | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      refreshCart();
      api
        .get<{ addresses: Address[] }>('/profile')
        .then((res) => {
          const list = res.data.addresses || [];
          setSavedAddresses(list);
          if (list.length > 0) {
            const def = list.find((a) => a.isDefault) || list[0];
            setSelectedAddressId((prev) => prev || def.id);
          } else {
            setUseManualAddress(true);
          }
        })
        .catch(() => {});
    }, [user, refreshCart])
  );

  useEffect(() => {
    if (typeof params.coupon === 'string' && params.coupon.trim()) {
      setCouponInput(params.coupon.trim().toUpperCase());
      setCouponError(null);
    }
  }, [params.coupon]);

  useEffect(() => {
    setAppliedCoupon(null);
  }, [cart.subtotalCents]);

  useEffect(() => {
    if (!user) return;
    if (user.preferredPaymentProvider) {
      setPaymentProvider(user.preferredPaymentProvider);
    }
    if (!recipientName && user.name) {
      setRecipientName(user.name);
    }
    if (!recipientPhone && user.phone) {
      setRecipientPhone(user.phone);
    }
    if (!payerPhone && user.phone) {
      setPayerPhone(user.phone);
    }
  }, [user]);

  const effectiveShippingCents =
    fulfillmentType === 'PICKUP' ? 0 : cart.shippingCents;
  const discountCents = appliedCoupon?.discountCents ?? 0;
  const effectiveTotalCents = Math.max(
    0,
    cart.subtotalCents + effectiveShippingCents - discountCents
  );

  const isMobileWallet =
    paymentProvider === 'MONCASH' || paymentProvider === 'NATCASH';
  const chargeCurrency: Currency = isMobileWallet
    ? 'HTG'
    : paymentProvider === 'HAITI_CARD'
      ? cardCurrency
      : 'USD';

  const estimatedChargeCents =
    chargeCurrency === 'HTG'
      ? Math.round(effectiveTotalCents * htgRate)
      : effectiveTotalCents;

  const showRecipientFields = isGiftForOther || fulfillmentType === 'PICKUP';

  async function handleValidateCoupon() {
    const clean = couponInput.trim().toUpperCase();
    if (!clean) return;

    setCheckingCoupon(true);
    setCouponError(null);

    try {
      const { data } = await api.post<{
        valid: boolean;
        discountCents: number;
        coupon: {
          code: string;
          description: string;
          discountType: DiscountType;
          discountValue: number;
        };
      }>('/coupons/validate', {
        code: clean,
        subtotalCents: cart.subtotalCents,
      });

      setAppliedCoupon({
        code: data.coupon.code,
        description: data.coupon.description,
        discountType: data.coupon.discountType,
        discountValue: data.coupon.discountValue,
        discountCents: data.discountCents,
      });
      setCouponInput('');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const apiCode = err.response?.data?.code as string | undefined;
        setCouponError(
          apiCode
            ? t(`coupons.errors.${apiCode}`, {
                defaultValue:
                  err.response?.data?.message || t('coupons.errors.GENERIC'),
              })
            : t('coupons.errors.GENERIC')
        );
      } else {
        setCouponError(t('coupons.errors.GENERIC'));
      }
    } finally {
      setCheckingCoupon(false);
    }
  }

  async function handleQuantity(itemId: string, nextQty: number) {
    setBusyItemId(itemId);
    setError(null);
    try {
      if (nextQty <= 0) {
        await removeItem(itemId);
      } else {
        await updateItem(itemId, nextQty);
      }
    } catch {
      setError(t('cart.errors.GENERIC'));
    } finally {
      setBusyItemId(null);
    }
  }

  function handleClearCart() {
    Alert.alert('HTEasy', t('cart.clearCart'), [
      { text: t('seller.form.cancel'), style: 'cancel' },
      {
        text: t('cart.remove'),
        style: 'destructive',
        onPress: () => {
          setAppliedCoupon(null);
          clearCart().catch(() => setError(t('cart.errors.GENERIC')));
        },
      },
    ]);
  }

  async function handleCheckout() {
    setError(null);

    if (fulfillmentType === 'DELIVERY') {
      const hasAddress = useManualAddress
        ? manualAddress.trim().length >= 5
        : Boolean(selectedAddressId);

      if (!hasAddress) {
        setError(t('cart.errors.ADDRESS_REQUIRED'));
        return;
      }
    }

    if (showRecipientFields) {
      if (!recipientName.trim() || !recipientPhone.trim()) {
        setError(t('cart.errors.RECIPIENT_REQUIRED'));
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        fulfillmentType,
        isGiftForOther,
        paymentProvider,
        paymentCurrency: chargeCurrency,
      };

      if (showRecipientFields) {
        payload.recipientName = recipientName.trim();
        payload.recipientPhone = recipientPhone.trim();
        if (recipientNote.trim()) {
          payload.recipientNote = recipientNote.trim();
        }
      }

      if (fulfillmentType === 'DELIVERY') {
        if (useManualAddress || savedAddresses.length === 0) {
          payload.shippingAddress = manualAddress.trim();
        } else {
          payload.addressId = selectedAddressId;
        }
      }

      if (isMobileWallet && payerPhone.trim()) {
        payload.payerPhone = payerPhone.trim();
      }

      if (appliedCoupon) {
        payload.couponCode = appliedCoupon.code;
      }

      const slot = resolveIdempotencyKey(orderIdempotencyRef.current, {
        ...payload,
        cartSubtotalCents: cart.subtotalCents,
        itemIds: cart.items.map((i) => `${i.product.id}:${i.quantity}`),
      });
      orderIdempotencyRef.current = slot;

      const { data } = await api.post<{ order: Order }>('/orders', payload, {
        headers: { 'Idempotency-Key': slot.key },
      });
      orderIdempotencyRef.current = null;
      setAppliedCoupon(null);
      await refreshCart();

      router.push({
        pathname: '/payment/[orderId]',
        params: { orderId: data.order.id },
      });
    } catch (err) {
      if (shouldResetIdempotencyKeyOnError(err)) {
        orderIdempotencyRef.current = null;
      }
      if (axios.isAxiosError(err)) {
        const code =
          (err.response?.data?.error?.code as string | undefined) ||
          (err.response?.data?.code as string | undefined);
        setError(
          code
            ? t(`cart.errors.${code}`, {
                defaultValue: t(`financialErrors.${code}`, {
                  defaultValue: t('cart.errors.GENERIC'),
                }),
              })
            : t('cart.errors.GENERIC')
        );
      } else {
        setError(t('cart.errors.GENERIC'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <ShoppingCart size={42} color={colors.brandPrimary} />
        <Text style={styles.emptyTitle}>{t('cart.loginRequiredTitle')}</Text>
        <Text style={styles.emptyDesc}>{t('cart.loginRequiredDesc')}</Text>
        <Pressable
          onPress={() => router.push('/auth/login')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('header.signIn')}</Text>
        </Pressable>
      </View>
    );
  }

  if (isLoading && cart.items.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandPrimary} />
        <Text style={styles.emptyDesc}>{t('cart.loading')}</Text>
      </View>
    );
  }

  if (cart.items.length === 0) {
    return (
      <View style={styles.center}>
        <ShoppingCart size={42} color={colors.brandPrimary} />
        <Text style={styles.emptyTitle}>{t('cart.emptyTitle')}</Text>
        <Text style={styles.emptyDesc}>{t('cart.emptyDesc')}</Text>
        <Pressable
          onPress={() => router.push('/(tabs)/catalog')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('cart.browseCatalog')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container}>
        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* Itens do carrinho */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>
              {t('cart.itemsLabel', { count: cart.itemCount })}
            </Text>
            <Pressable onPress={handleClearCart}>
              <Text style={styles.clearLink}>{t('cart.clearCart')}</Text>
            </Pressable>
          </View>

          {cart.items.map((item) => {
            const img = item.product.images?.[0]?.url;
            const busy = busyItemId === item.id;
            return (
              <View key={item.id} style={styles.cartItem}>
                <View style={styles.thumbBox}>
                  {img ? (
                    <VariantImage
                      url={img}
                      variant="thumb"
                      style={styles.thumb}
                      resizeMode="contain"
                    />
                  ) : (
                    <Package size={22} color={colors.textMuted} />
                  )}
                </View>

                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {item.product.title}
                  </Text>
                  <Text style={styles.itemPrice}>
                    {formatPrice(item.product.priceCents * item.quantity)}
                  </Text>

                  <View style={styles.itemActions}>
                    <View style={styles.stepper}>
                      <Pressable
                        disabled={busy}
                        onPress={() =>
                          handleQuantity(item.id, item.quantity - 1)
                        }
                        style={styles.stepBtn}
                      >
                        <Minus size={14} color={colors.textPrimary} />
                      </Pressable>
                      <Text style={styles.qtyValue}>{item.quantity}</Text>
                      <Pressable
                        disabled={busy || item.quantity >= item.product.stock}
                        onPress={() =>
                          handleQuantity(item.id, item.quantity + 1)
                        }
                        style={styles.stepBtn}
                      >
                        <Plus size={14} color={colors.textPrimary} />
                      </Pressable>
                    </View>

                    <Pressable
                      disabled={busy}
                      onPress={() => handleQuantity(item.id, 0)}
                      style={styles.removeBtn}
                    >
                      <Trash2 size={15} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}
        </View>

        {/* Entrega no Haiti vs Retirada gratis */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('cart.fulfillmentLabel')}</Text>

          <Pressable
            onPress={() => setFulfillmentType('DELIVERY')}
            style={[
              styles.choiceCard,
              fulfillmentType === 'DELIVERY' && styles.choiceCardActive,
            ]}
          >
            <Truck
              size={18}
              color={
                fulfillmentType === 'DELIVERY'
                  ? colors.brandPrimary
                  : colors.textMuted
              }
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.choiceTitle}>
                {t('cart.fulfillmentDelivery')}
              </Text>
              <Text style={styles.choiceDesc}>
                {t('cart.fulfillmentDeliveryDesc')}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => setFulfillmentType('PICKUP')}
            style={[
              styles.choiceCard,
              fulfillmentType === 'PICKUP' && styles.choiceCardActive,
            ]}
          >
            <Store
              size={18}
              color={
                fulfillmentType === 'PICKUP'
                  ? colors.brandPrimary
                  : colors.textMuted
              }
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.choiceTitle}>
                {t('cart.fulfillmentPickup')}
              </Text>
              <Text style={styles.choiceDesc}>
                {t('cart.fulfillmentPickupDesc')}
              </Text>
            </View>
          </Pressable>

          {fulfillmentType === 'PICKUP' && (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{t('cart.pickupInfoNotice')}</Text>
            </View>
          )}
        </View>

        {/* Modo Diaspora + Destinatario no Haiti */}
        <View style={styles.card}>
          <View style={styles.diasporaRow}>
            <Gift size={18} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.choiceTitle}>{t('cart.diasporaToggle')}</Text>
              <Text style={styles.choiceDesc}>{t('cart.diasporaHint')}</Text>
            </View>
            <Switch
              value={isGiftForOther}
              onValueChange={(next) => {
                setIsGiftForOther(next);
                if (next) {
                  setRecipientName('');
                  setRecipientPhone('');
                } else if (user) {
                  setRecipientName(user.name || '');
                  setRecipientPhone(user.phone || '');
                }
              }}
              trackColor={{ false: '#d1d5db', true: colors.brandLight }}
              thumbColor={isGiftForOther ? colors.brandPrimary : '#f3f4f6'}
            />
          </View>

          {showRecipientFields && (
            <View style={styles.formGroup}>
              <Text style={styles.subSectionTitle}>
                {t('cart.recipientSectionTitle')}
              </Text>

              <View style={styles.field}>
                <Text style={styles.label}>{t('cart.recipientNameLabel')}</Text>
                <TextInput
                  value={recipientName}
                  onChangeText={setRecipientName}
                  placeholder={t('cart.recipientNamePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('cart.recipientPhoneLabel')}
                </Text>
                <TextInput
                  value={recipientPhone}
                  onChangeText={setRecipientPhone}
                  keyboardType="phone-pad"
                  placeholder={t('cart.recipientPhonePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>{t('cart.recipientNoteLabel')}</Text>
                <TextInput
                  value={recipientNote}
                  onChangeText={setRecipientNote}
                  placeholder={t('cart.recipientNotePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>
            </View>
          )}
        </View>

        {/* Endereco de entrega (apenas quando DELIVERY) */}
        {fulfillmentType === 'DELIVERY' && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.sectionTitle}>{t('cart.addressLabel')}</Text>
              {savedAddresses.length > 0 && (
                <Pressable
                  onPress={() => setUseManualAddress((prev) => !prev)}
                >
                  <Text style={styles.linkText}>
                    {useManualAddress
                      ? t('cart.useSavedAddress')
                      : t('cart.useManualAddress')}
                  </Text>
                </Pressable>
              )}
            </View>

            {!useManualAddress && savedAddresses.length > 0 ? (
              <View style={{ gap: 8 }}>
                {savedAddresses.map((addr) => {
                  const selected = selectedAddressId === addr.id;
                  return (
                    <Pressable
                      key={addr.id}
                      onPress={() => setSelectedAddressId(addr.id)}
                      style={[
                        styles.choiceCard,
                        selected && styles.choiceCardActive,
                      ]}
                    >
                      <MapPin
                        size={16}
                        color={
                          selected ? colors.brandPrimary : colors.textMuted
                        }
                      />
                      <View style={{ flex: 1 }}>
                        <View style={styles.addrTitleRow}>
                          <Text style={styles.choiceTitle}>{addr.label}</Text>
                          {addr.isDefault && (
                            <View style={styles.badge}>
                              <Text style={styles.badgeText}>
                                {t('cart.defaultBadge')}
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.choiceDesc}>
                          {addr.recipientName} | {addr.street}, {addr.city}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <TextInput
                value={manualAddress}
                onChangeText={setManualAddress}
                multiline
                numberOfLines={2}
                placeholder={t('cart.addressPlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { minHeight: 62, textAlignVertical: 'top' }]}
              />
            )}
          </View>
        )}

        {/* Metodos de pagamento (Haiti + Internacional) */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            {t('cart.paymentMethodLabel')}
          </Text>

          <Text style={styles.groupLabel}>{t('cart.haitiLocalGroup')}</Text>
          <View style={{ gap: 8 }}>
            {HAITI_PROVIDERS.map((provider) => {
              const active = paymentProvider === provider;
              return (
                <Pressable
                  key={provider}
                  onPress={() => setPaymentProvider(provider)}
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
                    {t(`payment.providers.${provider}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.groupLabel, { marginTop: 6 }]}>
            {t('cart.internationalGroup')}
          </Text>
          <View style={{ gap: 8 }}>
            {INTL_PROVIDERS.map((provider) => {
              const active = paymentProvider === provider;
              return (
                <Pressable
                  key={provider}
                  onPress={() => setPaymentProvider(provider)}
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
                    {t(`payment.providers.${provider}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {paymentProvider === 'HAITI_CARD' && (
            <View style={styles.field}>
              <Text style={styles.label}>{t('cart.cardCurrencyLabel')}</Text>
              <View style={styles.currencyToggleRow}>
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
                        cardCurrency === curr && styles.currencyTextActive,
                      ]}
                    >
                      {curr}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {isMobileWallet && (
            <View style={styles.field}>
              <Text style={styles.label}>
                {t('cart.payerPhoneLabel', {
                  provider:
                    paymentProvider === 'MONCASH' ? 'MonCash' : 'NatCash',
                })}
              </Text>
              <TextInput
                value={payerPhone}
                onChangeText={setPayerPhone}
                keyboardType="phone-pad"
                placeholder={t('cart.payerPhonePlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          )}
        </View>

        {/* Cupom de desconto */}
        <View style={styles.card}>
          <View style={styles.couponTitleRow}>
            <Tag size={16} color={colors.brandPrimary} />
            <Text style={styles.sectionTitle}>
              {t('coupons.label', { defaultValue: 'Kòd koupon rabè' })}
            </Text>
          </View>

          {appliedCoupon ? (
            <View style={styles.appliedCouponBox}>
              <View style={{ flex: 1 }}>
                <Text style={styles.appliedCouponTitle}>
                  {t('coupons.appliedNotice', {
                    code: appliedCoupon.code,
                    amount: formatPrice(appliedCoupon.discountCents),
                  })}
                </Text>
                <Text style={styles.appliedCouponDesc}>
                  {appliedCoupon.description}
                </Text>
              </View>
              <Pressable
                onPress={() => setAppliedCoupon(null)}
                style={styles.removeCouponBtn}
              >
                <X size={14} color={colors.success} />
                <Text style={styles.removeCouponText}>
                  {t('coupons.remove')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.couponInputRow}>
              <TextInput
                value={couponInput}
                onChangeText={(text) => {
                  setCouponInput(text.toUpperCase());
                  if (couponError) setCouponError(null);
                }}
                autoCapitalize="characters"
                placeholder={t('coupons.placeholder', {
                  defaultValue: 'HTEASY10',
                })}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1 }]}
              />
              <Pressable
                onPress={handleValidateCoupon}
                disabled={checkingCoupon || !couponInput.trim()}
                style={[
                  styles.applyCouponBtn,
                  (checkingCoupon || !couponInput.trim()) && { opacity: 0.5 },
                ]}
              >
                <Text style={styles.applyCouponText}>
                  {checkingCoupon ? t('coupons.applying') : t('coupons.apply')}
                </Text>
              </Pressable>
            </View>
          )}

          {couponError && (
            <Text style={styles.couponErrorText}>{couponError}</Text>
          )}
        </View>

        {/* Resumo do pedido */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('cart.summaryTitle')}</Text>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {t('cart.itemsLabel', { count: cart.itemCount })}
            </Text>
            <Text style={styles.summaryValue}>
              {formatPrice(cart.subtotalCents)}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{t('cart.shippingLabel')}</Text>
            <Text
              style={[
                styles.summaryValue,
                effectiveShippingCents === 0 && { color: colors.success },
              ]}
            >
              {effectiveShippingCents === 0
                ? t('cart.shippingFree')
                : formatPrice(effectiveShippingCents)}
            </Text>
          </View>

          {fulfillmentType === 'PICKUP' && (
            <Text style={styles.freeHint}>{t('cart.freePickup')}</Text>
          )}

          {appliedCoupon && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.success }]}>
                {t('coupons.discountRow', { code: appliedCoupon.code })}
              </Text>
              <Text style={[styles.summaryValue, { color: colors.success }]}>
                -{formatPrice(appliedCoupon.discountCents)}
              </Text>
            </View>
          )}

          <View style={[styles.summaryRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>{t('cart.totalLabel')}</Text>
            <Text style={styles.totalValue}>
              {formatPrice(effectiveTotalCents)}
            </Text>
          </View>

          {chargeCurrency === 'HTG' && (
            <View style={styles.htgBox}>
              <Text style={styles.htgBoxText}>
                {t('cart.estimatedCharge', {
                  currency: 'HTG',
                  amount: formatCurrency(estimatedChargeCents, 'HTG'),
                  rate: htgRate,
                })}
              </Text>
            </View>
          )}

          {/* Aviso obrigatório da política de reembolso, entrega e disputa */}
          <View style={styles.policyBox}>
            <View style={styles.policyTitleRow}>
              <ShieldCheck size={15} color={colors.brandPrimary} />
              <Text style={styles.policyTitle}>
                {t('cart.refundPolicyTitle')}
              </Text>
            </View>
            <Text style={styles.policyItem}>
              • {t('cart.refundPolicyPreShip')}
            </Text>
            <Text style={styles.policyItem}>
              • {t('cart.refundPolicyPostDelivery')}
            </Text>
            <Text style={styles.policyItem}>
              • {t('cart.refundPolicyDispute')}
            </Text>
          </View>

          <Pressable
            onPress={handleCheckout}
            disabled={submitting}
            style={({ pressed }) => [
              styles.checkoutBtn,
              pressed &&
                !submitting && { opacity: 0.88, transform: [{ scale: 0.98 }] },
              submitting && { opacity: 0.6 },
            ]}
          >
            <Text style={styles.checkoutBtnText}>
              {submitting ? t('cart.placingOrder') : t('cart.placeOrder')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 32 },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  emptyDesc: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  errorBox: { backgroundColor: colors.dangerBg, borderRadius: 6, padding: 12 },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    flexShrink: 1,
  },
  subSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brandPrimary,
    marginTop: 4,
  },
  clearLink: { fontSize: 12, fontWeight: '700', color: colors.danger },
  linkText: { fontSize: 12, fontWeight: '700', color: colors.brandPrimary },
  cartItem: {
    flexDirection: 'row',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  thumbBox: {
    width: 68,
    height: 68,
    backgroundColor: '#f9fafb',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  thumb: { width: '100%', height: '100%' },
  itemTitle: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  itemPrice: { fontSize: 14, fontWeight: '800', color: colors.brandPrimary },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
  },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  qtyValue: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  removeBtn: {
    padding: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 12,
    backgroundColor: colors.surface,
  },
  choiceCardActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandLight,
  },
  choiceTitle: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  choiceDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  infoBox: {
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 10,
  },
  infoText: { fontSize: 12, fontWeight: '600', color: colors.success },
  diasporaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  formGroup: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    gap: 10,
  },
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
    backgroundColor: colors.surface,
  },
  addrTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: '#ffffff', fontSize: 10, fontWeight: '700' },
  groupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  providerBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: colors.surface,
  },
  providerBtnActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandLight,
  },
  providerText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  providerTextActive: {
    color: colors.brandPrimary,
    fontWeight: '800',
  },
  currencyToggleRow: { flexDirection: 'row', gap: 8 },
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
  couponTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  couponInputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  applyCouponBtn: {
    backgroundColor: colors.brandSecondary,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  applyCouponText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  appliedCouponBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    backgroundColor: colors.successBg,
    borderRadius: 6,
    padding: 10,
  },
  appliedCouponTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.success,
  },
  appliedCouponDesc: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  removeCouponBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  removeCouponText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
  },
  couponErrorText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.danger,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: { fontSize: 13, color: colors.textSecondary },
  summaryValue: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  freeHint: { fontSize: 12, fontWeight: '600', color: colors.success },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    marginTop: 4,
  },
  totalLabel: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  totalValue: { fontSize: 19, fontWeight: '900', color: colors.textPrimary },
  htgBox: {
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    padding: 10,
  },
  htgBoxText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  policyBox: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#dbeafe',
    borderRadius: 6,
    padding: 11,
    gap: 4,
  },
  policyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  policyTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.brandSecondary,
  },
  policyItem: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  checkoutBtn: {
    marginTop: 6,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 14,
    alignItems: 'center',
  },
  checkoutBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
});