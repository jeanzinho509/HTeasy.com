import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  CreditCard,
  Gift,
  Globe,
  MapPin,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatPrice } from '../lib/formatPrice';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../lib/mediaVariants';
import {
  resolveIdempotencyKey,
  shouldResetIdempotencyKeyOnError,
  type IdempotencySlot,
} from '../lib/idempotency';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { CouponBox } from '../components/cart/CouponBox';
import type {
  Address,
  AppliedCoupon,
  Currency,
  FulfillmentType,
  Order,
  PaymentMethodCatalogItem,
  PaymentMethodsResponse,
  PaymentProvider,
} from '../types';

const FALLBACK_METHODS: PaymentMethodCatalogItem[] = [
  {
    provider: 'MONCASH',
    region: 'HAITI_LOCAL',
    supportedCurrencies: ['HTG'],
    defaultCurrency: 'HTG',
    requiresPhone: true,
    requiresCardDetails: false,
  },
  {
    provider: 'NATCASH',
    region: 'HAITI_LOCAL',
    supportedCurrencies: ['HTG'],
    defaultCurrency: 'HTG',
    requiresPhone: true,
    requiresCardDetails: false,
  },
  {
    provider: 'HAITI_CARD',
    region: 'HAITI_LOCAL',
    supportedCurrencies: ['HTG', 'USD'],
    defaultCurrency: 'HTG',
    requiresPhone: false,
    requiresCardDetails: true,
  },
  {
    provider: 'STRIPE',
    region: 'INTERNATIONAL',
    supportedCurrencies: ['USD'],
    defaultCurrency: 'USD',
    requiresPhone: false,
    requiresCardDetails: true,
  },
  {
    provider: 'PAYPAL',
    region: 'INTERNATIONAL',
    supportedCurrencies: ['USD'],
    defaultCurrency: 'USD',
    requiresPhone: false,
    requiresCardDetails: false,
  },
  {
    provider: 'CASHAPP',
    region: 'INTERNATIONAL',
    supportedCurrencies: ['USD'],
    defaultCurrency: 'USD',
    requiresPhone: false,
    requiresCardDetails: false,
  },
];

