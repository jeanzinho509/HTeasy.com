import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatPrice } from '../lib/formatPrice';
import type { Order, PaymentProvider } from '../types';

const PROVIDERS: PaymentProvider[] = ['STRIPE', 'PAYPAL', 'CASHAPP'];

export function PaymentCheckoutPage() {
  const { t } = useTranslation();
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();

  const [order, setOrder] = useState<Order | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>('STRIPE');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedNotice, setFailedNotice] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .get<{ order: Order }>(`/orders/${orderId}`)
      .then((res) => {
        if (cancelled) return;
        setOrder(res.data.order);
        if (res.data.order.payment?.provider) {
          setProvider(res.data.order.payment.provider);
        }
      })
      .catch(() => {
        if (!cancelled) setOrder(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderId]);

  async function handleSimulate(event: 'payment.succeeded' | 'payment.failed') {
    if (!order) return;
    setProcessing(true);
    setError(null);
    setFailedNotice(false);

    try {
      const { data } = await api.post(`/payments/${order.id}/simulate`, {
        event,
        provider,
      });

      if (event === 'payment.succeeded') {
        navigate('/orders?paid=1');
        return;
      }

      setOrder((prev) =>
        prev
          ? {
              ...prev,
              payment: data.payment,
            }
          : prev
      );
      setFailedNotice(true);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setError(
          code
            ? t(`payment.errors.${code}`, t('payment.errors.GENERIC'))
            : t('payment.errors.GENERIC')
        );
      } else {
        setError(t('payment.errors.GENERIC'));
      }
    } finally {
      setProcessing(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-gray-500">
        {t('payment.loading')}
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-lg font-semibold text-gray-800">
          {t('payment.notFound')}
        </p>
        <Link
          to="/orders"
          className="mt-4 inline-block text-sm font-semibold text-brand-primary hover:underline"
        >
          {t('payment.backToOrders')}
        </Link>
      </div>
    );
  }

  const paymentStatus = order.payment?.status ?? 'PENDING';
  const isPaid = paymentStatus === 'SUCCEEDED';
  const isClosed =
    order.status === 'CANCELLED' || paymentStatus === 'REFUNDED';
  const subtotalCents = order.subtotalCents || order.totalCents;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:text-sm">
        <FlaskConical size={20} className="mt-0.5 shrink-0 text-amber-700" />
        <p>{t('payment.sandboxBanner')}</p>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 bg-gray-50 px-6 py-4">
          <h1 className="text-xl font-bold text-gray-900">
            {t('payment.title')} —{' '}
            {t('orders.orderNumber', { id: order.id.slice(0, 8).toUpperCase() })}
          </h1>
          {order.payment && (
            <p className="mt-1 text-xs text-gray-500">
              {t('payment.reference', { id: order.payment.externalId })}
            </p>
          )}
        </div>

        <div className="space-y-6 p-6">
          {/* Resumo financeiro */}
          <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-4 text-sm">
            <div className="space-y-2">
              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between text-gray-700">
                  <span>
                    {item.product.title} × {item.quantity}
                  </span>
                  <span className="font-medium">
                    {formatPrice(item.unitPriceCents * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1.5 border-t border-gray-200 pt-3 text-gray-600">
              <div className="flex justify-between">
                <span>{t('payment.subtotal')}</span>
                <span>{formatPrice(subtotalCents)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t('payment.shipping')}</span>
                <span>
                  {order.shippingCents === 0
                    ? t('cart.shippingFree')
                    : formatPrice(order.shippingCents)}
                </span>
              </div>
              <div className="flex justify-between pt-1 text-base font-extrabold text-gray-900">
                <span>{t('payment.totalToPay')}</span>
                <span>{formatPrice(order.totalCents)}</span>
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
              <AlertCircle size={18} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {failedNotice && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
              <XCircle size={18} className="shrink-0" />
              <span>{t('payment.failedNotice')}</span>
            </div>
          )}

          {isPaid ? (
            <div className="rounded-lg bg-green-50 p-5 text-center">
              <CheckCircle2 size={36} className="mx-auto text-green-600" />
              <p className="mt-2 font-semibold text-green-800">
                {t('payment.alreadyPaid')}
              </p>
              <Link
                to="/orders"
                className="mt-4 inline-block rounded-lg bg-brand-primary px-5 py-2 text-sm font-bold text-white hover:bg-brand-secondary"
              >
                {t('payment.backToOrders')}
              </Link>
            </div>
          ) : isClosed ? (
            <div className="rounded-lg bg-gray-100 p-5 text-center text-sm text-gray-700">
              <p className="font-semibold">{t('payment.alreadyCancelled')}</p>
              <Link
                to="/orders"
                className="mt-3 inline-block font-semibold text-brand-primary hover:underline"
              >
                {t('payment.backToOrders')}
              </Link>
            </div>
          ) : (
            <>
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
                  <CreditCard size={16} className="text-brand-primary" />
                  {t('payment.chooseProvider')}
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {PROVIDERS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setProvider(item)}
                      className={`cursor-pointer rounded-lg border px-3 py-3 text-sm font-semibold transition ${
                        provider === item
                          ? 'border-brand-primary bg-brand-light text-brand-secondary'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                      }`}
                    >
                      {t(`payment.providers.${item}`)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => handleSimulate('payment.succeeded')}
                  className="flex-1 cursor-pointer rounded-lg bg-green-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-green-700 disabled:opacity-60"
                >
                  {processing
                    ? t('payment.processing')
                    : t('payment.approveButton', {
                        provider: t(`payment.providers.${provider}`),
                      })}
                </button>

                <button
                  type="button"
                  disabled={processing}
                  onClick={() => handleSimulate('payment.failed')}
                  className="cursor-pointer rounded-lg border border-red-300 bg-white px-5 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
                >
                  {t('payment.declineButton')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}