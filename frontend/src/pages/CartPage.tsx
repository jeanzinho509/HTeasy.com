import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  CreditCard,
  MapPin,
  Minus,
  Package,
  Plus,
  ShoppingCart,
  Trash2,
  Truck,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatPrice } from '../lib/formatPrice';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import type { Address, Order, PaymentProvider } from '../types';

const PAYMENT_PROVIDERS: PaymentProvider[] = ['STRIPE', 'PAYPAL', 'CASHAPP'];

export function CartPage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();
  const { cart, isLoading, updateItem, removeItem, clearCart, refreshCart } =
    useCart();
  const navigate = useNavigate();

  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [useManualAddress, setUseManualAddress] = useState(false);
  const [shippingAddress, setShippingAddress] = useState('');
  const [paymentProvider, setPaymentProvider] = useState<PaymentProvider>(
    user?.preferredPaymentProvider || 'STRIPE'
  );
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.preferredPaymentProvider) {
      setPaymentProvider(user.preferredPaymentProvider);
    }
  }, [user?.preferredPaymentProvider]);

  useEffect(() => {
    if (!user) {
      setSavedAddresses([]);
      setSelectedAddressId('');
      return;
    }

    let cancelled = false;
    api
      .get<{ addresses: Address[] }>('/profile/addresses')
      .then((res) => {
        if (cancelled) return;
        const list = res.data.addresses;
        setSavedAddresses(list);
        if (list.length > 0) {
          const defaultAddr = list.find((a) => a.isDefault) || list[0];
          setSelectedAddressId(defaultAddr.id);
          setUseManualAddress(false);
        } else {
          setUseManualAddress(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSavedAddresses([]);
          setUseManualAddress(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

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
      const payload =
        !useManualAddress && selectedAddressId
          ? { addressId: selectedAddressId, paymentProvider }
          : { shippingAddress: shippingAddress.trim(), paymentProvider };

      const { data } = await api.post<{ order: Order }>('/orders', payload);
      await refreshCart();
      navigate(`/payment/${data.order.id}`);
    } catch (err) {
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">{t('cart.title')}</h1>
        <button
          type="button"
          onClick={() => clearCart().catch((err) => setError(extractError(err)))}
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
                      src={cover}
                      alt={item.product.title}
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

        {/* Resumo, endereço salvo e método de pagamento */}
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
              {cart.freeShipping ? (
                <span className="font-semibold text-green-600">
                  {t('cart.shippingFree')}
                </span>
              ) : (
                <span className="font-medium text-gray-900">
                  {formatPrice(cart.shippingCents)}
                </span>
              )}
            </div>

            <p className="flex items-center gap-1.5 text-xs text-gray-500">
              <Truck size={14} className="shrink-0 text-brand-primary" />
              <span>
                {cart.freeShippingReason === 'FIRST_ORDER'
                  ? t('cart.freeFirstOrder')
                  : cart.freeShippingReason === 'ORDER_THRESHOLD'
                    ? t('cart.freeThreshold')
                    : t('cart.shippingHint')}
              </span>
            </p>
          </div>

          <div className="mt-4 flex justify-between text-lg font-extrabold text-gray-900">
            <span>{t('cart.totalLabel')}</span>
            <span>{formatPrice(cart.totalCents)}</span>
          </div>

          {/* Seleção de endereço */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                <MapPin size={16} className="text-brand-primary" />
                {t('cart.addressLabel')}
              </p>
              <Link
                to="/profile?tab=addresses"
                className="text-xs font-semibold text-brand-primary hover:underline"
              >
                {t('cart.manageAddresses')}
              </Link>
            </div>

            {savedAddresses.length > 0 && !useManualAddress ? (
              <div className="mt-2.5 space-y-2">
                {savedAddresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition ${
                      selectedAddressId === addr.id
                        ? 'border-brand-primary bg-brand-light/60 text-brand-secondary'
                        : 'border-gray-200 text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="savedAddress"
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-0.5 accent-brand-primary"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-gray-900">
                        <span>{addr.label}</span>
                        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                          {t(`profile.addresses.types.${addr.type}`)}
                        </span>
                        {addr.isDefault && (
                          <span className="rounded bg-brand-light px-1.5 py-0.5 text-[10px] font-bold text-brand-primary">
                            {t('cart.defaultBadge')}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-gray-600">
                        {addr.recipientName} — {addr.street}, {addr.city}
                      </p>
                      {addr.businessHours && (
                        <p className="mt-0.5 text-[11px] text-gray-500">
                          {addr.businessHours}
                        </p>
                      )}
                    </div>
                  </label>
                ))}

                <button
                  type="button"
                  onClick={() => setUseManualAddress(true)}
                  className="cursor-pointer text-xs font-medium text-brand-primary hover:underline"
                >
                  {t('cart.useManualAddress')}
                </button>
              </div>
            ) : (
              <div className="mt-2">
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
                {savedAddresses.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setUseManualAddress(false)}
                    className="mt-1 cursor-pointer text-xs font-medium text-brand-primary hover:underline"
                  >
                    {t('cart.useSavedAddress')}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Seletor de provedor */}
          <div className="mt-5">
            <p className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <CreditCard size={16} className="text-brand-primary" />
              {t('cart.paymentMethodLabel')}
            </p>
            <div className="mt-2 space-y-2">
              {PAYMENT_PROVIDERS.map((provider) => (
                <label
                  key={provider}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition ${
                    paymentProvider === provider
                      ? 'border-brand-primary bg-brand-light/60 font-semibold text-brand-secondary'
                      : 'border-gray-200 text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentProvider"
                    value={provider}
                    checked={paymentProvider === provider}
                    onChange={() => setPaymentProvider(provider)}
                    className="accent-brand-primary"
                  />
                  <span>{t(`payment.providers.${provider}`)}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingOrder}
            className="mt-5 w-full cursor-pointer rounded-lg bg-brand-primary px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submittingOrder ? t('cart.placingOrder') : t('cart.placeOrder')}
          </button>
        </form>
      </div>
    </div>
  );
}