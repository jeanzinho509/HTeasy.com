import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Gift,
  KeyRound,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  Share2,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../lib/mediaVariants';
import {
  extractApiErrorCode,
  resolveIdempotencyKey,
  shouldResetIdempotencyKeyOnError,
  type IdempotencySlot,
} from '../lib/idempotency';
import type {
  Order,
  OrderRefundSummary,
  OrderStatus,
  PaymentStatus,
  RefundRequest,
  RefundRequestStatus,
  ShipmentStatus,
} from '../types';
import { formatCurrency, formatPrice } from '../lib/formatPrice';
import { useAuth } from '../contexts/AuthContext';

const STATUS_STYLES: Record<OrderStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  PAID: 'bg-blue-100 text-blue-800',
  SHIPPED: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

const PAYMENT_STYLES: Record<PaymentStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  SUCCEEDED: 'bg-green-50 text-green-800 border-green-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  REFUNDED: 'bg-gray-100 text-gray-700 border-gray-200',
};

const REFUND_STYLES: Record<RefundRequestStatus, string> = {
  PENDING_ADMIN: 'border-amber-200 bg-amber-50 text-amber-900',
  AUTO_APPROVED: 'border-green-200 bg-green-50 text-green-900',
  APPROVED: 'border-green-200 bg-green-50 text-green-900',
  REJECTED: 'border-red-200 bg-red-50 text-red-900',
};

