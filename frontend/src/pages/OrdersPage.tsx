import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, MapPin, Package } from 'lucide-react';
import { api } from '../lib/api';
import type { Order, OrderStatus } from '../types';
import { formatPrice } from '../lib/formatPrice';
import { useAuth } from '../contexts/AuthContext';

const STATUS_STYLES: Record<OrderStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  PAID: 'bg-blue-100 text-blue-800',
  SHIPPED: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

export function OrdersPage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();
  const justCreated = searchParams.get('created') === '1';

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    api
      .get<{ orders: Order[] }>('/orders')
      .then((res) => {
        if (!cancelled) setOrders(res.data.orders);
      })
      .catch(() => {
        if (!cancelled) setOrders([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, authLoading]);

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
          <p className="mt-2 text-sm text-gray-500">{t('orders.loginRequiredDesc')}</p>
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

      {justCreated && (
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{t('orders.orderCreated')}</span>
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
          {orders.map((order) => (
            <div
              key={order.id}
              className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-5 py-3.5 text-sm">
                <div>
                  <span className="font-bold text-gray-900">
                    {t('orders.orderNumber', { id: order.id.slice(0, 8).toUpperCase() })}
                  </span>
                  <span className="ml-3 text-xs text-gray-500">
                    {new Date(order.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLES[order.status]}`}
                >
                  {t(`orders.status.${order.status}`)}
                </span>
              </div>

              <div className="divide-y divide-gray-100 px-5">
                {order.items.map((item) => {
                  const cover = item.product.images[0]?.url;

                  return (
                    <div key={item.id} className="flex items-center gap-4 py-4">
                      <Link
                        to={`/product/${item.product.slug}`}
                        className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-gray-100 bg-gray-50 p-1.5"
                      >
                        {cover ? (
                          <img
                            src={cover}
                            alt={item.product.title}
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
                          {t('orders.quantityShort', { count: item.quantity })} ·{' '}
                          {formatPrice(item.unitPriceCents)}
                        </p>
                      </div>

                      <p className="font-bold text-gray-900">
                        {formatPrice(item.unitPriceCents * item.quantity)}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/60 px-5 py-3.5 text-sm">
                <div className="flex items-center gap-1.5 text-gray-600">
                  <MapPin size={16} className="shrink-0 text-brand-primary" />
                  <span>
                    <strong className="text-gray-700">{t('orders.shippingTo')}:</strong>{' '}
                    {order.shippingAddress}
                  </span>
                </div>

                <p className="text-base font-extrabold text-gray-900">
                  {t('orders.total')}: {formatPrice(order.totalCents)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}