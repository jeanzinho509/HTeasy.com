import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Gift,
  Globe,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Store,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatPrice } from '../lib/formatPrice';
import {
  extractApiErrorCode,
  resolveIdempotencyKey,
  shouldResetIdempotencyKeyOnError,
  type IdempotencySlot,
} from '../lib/idempotency';
import { useAuth } from '../contexts/AuthContext';
import type {
  Currency,
  Order,
  PaymentMethodCatalogItem,
  PaymentMethodsResponse,
  PaymentProvider,
  PaymentStatusResponse,
} from '../types';

export function PaymentCheckoutPage() {
  const { t } = useTranslation();
  const { orderId } = useParams<{ orderId: string }>();
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [order, setOrder] = useState<Order | null>(null);
  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatusResponse | null>(null);
  const [methods, setMethods] = useState<PaymentMethodCatalogItem[]>([]);
  const [htgRate, setHtgRate] = useState(132);
  const [selectedProvider, setSelectedProvider] =
    useState<PaymentProvider>('MONCASH');
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>('HTG');

  // Sandbox simulation input state (never persisted to storage)
  const [payerPhone, setPayerPhone] = useState('');
  const [mobilePin, setMobilePin] = useState('1234');
  const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4242');
  const [cardExpiry, setCardExpiry] = useState('12/29');
  const [cardCvv, setCardCvv] = useState('123');

  const [loading, setLoading] = useState(true);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paymentIdempotencyRef = useRef<IdempotencySlot | null>(null);

  const mapError = useCallback(
    (err: unknown): string => {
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

  const fetchServerPaymentStatus = useCallback(
    async (targetOrderId: string) => {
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
                    paidAt: data.payment.paidAt ?? null,
                    refundedAt: data.payment.refundedAt ?? null,
                  }
                : prev.payment,
            }
          : prev
      );
      return data;
    },
    []
  );

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;

    if (!user || !orderId) {
      Promise.resolve().then(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    Promise.all([
      api.get<{ order: Order }>(`/orders/${orderId}`),
      api.get<PaymentMethodsResponse>('/payments/methods'),
      api.get<PaymentStatusResponse>(`/payments/${orderId}/status`),
    ])
      .then(([orderRes, methodsRes, statusRes]) => {
        if (cancelled) return;
        const fetchedOrder = orderRes.data.order;
        setOrder(fetchedOrder);
        setPaymentStatus(statusRes.data);
        setMethods(methodsRes.data.methods || []);
        if (methodsRes.data.htgExchangeRate > 0) {
          setHtgRate(methodsRes.data.htgExchangeRate);
        }
        if (fetchedOrder.payment) {
          setSelectedProvider(statusRes.data.payment.provider);
          setSelectedCurrency(statusRes.data.payment.currency || 'USD');
          setPayerPhone(fetchedOrder.payment.payerPhone || '');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(mapError(err));
          setOrder(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, orderId, mapError]);

  // Re-check real payment status when user returns to this browser tab (never re-charges)
  useEffect(() => {
    if (!user || !orderId) return;

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        fetchServerPaymentStatus(orderId!).catch(() => {});
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, orderId, fetchServerPaymentStatus]);

  async function handleManualStatusCheck() {
    if (!orderId) return;
    setCheckingStatus(true);
    setError(null);
    try {
      await fetchServerPaymentStatus(orderId);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setCheckingStatus(false);
    }
  }

  function handleSelectProvider(provider: PaymentProvider) {
    setSelectedProvider(provider);
    const meta = methods.find((m) => m.provider === provider);
    if (meta) {
      setSelectedCurrency(meta.defaultCurrency);
    }
    paymentIdempotencyRef.current = null;
  }

  async function handleSimulate(
    event: 'payment.succeeded' | 'payment.failed'
  ) {
    if (!order || !paymentStatus) return;
    if (
      paymentStatus.recoveryState !== 'NOT_CHARGED' ||
      paymentStatus.orderStatus === 'CANCELLED'
    ) {
      return;
    }

    setError(null);

    const activeMeta = methods.find((m) => m.provider === selectedProvider);
    if (
      event === 'payment.succeeded' &&
      activeMeta?.requiresPhone &&
      payerPhone.trim().length < 8
    ) {
      setError(
        t('payment.errors.PHONE_REQUIRED', {
          provider: selectedProvider === 'MONCASH' ? 'MonCash' : 'NatCash',
        })
      );
      return;
    }

    setProcessing(true);

    const payload = {
      event,
      provider: selectedProvider,
      currency: selectedCurrency,
      payerPhone: payerPhone.trim() || undefined,
    };
    const slot = resolveIdempotencyKey(paymentIdempotencyRef.current, {
      orderId: order.id,
      ...payload,
    });
    paymentIdempotencyRef.current = slot;

    try {
      const { data } = await api.post<{
        order: Order;
        payment: Order['payment'];
      }>(`/payments/${order.id}/simulate`, payload, {
        headers: {
          'Idempotency-Key': slot.key,
        },
      });

      paymentIdempotencyRef.current = null;

      if (event === 'payment.succeeded') {
        navigate('/orders?paid=1');
        return;
      }

      setOrder((prev) =>
        prev
          ? {
              ...prev,
              status: data.order.status,
              payment: data.payment,
            }
          : prev
      );
      await fetchServerPaymentStatus(order.id).catch(() => {});
    } catch (err) {
      const hasResponse = Boolean(
        (err as { response?: unknown } | undefined)?.response
      );
      if (shouldResetIdempotencyKeyOnError(err)) {
        paymentIdempotencyRef.current = null;
      }
      setError(mapError(err));
      if (!hasResponse) {
        // Network drop during payment submission: immediately inspect server truth without retrying charge
        await fetchServerPaymentStatus(order.id).catch(() => {});
      }
    } finally {
      setProcessing(false);
    }
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-gray-500">
        {t('payment.recovery.checkingStatus')}
      </div>
    );
  }

  if (!order || !order.payment || !paymentStatus) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-lg font-semibold text-gray-800">
          {t('payment.notFound')}
        </p>
        {error && (
          <p className="mt-2 text-xs font-medium text-red-700">{error}</p>
        )}
        <Link
          to="/orders"
          className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-primary hover:underline"
        >
          <ArrowLeft size={16} />
          {t('payment.backToOrders')}
        </Link>
      </div>
    );
  }

  const payment = order.payment;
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

  const activeMeta = methods.find((m) => m.provider === selectedProvider);
  const haitiMethods = methods.filter((m) => m.region === 'HAITI_LOCAL');
  const internationalMethods = methods.filter(
    (m) => m.region === 'INTERNATIONAL'
  );

  const previewChargeCents =
    selectedCurrency === 'HTG'
      ? Math.round(order.totalCents * htgRate)
      : order.totalCents;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link
        to="/orders"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline"
      >
        <ArrowLeft size={16} />
        {t('payment.backToOrders')}
      </Link>

      <div className="mt-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {t('payment.title')}
            </h1>
            <p className="mt-1 text-xs text-gray-500">
              {t('orders.orderNumber', {
                id: order.id.slice(0, 8).toUpperCase(),
              })}{' '}
              · {t('payment.reference', { id: payment.externalId })}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-light px-3 py-1 text-xs font-bold text-brand-primary">
            <ShieldCheck size={14} />
            {t(`payment.status.${paymentStatus.payment.status}`)}
          </span>
        </div>

        {/* Interrupted Payment Recovery Banner (always from server truth) */}
        <div
          role="status"
          data-testid="payment-recovery-banner"
          className={`mt-4 rounded-lg border p-4 text-xs sm:text-sm ${
            isPaid
              ? 'border-green-200 bg-green-50 text-green-900'
              : isConfirming
                ? 'border-blue-200 bg-blue-50 text-blue-900'
                : isRefunded || isCancelled
                  ? 'border-gray-200 bg-gray-100 text-gray-800'
                  : isFailed
                    ? 'border-red-200 bg-red-50 text-red-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {isPaid ? (
                <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              ) : isConfirming ? (
                <Clock size={18} className="mt-0.5 shrink-0" />
              ) : isRefunded || isCancelled || isFailed ? (
                <XCircle size={18} className="mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              )}
              <div>
                <p className="font-bold">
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
                </p>
                <p className="mt-0.5 text-xs leading-relaxed">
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
                </p>
                <p className="mt-1 text-[11px] opacity-80">
                  {t('payment.recovery.lastCheckedAt', {
                    time: new Date(paymentStatus.checkedAt).toLocaleTimeString(),
                  })}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={checkingStatus || processing}
              onClick={handleManualStatusCheck}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-current bg-white/80 px-3 py-1.5 text-xs font-bold transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                size={13}
                className={checkingStatus ? 'animate-spin' : ''}
              />
              {checkingStatus
                ? t('payment.recovery.checkingAgain')
                : t('payment.recovery.checkAgainButton')}
            </button>
          </div>
        </div>

        {/* Sandbox Banner */}
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:text-sm">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <p>{t('payment.sandboxBanner')}</p>
        </div>

        {/* Delivery / Pickup summary */}
        <div className="mt-4 rounded-lg border border-gray-100 bg-gray-50 p-3.5 text-xs text-gray-700 sm:text-sm">
          <div className="flex flex-wrap items-center gap-2 font-semibold text-gray-900">
            {order.fulfillmentType === 'PICKUP' ? (
              <Store size={15} className="text-green-600" />
            ) : (
              <MapPin size={15} className="text-brand-primary" />
            )}
            <span>{t(`orders.fulfillment.${order.fulfillmentType}`)}</span>
            {order.isGiftForOther && (
              <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-brand-secondary">
                <Gift size={12} />
                {t('orders.giftBadge')}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-600">{order.shippingAddress}</p>
          {order.recipientName && (
            <p className="mt-1 text-xs text-gray-600">
              <strong>{t('orders.recipientLabel')}:</strong>{' '}
              {order.recipientName}
              {order.recipientPhone ? ` (${order.recipientPhone})` : ''}
            </p>
          )}
        </div>

        {/* Financial Summary */}
        <div className="mt-4 rounded-lg bg-gray-50 p-4 text-sm">
          <div className="flex justify-between text-gray-600">
            <span>{t('payment.subtotal')}</span>
            <span className="font-mono tabular-nums">
              {formatPrice(order.subtotalCents)}
            </span>
          </div>
          <div className="mt-1.5 flex justify-between text-gray-600">
            <span>{t('payment.shipping')}</span>
            <span className="font-mono tabular-nums">
              {order.shippingCents === 0
                ? t('cart.shippingFree')
                : formatPrice(order.shippingCents)}
            </span>
          </div>
          <div className="mt-3 flex justify-between border-t border-gray-200 pt-3 text-base font-bold text-gray-900">
            <span>{t('payment.totalToPay')}</span>
            <span className="font-mono tabular-nums">
              {formatPrice(order.totalCents)}
            </span>
          </div>

          {selectedCurrency === 'HTG' && (
            <div className="mt-2 flex flex-wrap items-center justify-between rounded-md bg-brand-light px-3 py-2 text-brand-secondary">
              <span className="text-xs font-semibold">
                {t('payment.chargedAmountLabel', { currency: 'HTG' })}
              </span>
              <div className="text-right">
                <p className="font-mono text-base font-black tabular-nums">
                  {formatCurrency(previewChargeCents, 'HTG')}
                </p>
                <p className="text-[11px]">
                  {t('payment.exchangeRateInfo', { rate: htgRate })}
                </p>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700"
          >
            {error}
          </div>
        )}

        {(isPaid || isRefunded || isCancelled) && (
          <div className="mt-6">
            <Link
              to="/orders"
              className="inline-flex rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
            >
              {t('payment.recovery.viewOrdersButton')}
            </Link>
          </div>
        )}

        {canAttemptPayment && (
          <>
            <p className="mt-4 text-xs font-medium text-gray-600">
              {t('payment.recovery.retryAllowedHint')}
            </p>

            {/* Provider selection */}
            <div className="mt-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
                <CreditCard size={16} className="text-brand-primary" />
                {t('payment.chooseProvider')}
              </p>

              <p className="mt-3 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-gray-500">
                <Smartphone size={13} className="text-brand-primary" />
                {t('payment.haitiLocalGroup')}
              </p>
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {haitiMethods.map((item) => (
                  <button
                    key={item.provider}
                    type="button"
                    onClick={() => handleSelectProvider(item.provider)}
                    className={`cursor-pointer rounded-lg border p-3 text-left text-xs font-semibold transition ${
                      selectedProvider === item.provider
                        ? 'border-brand-primary bg-brand-light text-brand-secondary'
                        : 'border-gray-200 text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    {t(`payment.providers.${item.provider}`)}
                  </button>
                ))}
              </div>

              <p className="mt-4 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-gray-500">
                <Globe size={13} className="text-brand-primary" />
                {t('payment.internationalGroup')}
              </p>
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {internationalMethods.map((item) => (
                  <button
                    key={item.provider}
                    type="button"
                    onClick={() => handleSelectProvider(item.provider)}
                    className={`cursor-pointer rounded-lg border p-3 text-left text-xs font-semibold transition ${
                      selectedProvider === item.provider
                        ? 'border-brand-primary bg-brand-light text-brand-secondary'
                        : 'border-gray-200 text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    {t(`payment.providers.${item.provider}`)}
                  </button>
                ))}
              </div>
            </div>

            {/* Sandbox payment fields */}
            <div className="mt-5 rounded-lg border border-gray-200 bg-gray-50/70 p-4">
              {activeMeta?.requiresPhone ? (
                <div className="space-y-3">
                  <p className="text-sm font-bold text-gray-900">
                    {t('payment.mobileWalletTitle', {
                      provider:
                        selectedProvider === 'MONCASH' ? 'MonCash' : 'NatCash',
                    })}
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="payer-phone-input"
                        className="block text-xs font-semibold text-gray-700"
                      >
                        {t('payment.mobilePhoneLabel', {
                          provider:
                            selectedProvider === 'MONCASH'
                              ? 'MonCash'
                              : 'NatCash',
                        })}
                      </label>
                      <input
                        id="payer-phone-input"
                        type="tel"
                        value={payerPhone}
                        onChange={(e) => {
                          setPayerPhone(e.target.value);
                          paymentIdempotencyRef.current = null;
                        }}
                        placeholder={t('payment.mobilePhonePlaceholder')}
                        className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="mobile-pin-input"
                        className="block text-xs font-semibold text-gray-700"
                      >
                        {t('payment.mobilePinLabel')}
                      </label>
                      <input
                        id="mobile-pin-input"
                        type="password"
                        maxLength={6}
                        value={mobilePin}
                        onChange={(e) => setMobilePin(e.target.value)}
                        className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">
                    {t('payment.mobilePinHint')}
                  </p>
                </div>
              ) : activeMeta?.requiresCardDetails ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-gray-900">
                      {t('payment.cardTitle')}
                    </p>
                    {activeMeta.supportedCurrencies.length > 1 && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-600">
                          {t('payment.cardCurrencyLabel')}:
                        </span>
                        {activeMeta.supportedCurrencies.map((cur) => (
                          <button
                            key={cur}
                            type="button"
                            onClick={() => {
                              setSelectedCurrency(cur);
                              paymentIdempotencyRef.current = null;
                            }}
                            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-bold ${
                              selectedCurrency === cur
                                ? 'bg-brand-primary text-white'
                                : 'border border-gray-300 bg-white text-gray-700'
                            }`}
                          >
                            {cur}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="card-number-input"
                        className="block text-xs font-semibold text-gray-700"
                      >
                        {t('payment.cardNumberLabel')}
                      </label>
                      <input
                        id="card-number-input"
                        type="text"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-brand-primary"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="card-expiry-input"
                        className="block text-xs font-semibold text-gray-700"
                      >
                        {t('payment.cardExpiryLabel')}
                      </label>
                      <input
                        id="card-expiry-input"
                        type="text"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                        className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-brand-primary"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="card-cvv-input"
                        className="block text-xs font-semibold text-gray-700"
                      >
                        {t('payment.cardCvvLabel')}
                      </label>
                      <input
                        id="card-cvv-input"
                        type="password"
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value)}
                        className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-brand-primary"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">
                    {t('payment.cardSandboxHint')}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-gray-600">
                  {t('payment.walletRedirectHint', {
                    provider: t(`payment.providers.${selectedProvider}`),
                  })}
                </p>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={processing || checkingStatus}
                onClick={() => handleSimulate('payment.succeeded')}
                className="flex-1 cursor-pointer rounded-lg bg-brand-primary px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {processing
                  ? t('payment.processing')
                  : t('payment.approveButton', {
                      amount: formatCurrency(
                        previewChargeCents,
                        selectedCurrency
                      ),
                    })}
              </button>

              <button
                type="button"
                disabled={processing || checkingStatus}
                onClick={() => handleSimulate('payment.failed')}
                className="cursor-pointer rounded-lg border border-red-200 px-5 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {t('payment.declineButton')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}