const SHIPMENT_STEPS: ShipmentStatus[] = [
  'PREPARING',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

function isOrderAlreadyShippedOrDelivered(order: Order): boolean {
  if (order.status === 'SHIPPED' || order.status === 'DELIVERED') {
    return true;
  }
  if (order.pickedUpAt) {
    return true;
  }
  const shipStatus = order.shipment?.status;
  return (
    shipStatus === 'IN_TRANSIT' ||
    shipStatus === 'OUT_FOR_DELIVERY' ||
    shipStatus === 'DELIVERED'
  );
}

export function OrdersPage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();
  const justCreated = searchParams.get('created') === '1';
  const justPaid = searchParams.get('paid') === '1';

  const [orders, setOrders] = useState<Order[]>([]);
  const [refundsByOrderId, setRefundsByOrderId] = useState<
    Record<string, OrderRefundSummary | RefundRequest>
  >({});
  const [loading, setLoading] = useState(true);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Refund modal state
  const [refundOrder, setRefundOrder] = useState<Order | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [refundModalError, setRefundModalError] = useState<string | null>(null);
  const refundIdempotencyRef = useRef<IdempotencySlot | null>(null);

  const mapError = useCallback(
    (err: unknown): string => {
      const code = extractApiErrorCode(err);
      if (code) {
        return t(`financialErrors.${code}`, {
          defaultValue: t('financialErrors.GENERIC'),
        });
      }
      const hasResponse = Boolean(
        (err as { response?: unknown } | undefined)?.response
      );
      return hasResponse
        ? t('financialErrors.GENERIC')
        : t('financialErrors.NETWORK_ERROR');
    },
    [t]
  );

  const fetchOrdersAndRefunds = useCallback(async () => {
    const [ordersResult, refundsResult] = await Promise.allSettled([
      api.get<{ orders: Order[] }>('/orders'),
      api.get<{ refunds: RefundRequest[] }>('/refunds/mine?page=1&limit=50'),
    ]);

    const nextOrders =
      ordersResult.status === 'fulfilled'
        ? ordersResult.value.data.orders || []
        : [];
    const nextMap: Record<string, OrderRefundSummary | RefundRequest> = {};

    for (const order of nextOrders) {
      if (order.refundRequest) {
        nextMap[order.id] = order.refundRequest;
      }
    }

    if (refundsResult.status === 'fulfilled') {
      for (const req of refundsResult.value.data.refunds || []) {
        nextMap[req.orderId] = req;
      }
    }

    return { nextOrders, nextMap };
  }, []);

  const refreshOrders = useCallback(async () => {
    if (!user) {
      setOrders([]);
      setRefundsByOrderId({});
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { nextOrders, nextMap } = await fetchOrdersAndRefunds();
      setOrders(nextOrders);
      setRefundsByOrderId(nextMap);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [user, fetchOrdersAndRefunds]);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;

    if (!user) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setOrders([]);
          setRefundsByOrderId({});
          setLoading(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    fetchOrdersAndRefunds()
      .then(({ nextOrders, nextMap }) => {
        if (!cancelled) {
          setOrders(nextOrders);
          setRefundsByOrderId(nextMap);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOrders([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, fetchOrdersAndRefunds]);

  async function handleConfirmReceipt(order: Order) {
    if (!window.confirm(t('orders.confirmReceiptPrompt'))) return;
    setConfirmingId(order.id);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/orders/${order.id}/confirm-receipt`);
      setNotice(t('orders.receiptConfirmed'));
      await refreshOrders();
    } catch (err) {
      setError(mapError(err));
    } finally {
      setConfirmingId(null);
    }
  }

  function openRefundModal(order: Order) {
    setRefundOrder(order);
    setRefundReason('');
    setRefundModalError(null);
    refundIdempotencyRef.current = null;
  }

  function closeRefundModal() {
    if (submittingRefund) return;
    setRefundOrder(null);
    setRefundReason('');
    setRefundModalError(null);
  }

  async function handleSubmitRefund(e: FormEvent) {
    e.preventDefault();
    if (!refundOrder) return;

    const cleanReason = refundReason.trim();
    if (cleanReason.length < 5) {
      setRefundModalError(t('orders.refund.minCharsHint'));
      return;
    }

    setSubmittingRefund(true);
    setRefundModalError(null);
    setNotice(null);
    setError(null);

    const payload = {
      orderId: refundOrder.id,
      reason: cleanReason,
    };
    const slot = resolveIdempotencyKey(refundIdempotencyRef.current, payload);
    refundIdempotencyRef.current = slot;

    try {
      const { data } = await api.post<{
        refundRequest: RefundRequest;
        autoRefunded: boolean;
      }>('/refunds', payload, {
        headers: {
          'Idempotency-Key': slot.key,
        },
      });

      refundIdempotencyRef.current = null;
      setRefundsByOrderId((prev) => ({
        ...prev,
        [data.refundRequest.orderId]: data.refundRequest,
      }));
      setNotice(
        data.autoRefunded
          ? t('orders.refund.autoApprovedSuccess')
          : t('orders.refund.pendingAdminSuccess')
      );
      setRefundOrder(null);
      setRefundReason('');
      await refreshOrders();
    } catch (err) {
      if (shouldResetIdempotencyKeyOnError(err)) {
        refundIdempotencyRef.current = null;
      }
      setRefundModalError(mapError(err));
    } finally {
      setSubmittingRefund(false);
    }
  }

  async function handleCopyCode(orderId: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedOrderId(orderId);
      setTimeout(() => setCopiedOrderId(null), 2000);
    } catch {
      // Fallback silencioso
    }
  }

  function buildWhatsAppUrl(order: Order): string {
    const message = t('orders.whatsappMessage', {
      recipient: order.recipientName || '',
      order: order.id.slice(0, 8).toUpperCase(),
      code: order.pickupCode || '',
      location: order.shippingAddress,
    });
    const digits = (order.recipientPhone || '').replace(/\D/g, '');
    const prefix = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
    return `${prefix}?text=${encodeURIComponent(message)}`;
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-gray-500">
        {t('orders.loading')}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <Package size={40} className="mx-auto text-brand-primary" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            {t('orders.loginRequiredTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('orders.loginRequiredDesc')}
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900">{t('orders.title')}</h1>

      {justPaid && (
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{t('orders.orderPaid')}</span>
        </div>
      )}

      {!justPaid && justCreated && (
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{t('orders.orderCreated')}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm font-medium text-blue-900"
        >
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
        >
          <AlertTriangle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="mt-6 rounded-xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <Package size={40} className="mx-auto text-gray-400" />
          <h2 className="mt-3 text-lg font-semibold text-gray-800">
            {t('orders.emptyTitle')}
          </h2>
          <p className="mt-1 text-sm text-gray-500">{t('orders.emptyDesc')}</p>
          <Link
            to="/catalog"
            className="mt-5 inline-block rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
          >
            {t('cart.browseCatalog')}
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => {
            const payment = order.payment;
            const shipment = order.shipment;
            const refund = refundsByOrderId[order.id] ?? order.refundRequest;
            const isPickup = order.fulfillmentType === 'PICKUP';
            const isPaid =
              payment?.status === 'SUCCEEDED' ||
              order.status === 'PAID' ||
              order.status === 'SHIPPED' ||
              order.status === 'DELIVERED';
            const canPay =
              payment &&
              (payment.status === 'PENDING' || payment.status === 'FAILED') &&
              order.status !== 'CANCELLED';
            const canConfirmReceipt =
              isPaid &&
              order.status !== 'DELIVERED' &&
              order.status !== 'CANCELLED';
            const canRequestRefund =
              payment?.status === 'SUCCEEDED' &&
              order.status !== 'CANCELLED' &&
              !refund;
            const stepIndex = shipment
              ? SHIPMENT_STEPS.indexOf(shipment.status)
              : 0;

            return (
              <div
                key={order.id}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-5 py-3.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-gray-900">
                      {t('orders.orderNumber', {
                        id: order.id.slice(0, 8).toUpperCase(),
                      })}
                    </span>
                    <span className="text-xs text-gray-500">
                      {new Date(order.createdAt).toLocaleDateString()}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-0.5 text-xs font-semibold text-gray-700 ring-1 ring-gray-200">
                      {isPickup ? (
                        <Store size={12} className="text-green-600" />
                      ) : (
                        <Truck size={12} className="text-brand-primary" />
                      )}
                      {t(`orders.fulfillment.${order.fulfillmentType}`)}
                    </span>

                    {order.isGiftForOther && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-brand-secondary">
                        <Gift size={12} />
                        {t('orders.giftBadge')}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {payment && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${PAYMENT_STYLES[payment.status]}`}
                      >
                        <CreditCard size={12} />
                        {t(`payment.providers.${payment.provider}`)} ·{' '}
                        {t(`payment.status.${payment.status}`)}
                      </span>
                    )}

                    <span
                      className={`rounded-md px-3 py-1 text-xs font-bold ${STATUS_STYLES[order.status]}`}
                    >
                      {t(`orders.status.${order.status}`)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-gray-100 px-5">
                  {order.items.map((item) => {
                    const cover = item.product.images[0]?.url;

                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-4 py-4"
                      >
                        <Link
                          to={`/product/${item.product.slug}`}
                          className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-gray-100 bg-gray-50 p-1.5"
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
                            <Package size={22} className="text-gray-400" />
                          )}
                        </Link>

                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/product/${item.product.slug}`}
                            className="line-clamp-1 font-semibold text-gray-800 hover:text-brand-primary"
                          >
                            {item.product.title}
                          </Link>
                          <p className="mt-0.5 text-xs text-gray-500">
                            {t('orders.quantityShort', {
                              count: item.quantity,
                            })}{' '}
                            · {formatPrice(item.unitPriceCents)}
                          </p>
                        </div>

                        <p className="text-right font-mono font-bold tabular-nums text-gray-900">
                          {formatPrice(item.unitPriceCents * item.quantity)}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Refund request status card */}
                {refund && (
                  <div
                    data-testid={`refund-status-${order.id}`}
                    className={`mx-5 mb-4 rounded-lg border p-3.5 text-xs ${REFUND_STYLES[refund.status]}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-bold">
                        {refund.status === 'PENDING_ADMIN' ? (
                          <Clock size={14} />
                        ) : refund.status === 'REJECTED' ? (
                          <XCircle size={14} />
                        ) : (
                          <CheckCircle2 size={14} />
                        )}
                        {t('orders.refund.statusTitle')}:{' '}
                        {t(`orders.refund.statuses.${refund.status}`)}
                      </span>
                      <span className="opacity-80">
                        {t('orders.refund.requestedAtLabel')}:{' '}
                        {new Date(refund.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1.5">
                      <span className="font-semibold">
                        {t('orders.refund.reasonSummaryLabel')}:
                      </span>{' '}
                      {refund.reason}
                    </p>
                    {refund.reviewNote && (
                      <p className="mt-1 rounded-md bg-white/70 px-2.5 py-1.5">
                        <span className="font-semibold">
                          {t('orders.refund.adminNoteLabel')}:
                        </span>{' '}
                        {refund.reviewNote}
                      </p>
                    )}
                  </div>
                )}

                {/* Pickup code block */}
                {isPickup && order.status !== 'CANCELLED' && (
                  <div className="border-t border-gray-100 bg-green-50/60 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-1.5 text-xs font-bold text-green-900 sm:text-sm">
                          <KeyRound size={16} />
                          {t('orders.pickupCodeTitle')}
                        </p>
                        <p className="mt-0.5 text-xs text-green-800">
                          {order.pickedUpAt
                            ? t('orders.pickupCompleted', {
                                date: new Date(
                                  order.pickedUpAt
                                ).toLocaleDateString(),
                              })
                            : payment?.status === 'SUCCEEDED'
                              ? t('orders.pickupCodeHint')
                              : t('orders.pickupPendingPayment')}
                        </p>
                      </div>

                      {order.pickupCode && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg border border-green-300 bg-white px-3.5 py-1.5 font-mono text-base font-black tracking-wider text-green-900">
                            {order.pickupCode}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopyCode(order.id, order.pickupCode!)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-green-300 bg-white px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-100"
                          >
                            {copiedOrderId === order.id ? (
                              <>
                                <Check size={14} />
                                {t('orders.copied')}
                              </>
                            ) : (
                              <>
                                <Copy size={14} />
                                {t('orders.copyCode')}
                              </>
                            )}
                          </button>

                          {!order.pickedUpAt && (
                            <a
                              href={buildWhatsAppUrl(order)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-green-700"
                            >
                              <Share2 size={14} />
                              {t('orders.shareWhatsApp')}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Shipment tracking bar */}
                {!isPickup && shipment && order.status !== 'CANCELLED' && (
                  <div className="border-t border-gray-100 bg-blue-50/40 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 font-bold text-brand-secondary">
                        <Truck size={15} />
                        {t('shipment.title')}:{' '}
                        {t(`shipment.status.${shipment.status}`)}
                      </span>
                      <span className="text-gray-600">
                        {shipment.trackingCode ? (
                          <>
                            {shipment.carrier ? `${shipment.carrier} · ` : ''}
                            <strong className="font-mono text-gray-900">
                              {shipment.trackingCode}
                            </strong>
                          </>
                        ) : (
                          t('shipment.noTracking')
                        )}
                      </span>
                    </div>

                    {shipment.status !== 'RETURNED' && (
                      <div className="mt-3 grid grid-cols-4 gap-2">
                        {SHIPMENT_STEPS.map((step, index) => {
                          const completed = index <= stepIndex;
                          return (
                            <div key={step} className="text-center">
                              <div
                                className={`h-1.5 rounded-md ${
                                  completed ? 'bg-brand-primary' : 'bg-gray-200'
                                }`}
                              />
                              <p
                                className={`mt-1 text-[10px] sm:text-xs ${
                                  completed
                                    ? 'font-semibold text-brand-secondary'
                                    : 'text-gray-400'
                                }`}
                              >
                                {t(`shipment.status.${step}`)}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/60 px-5 py-3.5 text-sm">
                  <div className="space-y-1 text-xs text-gray-600 sm:text-sm">
                    <div className="flex items-center gap-1.5">
                      {isPickup ? (
                        <Store
                          size={16}
                          className="shrink-0 text-green-600"
                        />
                      ) : (
                        <MapPin
                          size={16}
                          className="shrink-0 text-brand-primary"
                        />
                      )}
                      <span>
                        <strong className="text-gray-700">
                          {isPickup
                            ? t('orders.pickupLocation')
                            : t('orders.shippingTo')}
                          :
                        </strong>{' '}
                        {order.shippingAddress}
                      </span>
                    </div>

                    {(order.recipientName || order.recipientPhone) && (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                        {order.recipientName && (
                          <span>
                            <strong>{t('orders.recipientLabel')}:</strong>{' '}
                            {order.recipientName}
                          </span>
                        )}
                        {order.recipientPhone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone size={12} className="text-brand-primary" />
                            {order.recipientPhone}
                          </span>
                        )}
                        {order.recipientNote && (
                          <span>
                            <strong>{t('orders.recipientNote')}:</strong>{' '}
                            {order.recipientNote}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {canConfirmReceipt && (
                      <button
                        type="button"
                        disabled={confirmingId === order.id}
                        onClick={() => handleConfirmReceipt(order)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} />
                        {confirmingId === order.id
                          ? t('orders.confirmingReceipt')
                          : t('orders.confirmReceiptButton')}
                      </button>
                    )}

                    {canPay && (
                      <Link
                        to={`/payment/${order.id}`}
                        className="rounded-lg bg-brand-primary px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-brand-secondary"
                      >
                        {t('orders.payNow')}
                      </Link>
                    )}

                    {canRequestRefund && (
                      <button
                        type="button"
                        onClick={() => openRefundModal(order)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                      >
                        <RotateCcw size={14} />
                        {t('orders.refund.requestButton')}
                      </button>
                    )}

                    <div className="text-right">
                      {order.shippingCents > 0 && (
                        <p className="text-xs text-gray-500">
                          {t('orders.shipping')}:{' '}
                          <span className="font-mono tabular-nums">
                            {formatPrice(order.shippingCents)}
                          </span>
                        </p>
                      )}
                      <p className="text-base font-extrabold text-gray-900">
                        {t('orders.total')}:{' '}
                        <span className="font-mono tabular-nums">
                          {formatPrice(order.totalCents)}
                        </span>
                      </p>
                      {payment &&
                        payment.currency === 'HTG' &&
                        payment.chargedAmountCents > 0 && (
                          <p className="text-xs font-semibold text-brand-primary">
                            {t('orders.paidInCurrency', {
                              amount: formatCurrency(
                                payment.chargedAmountCents,
                                'HTG'
                              ),
                            })}
                          </p>
                        )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Refund Request Modal */}
      {refundOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="refund-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h2
                id="refund-modal-title"
                className="text-lg font-bold text-gray-900"
              >
                {t('orders.refund.modalTitle', {
                  id: refundOrder.id.slice(0, 8).toUpperCase(),
                })}
              </h2>
              <button
                type="button"
                onClick={closeRefundModal}
                disabled={submittingRefund}
                aria-label={t('orders.refund.cancelButton')}
                className="cursor-pointer rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div
              className={`mt-4 flex items-start gap-2.5 rounded-lg border p-3.5 text-xs leading-relaxed ${
                isOrderAlreadyShippedOrDelivered(refundOrder)
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-blue-200 bg-blue-50 text-blue-900'
              }`}
            >
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <p>
                {isOrderAlreadyShippedOrDelivered(refundOrder)
                  ? t('orders.refund.postShipmentAdminNotice')
                  : t('orders.refund.preShipmentAutoNotice')}
              </p>
            </div>

            {refundModalError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
              >
                {refundModalError}
              </div>
            )}

            <form onSubmit={handleSubmitRefund} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="refund-reason-input"
                  className="block text-xs font-semibold text-gray-700"
                >
                  {t('orders.refund.reasonLabel')}
                </label>
                <textarea
                  id="refund-reason-input"
                  rows={4}
                  required
                  minLength={5}
                  maxLength={500}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder={t('orders.refund.reasonPlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
                <p className="mt-1 text-[11px] text-gray-500">
                  {t('orders.refund.minCharsHint')}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  disabled={submittingRefund}
                  onClick={closeRefundModal}
                  className="cursor-pointer rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
                >
                  {t('orders.refund.cancelButton')}
                </button>
                <button
                  type="submit"
                  disabled={submittingRefund}
                  className="cursor-pointer rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submittingRefund
                    ? t('orders.refund.submitting')
                    : t('orders.refund.submitButton')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}