export function CartPage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();
  const { cart, isLoading, updateItem, removeItem, clearCart, refreshCart } =
    useCart();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [useManualAddress, setUseManualAddress] = useState(false);
  const [shippingAddress, setShippingAddress] = useState('');

  // Fluxo Diáspora + Retirada ou Entrega
  const [fulfillmentType, setFulfillmentType] =
    useState<FulfillmentType>('DELIVERY');
  const [isGiftForOther, setIsGiftForOther] = useState(false);
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientNote, setRecipientNote] = useState('');

  // Pagamentos locais do Haiti + Internacionais
  const [methods, setMethods] =
    useState<PaymentMethodCatalogItem[]>(FALLBACK_METHODS);
  const [htgRate, setHtgRate] = useState(132);
  const [paymentProvider, setPaymentProvider] =
    useState<PaymentProvider>('MONCASH');
  const [paymentCurrency, setPaymentCurrency] = useState<Currency>('HTG');
  const [payerPhone, setPayerPhone] = useState('');

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(
    null
  );
  const orderIdempotencyRef = useRef<IdempotencySlot | null>(null);

  useEffect(() => {
    setAppliedCoupon(null);
  }, [cart.subtotalCents]);

  useEffect(() => {
    api
      .get<PaymentMethodsResponse>('/payments/methods')
      .then((res) => {
        if (res.data.methods?.length) {
          setMethods(res.data.methods);
        }
        if (res.data.htgExchangeRate > 0) {
          setHtgRate(res.data.htgExchangeRate);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;

    if (user.preferredPaymentProvider) {
      setPaymentProvider(user.preferredPaymentProvider);
      const found = methods.find(
        (m) => m.provider === user.preferredPaymentProvider
      );
      if (found) setPaymentCurrency(found.defaultCurrency);
    }

    if (!isGiftForOther) {
      setRecipientName((prev) => prev || user.name || '');
      setRecipientPhone((prev) => prev || user.phone || '');
    }

    api
      .get<{ addresses: Address[] }>('/profile/addresses')
      .then((res) => {
        const list = res.data.addresses;
        setAddresses(list);
        if (list.length > 0) {
          const def = list.find((a) => a.isDefault) || list[0];
          setSelectedAddressId(def.id);
          setUseManualAddress(false);
        } else {
          setUseManualAddress(true);
        }
      })
      .catch(() => {
        setUseManualAddress(true);
      });
  }, [user, methods, isGiftForOther]);

  function handleSelectProvider(provider: PaymentProvider) {
    setPaymentProvider(provider);
    const meta = methods.find((m) => m.provider === provider);
    if (meta) {
      setPaymentCurrency(meta.defaultCurrency);
    }
  }

  function handleToggleGift(checked: boolean) {
    setIsGiftForOther(checked);
    if (checked) {
      setRecipientName('');
      setRecipientPhone('');
    } else if (user) {
      setRecipientName(user.name || '');
      setRecipientPhone(user.phone || '');
    }
  }

  function extractError(err: unknown): string {
    if (axios.isAxiosError(err)) {
      const code = err.response?.data?.code as string | undefined;
      return code
        ? t(`cart.errors.${code}`, t('cart.errors.GENERIC'))
        : t('cart.errors.GENERIC');
    }
    return t('cart.errors.GENERIC');
  }

  async function handleQuantityChange(itemId: string, nextQty: number) {
    setError(null);
    setBusyItemId(itemId);
    try {
      await updateItem(itemId, nextQty);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleRemove(itemId: string) {
    setError(null);
    setBusyItemId(itemId);
    try {
      await removeItem(itemId);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmittingOrder(true);

    try {
      const payload: Record<string, unknown> = {
        fulfillmentType,
        isGiftForOther,
        paymentProvider,
        paymentCurrency,
      };

      if (recipientName.trim()) payload.recipientName = recipientName.trim();
      if (recipientPhone.trim()) payload.recipientPhone = recipientPhone.trim();
      if (recipientNote.trim()) payload.recipientNote = recipientNote.trim();
      if (payerPhone.trim()) payload.payerPhone = payerPhone.trim();

      if (fulfillmentType === 'DELIVERY') {
        if (!useManualAddress && selectedAddressId) {
          payload.addressId = selectedAddressId;
        } else {
          payload.shippingAddress = shippingAddress.trim();
        }
      }

      if (appliedCoupon) {
        payload.couponCode = appliedCoupon.code;
      }

      const slot = resolveIdempotencyKey(orderIdempotencyRef.current, {
        ...payload,
        cartSubtotalCents: cart.subtotalCents,
        itemIds: cart.items.map((i) => `${i.productId}:${i.quantity}`),
      });
      orderIdempotencyRef.current = slot;

      const { data } = await api.post<{ order: Order }>('/orders', payload, {
        headers: { 'Idempotency-Key': slot.key },
      });
      orderIdempotencyRef.current = null;
      await refreshCart();
      navigate(`/payment/${data.order.id}`);
    } catch (err) {
      if (shouldResetIdempotencyKeyOnError(err)) {
        orderIdempotencyRef.current = null;
      }
      setError(extractError(err));
    } finally {
      setSubmittingOrder(false);
    }
  }

  if (authLoading || isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-gray-500">
        {t('cart.loading')}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <ShoppingCart size={40} className="mx-auto text-brand-primary" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            {t('cart.loginRequiredTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('cart.loginRequiredDesc')}
          </p>
          <Link
            to="/login"
            className="mt-6 inline-block rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
          >
            {t('header.signIn')}
          </Link>
        </div>
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <ShoppingCart size={40} className="mx-auto text-gray-400" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            {t('cart.emptyTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-500">{t('cart.emptyDesc')}</p>
          <Link
            to="/catalog"
            className="mt-6 inline-block rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
          >
            {t('cart.browseCatalog')}
          </Link>
        </div>
      </div>
    );
  }

  const effectiveShippingCents =
    fulfillmentType === 'PICKUP' ? 0 : cart.shippingCents;
  const effectiveFreeShipping =
    fulfillmentType === 'PICKUP' || cart.freeShipping;
  const discountCents = appliedCoupon?.discountCents ?? 0;
  const effectiveTotalCents = Math.max(
    0,
    cart.subtotalCents + effectiveShippingCents - discountCents
  );

  const selectedMeta =
    methods.find((m) => m.provider === paymentProvider) ?? methods[0];
  const haitiMethods = methods.filter((m) => m.region === 'HAITI_LOCAL');
  const internationalMethods = methods.filter(
    (m) => m.region === 'INTERNATIONAL'
  );

  const estimatedChargeCents =
    paymentCurrency === 'HTG'
      ? Math.round(effectiveTotalCents * htgRate)
      : effectiveTotalCents;

  const showRecipientFields = fulfillmentType === 'PICKUP' || isGiftForOther;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">{t('cart.title')}</h1>
        <button
          type="button"
          onClick={() =>
            clearCart().catch((err) => setError(extractError(err)))
          }
          className="cursor-pointer text-sm font-medium text-red-600 hover:underline"
        >
          {t('cart.clearCart')}
        </button>
      </div>

      {error && (
        <div className="mb-5 rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Lista de itens */}
        <div className="space-y-4 lg:col-span-7">
          {cart.items.map((item) => {
            const cover = item.product.images[0]?.url;
            const isBusy = busyItemId === item.id;

            return (
              <div
                key={item.id}
                className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
              >
                <Link
                  to={`/product/${item.product.slug}`}
                  className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-gray-50 p-2"
                >
                  {cover ? (
                    <img
                      src={getMediaVariantUrl(cover, 'thumb')}
                      alt={item.product.title}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => applyMediaVariantFallback(e, cover)}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <Package size={28} className="text-gray-400" />
                  )}
                </Link>

                <div className="min-w-0 flex-1">
                  <Link
                    to={`/product/${item.product.slug}`}
                    className="line-clamp-2 font-semibold text-gray-900 hover:text-brand-primary"
                  >
                    {item.product.title}
                  </Link>
                  <p className="mt-1 text-sm text-gray-500">
                    {formatPrice(item.product.priceCents)}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <div className="inline-flex items-center rounded-md border border-gray-300">
                      <button
                        type="button"
                        disabled={isBusy || item.quantity <= 1}
                        onClick={() =>
                          handleQuantityChange(item.id, item.quantity - 1)
                        }
                        className="cursor-pointer px-2.5 py-1 text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="min-w-9 text-center text-sm font-semibold text-gray-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy || item.quantity >= item.product.stock}
                        onClick={() =>
                          handleQuantityChange(item.id, item.quantity + 1)
                        }
                        className="cursor-pointer px-2.5 py-1 text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemove(item.id)}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                      {t('cart.remove')}
                    </button>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-lg font-bold text-gray-900">
                    {formatPrice(item.product.priceCents * item.quantity)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Resumo, entrega/retirada, diáspora e pagamento */}
        <form
          onSubmit={handleCheckout}
          className="h-fit rounded-xl border border-gray-200 bg-white p-5 shadow-sm lg:col-span-5"
        >
          <h2 className="text-lg font-bold text-gray-900">
            {t('cart.summaryTitle')}
          </h2>

          <div className="mt-4 space-y-2.5 border-b border-gray-100 pb-4 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>{t('cart.itemsLabel', { count: cart.itemCount })}</span>
              <span>{formatPrice(cart.subtotalCents)}</span>
            </div>

            <div className="flex justify-between text-gray-600">
              <span>{t('cart.shippingLabel')}</span>
              {effectiveFreeShipping ? (
                <span className="font-semibold text-green-600">
                  {t('cart.shippingFree')}
                </span>
              ) : (
                <span className="font-medium text-gray-900">
                  {formatPrice(effectiveShippingCents)}
                </span>
              )}
            </div>

            <p className="flex items-center gap-1.5 text-xs text-gray-500">
              {fulfillmentType === 'PICKUP' ? (
                <Store size={14} className="shrink-0 text-green-600" />
              ) : (
                <Truck size={14} className="shrink-0 text-brand-primary" />
              )}
              <span>
                {fulfillmentType === 'PICKUP'
                  ? t('cart.freePickup')
                  : cart.freeShippingReason === 'FIRST_ORDER'
                    ? t('cart.freeFirstOrder')
                    : cart.freeShippingReason === 'ORDER_THRESHOLD'
                      ? t('cart.freeThreshold')
                      : t('cart.shippingHint')}
              </span>
            </p>
          </div>

          <CouponBox
            subtotalCents={cart.subtotalCents}
            appliedCoupon={appliedCoupon}
            onApply={(c) => setAppliedCoupon(c)}
            onRemove={() => setAppliedCoupon(null)}
          />

          {appliedCoupon && (
            <div className="mt-3 flex justify-between text-sm font-semibold text-green-700">
              <span>
                {t('coupons.discountRow', { code: appliedCoupon.code })}
              </span>
              <span>-{formatPrice(appliedCoupon.discountCents)}</span>
            </div>
          )}

          <div className="mt-4 flex justify-between text-lg font-extrabold text-gray-900">
            <span>{t('cart.totalLabel')}</span>
            <span>{formatPrice(effectiveTotalCents)}</span>
          </div>

          {/* 1. Entrega no Haiti ou Retirada com o Vendedor */}
          <div className="mt-5 border-t border-gray-100 pt-4">
            <p className="text-sm font-semibold text-gray-800">
              {t('cart.fulfillmentLabel')}
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setFulfillmentType('DELIVERY')}
                className={`cursor-pointer rounded-lg border p-3 text-left transition ${
                  fulfillmentType === 'DELIVERY'
                    ? 'border-brand-primary bg-brand-light/60'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                  <Truck size={15} className="text-brand-primary" />
                  {t('cart.fulfillmentDelivery')}
                </div>
                <p className="mt-1 text-[11px] text-gray-500">
                  {t('cart.fulfillmentDeliveryDesc')}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFulfillmentType('PICKUP')}
                className={`cursor-pointer rounded-lg border p-3 text-left transition ${
                  fulfillmentType === 'PICKUP'
                    ? 'border-brand-primary bg-brand-light/60'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                  <Store size={15} className="text-green-600" />
                  {t('cart.fulfillmentPickup')}
                </div>
                <p className="mt-1 text-[11px] text-gray-500">
                  {t('cart.fulfillmentPickupDesc')}
                </p>
              </button>
            </div>

            {/* Opção Diáspora: comprar para parente no Haiti */}
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-lg border border-blue-100 bg-blue-50/50 p-3">
              <input
                type="checkbox"
                checked={isGiftForOther}
                onChange={(e) => handleToggleGift(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-brand-primary"
              />
              <div>
                <span className="flex items-center gap-1.5 text-xs font-bold text-brand-secondary">
                  <Gift size={14} />
                  {t('cart.diasporaToggle')}
                </span>
                <p className="mt-0.5 text-[11px] text-gray-600">
                  {t('cart.diasporaHint')}
                </p>
              </div>
            </label>
          </div>

          {/* 2. Dados do destinatário no Haiti */}
          {showRecipientFields && (
            <div className="mt-4 space-y-2.5 rounded-lg border border-gray-200 bg-gray-50/70 p-3.5">
              <p className="text-xs font-bold text-gray-800">
                {t('cart.recipientSectionTitle')}
              </p>

              <div>
                <label className="block text-xs font-medium text-gray-700">
                  {t('cart.recipientNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder={t('cart.recipientNamePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700">
                  {t('cart.recipientPhoneLabel')}
                </label>
                <input
                  type="tel"
                  required
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  placeholder={t('cart.recipientPhonePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700">
                  {t('cart.recipientNoteLabel')}
                </label>
                <input
                  type="text"
                  value={recipientNote}
                  onChange={(e) => setRecipientNote(e.target.value)}
                  placeholder={t('cart.recipientNotePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              {fulfillmentType === 'PICKUP' && (
                <p className="rounded-md bg-green-50 p-2 text-[11px] font-medium text-green-800">
                  {t('cart.pickupInfoNotice')}
                </p>
              )}
            </div>
          )}

          {/* 3. Endereço de entrega (somente quando DELIVERY) */}
          {fulfillmentType === 'DELIVERY' && (
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                  <MapPin size={15} className="text-brand-primary" />
                  {t('cart.addressLabel')}
                </label>
                <Link
                  to="/profile"
                  className="text-xs font-semibold text-brand-primary hover:underline"
                >
                  {t('cart.manageAddresses')}
                </Link>
              </div>

              {addresses.length > 0 && !useManualAddress ? (
                <div className="mt-2 space-y-2">
                  {addresses.map((addr) => (
                    <label
                      key={addr.id}
                      className={`block cursor-pointer rounded-lg border p-2.5 text-xs transition ${
                        selectedAddressId === addr.id
                          ? 'border-brand-primary bg-brand-light/60'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="savedAddress"
                          checked={selectedAddressId === addr.id}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-0.5 accent-brand-primary"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-gray-900">
                              {addr.label}
                            </span>
                            {addr.isDefault && (
                              <span className="rounded bg-brand-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-brand-primary">
                                {t('cart.defaultBadge')}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-gray-600">
                            {addr.recipientName} · {addr.street}, {addr.city},{' '}
                            {addr.country}
                          </p>
                        </div>
                      </div>
                    </label>
                  ))}

                  <button
                    type="button"
                    onClick={() => setUseManualAddress(true)}
                    className="cursor-pointer text-xs font-semibold text-brand-primary hover:underline"
                  >
                    {t('cart.useManualAddress')}
                  </button>
                </div>
              ) : (
                <div className="mt-1.5">
                  <textarea
                    id="shippingAddress"
                    required
                    minLength={5}
                    rows={3}
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder={t('cart.addressPlaceholder')}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                  {addresses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setUseManualAddress(false)}
                      className="mt-1 cursor-pointer text-xs font-semibold text-brand-primary hover:underline"
                    >
                      {t('cart.useSavedAddress')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4. Seletor de método de pagamento (Haiti + Internacional) */}
          <div className="mt-5 border-t border-gray-100 pt-4">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
              <CreditCard size={16} className="text-brand-primary" />
              {t('cart.paymentMethodLabel')}
            </p>

            {/* Grupo Haiti Local */}
            <p className="mt-3 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">
              <Smartphone size={13} className="text-brand-primary" />
              {t('cart.haitiLocalGroup')}
            </p>
            <div className="mt-1.5 space-y-1.5">
              {haitiMethods.map((item) => (
                <label
                  key={item.provider}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition sm:text-sm ${
                    paymentProvider === item.provider
                      ? 'border-brand-primary bg-brand-light/60 font-semibold text-brand-secondary'
                      : 'border-gray-200 text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="paymentProvider"
                      value={item.provider}
                      checked={paymentProvider === item.provider}
                      onChange={() => handleSelectProvider(item.provider)}
                      className="accent-brand-primary"
                    />
                    <span>{t(`payment.providers.${item.provider}`)}</span>
                  </span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-gray-600">
                    {item.supportedCurrencies.join(' / ')}
                  </span>
                </label>
              ))}
            </div>

            {/* Grupo Internacional / Diáspora */}
            <p className="mt-3.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">
              <Globe size={13} className="text-brand-primary" />
              {t('cart.internationalGroup')}
            </p>
            <div className="mt-1.5 space-y-1.5">
              {internationalMethods.map((item) => (
                <label
                  key={item.provider}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition sm:text-sm ${
                    paymentProvider === item.provider
                      ? 'border-brand-primary bg-brand-light/60 font-semibold text-brand-secondary'
                      : 'border-gray-200 text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="paymentProvider"
                      value={item.provider}
                      checked={paymentProvider === item.provider}
                      onChange={() => handleSelectProvider(item.provider)}
                      className="accent-brand-primary"
                    />
                    <span>{t(`payment.providers.${item.provider}`)}</span>
                  </span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-gray-600">
                    USD
                  </span>
                </label>
              ))}
            </div>

            {/* Escolha de moeda HTG / USD para Cartão do Haiti */}
            {selectedMeta.supportedCurrencies.length > 1 && (
              <div className="mt-3 rounded-lg bg-gray-50 p-3">
                <p className="text-xs font-semibold text-gray-700">
                  {t('cart.cardCurrencyLabel')}
                </p>
                <div className="mt-2 flex gap-2">
                  {selectedMeta.supportedCurrencies.map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => setPaymentCurrency(cur)}
                      className={`flex-1 cursor-pointer rounded-md border py-1.5 text-xs font-bold transition ${
                        paymentCurrency === cur
                          ? 'border-brand-primary bg-brand-primary text-white'
                          : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {cur}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Telefone opcional para MonCash / NatCash */}
            {selectedMeta.requiresPhone && (
              <div className="mt-3">
                <label className="block text-xs font-medium text-gray-700">
                  {t('cart.payerPhoneLabel', {
                    provider:
                      paymentProvider === 'MONCASH' ? 'MonCash' : 'NatCash',
                  })}
                </label>
                <input
                  type="tel"
                  value={payerPhone}
                  onChange={(e) => setPayerPhone(e.target.value)}
                  placeholder={t('cart.payerPhonePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            )}

            {/* Resumo da conversão em HTG */}
            {paymentCurrency === 'HTG' && (
              <p className="mt-3 rounded-md bg-blue-50 p-2.5 text-xs font-semibold text-brand-secondary">
                {t('cart.estimatedCharge', {
                  currency: 'HTG',
                  amount: formatCurrency(estimatedChargeCents, 'HTG'),
                  rate: htgRate,
                })}
              </p>
            )}
          </div>

          {/* Aviso obrigatório da política de reembolso, entrega e disputa */}
          <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-gray-700">
            <div className="flex items-center gap-1.5 font-bold text-brand-secondary">
              <ShieldCheck size={15} className="shrink-0 text-brand-primary" />
              <span>{t('cart.refundPolicyTitle')}</span>
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-gray-600">
              <li>{t('cart.refundPolicyPreShip')}</li>
              <li>{t('cart.refundPolicyPostDelivery')}</li>
              <li>{t('cart.refundPolicyDispute')}</li>
            </ul>
            <div className="mt-2">
              <Link
                to="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-brand-primary underline"
              >
                {t('cart.refundPolicyLink')}
              </Link>
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingOrder}
            className="mt-4 w-full cursor-pointer rounded-lg bg-brand-primary px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submittingOrder ? t('cart.placingOrder') : t('cart.placeOrder')}
          </button>
        </form>
      </div>
    </div>
  );
}