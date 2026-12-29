import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Eye,
  EyeOff,
  Gift,
  ImagePlus,
  KeyRound,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatPrice } from '../lib/formatPrice';
import {
  resolveUploadErrorCode,
  uploadImageBlob,
  validatePublicImageFile,
} from '../lib/uploadImage';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../lib/mediaVariants';
import { useAuth } from '../contexts/AuthContext';
import { ImageCropperModal } from '../components/common/ImageCropperModal';
import type {
  Category,
  OrderStatus,
  Product,
  SellerOrder,
  SellerStats,
  ShipmentStatus,
} from '../types';

const SellerWalletTab = lazy(
  () => import('../components/seller/SellerWalletTab')
);

const MAX_PRODUCT_IMAGES = 6;

const SHIPMENT_STATUSES: ShipmentStatus[] = [
  'PREPARING',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
];

const STATUS_STYLES: Record<OrderStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  PAID: 'bg-blue-100 text-blue-800',
  SHIPPED: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

function resolveEditableShipmentStatus(
  current?: ShipmentStatus | null
): ShipmentStatus {
  if (current && SHIPMENT_STATUSES.includes(current)) {
    return current;
  }
  return 'PREPARING';
}

function ShipmentEditor({
  order,
  onSaved,
  onError,
}: {
  order: SellerOrder;
  onSaved: () => Promise<void>;
  onError: (err: unknown) => void;
}) {
  const { t } = useTranslation();
  const [carrier, setCarrier] = useState(order.shipment?.carrier || '');
  const [trackingCode, setTrackingCode] = useState(
    order.shipment?.trackingCode || ''
  );
  const [status, setStatus] = useState<ShipmentStatus>(
    resolveEditableShipmentStatus(order.shipment?.status)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCarrier(order.shipment?.carrier || '');
    setTrackingCode(order.shipment?.trackingCode || '');
    setStatus(resolveEditableShipmentStatus(order.shipment?.status));
  }, [order.shipment]);

  const isDisabled =
    saving ||
    order.status === 'CANCELLED' ||
    order.status === 'DELIVERED' ||
    order.payment?.status !== 'SUCCEEDED';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/seller/orders/${order.id}/shipment`, {
        carrier,
        trackingCode,
        status,
      });
      await onSaved();
    } catch (err) {
      onError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid grid-cols-1 gap-2 border-t border-gray-100 bg-blue-50/40 px-5 py-3.5 sm:grid-cols-4 sm:items-end"
    >
      <div>
        <label className="block text-[11px] font-semibold text-gray-600">
          {t('shipment.carrier')}
        </label>
        <input
          type="text"
          value={carrier}
          onChange={(e) => setCarrier(e.target.value)}
          disabled={isDisabled}
          placeholder={t('shipment.carrierPlaceholder')}
          className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand-primary disabled:opacity-60"
        />
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-gray-600">
          {t('shipment.trackingCode')}
        </label>
        <input
          type="text"
          value={trackingCode}
          onChange={(e) => setTrackingCode(e.target.value)}
          disabled={isDisabled}
          placeholder={t('shipment.trackingPlaceholder')}
          className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand-primary disabled:opacity-60"
        />
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-gray-600">
          {t('shipment.statusLabel')}
        </label>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as ShipmentStatus)}
          disabled={isDisabled}
          className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand-primary disabled:opacity-60"
        >
          {SHIPMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`shipment.status.${s}`)}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        disabled={isDisabled}
        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-brand-primary px-3 py-1.5 text-xs font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Truck size={14} />
        {saving ? t('shipment.saving') : t('shipment.saveButton')}
      </button>
    </form>
  );
}

function PickupVerifier({
  order,
  onVerified,
  onError,
}: {
  order: SellerOrder;
  onVerified: () => Promise<void>;
  onError: (err: unknown) => void;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  if (order.pickedUpAt) {
    return (
      <div className="flex items-center gap-2 border-t border-gray-100 bg-green-50/70 px-5 py-3 text-xs font-semibold text-green-800">
        <CheckCircle2 size={15} />
        <span>
          {t('seller.pickup.alreadyPickedUp', {
            date: new Date(order.pickedUpAt).toLocaleDateString(),
          })}
        </span>
      </div>
    );
  }

  const isPaid = order.payment?.status === 'SUCCEEDED';

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setVerifying(true);
    try {
      await api.post(`/seller/orders/${order.id}/verify-pickup`, {
        pickupCode: code.trim().toUpperCase(),
      });
      setCode('');
      await onVerified();
    } catch (err) {
      onError(err);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <form
      onSubmit={handleVerify}
      className="flex flex-col gap-2 border-t border-gray-100 bg-green-50/50 px-5 py-3.5 sm:flex-row sm:items-end"
    >
      <div className="flex-1">
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-green-900">
          <KeyRound size={13} />
          {t('seller.pickup.title')}
        </label>
        {isPaid ? (
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t('seller.pickup.codePlaceholder')}
            className="mt-1 w-full rounded-md border border-green-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase outline-none focus:border-green-600 sm:max-w-xs"
          />
        ) : (
          <p className="mt-1 text-xs text-amber-800">
            {t('seller.pickup.waitingPayment')}
          </p>
        )}
      </div>

      {isPaid && (
        <button
          type="submit"
          disabled={verifying || !code.trim() || order.status === 'CANCELLED'}
          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-green-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 size={14} />
          {verifying
            ? t('seller.pickup.verifying')
            : t('seller.pickup.verifyButton')}
        </button>
      )}
    </form>
  );
}

export function SellerDashboardPage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<'products' | 'orders' | 'wallet'>(
    'products'
  );
  const [stats, setStats] = useState<SellerStats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Estado do formulário de criação/edição de produto
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [priceUsd, setPriceUsd] = useState('');
  const [stock, setStock] = useState('1');
  const [description, setDescription] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Upload e reenquadramento das fotos do produto
  const productImageInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingProductFile, setPendingProductFile] = useState<File | null>(
    null
  );

  const isAllowed = user && (user.role === 'SELLER' || user.role === 'ADMIN');

  const extractError = useCallback(
    (err: unknown) => {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        if (code) {
          return t(`seller.errors.${code}`, {
            defaultValue: t(`upload.errors.${code}`, {
              defaultValue: t('seller.errors.GENERIC'),
            }),
          });
        }
        return t('seller.errors.GENERIC');
      }
      return t('seller.errors.GENERIC');
    },
    [t]
  );

  const loadData = useCallback(async () => {
    if (!isAllowed) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [statsRes, productsRes, ordersRes, categoriesRes] =
        await Promise.all([
          api.get<{ stats: SellerStats }>('/seller/stats'),
          api.get<{ products: Product[] }>('/seller/products'),
          api.get<{ orders: SellerOrder[] }>('/seller/orders'),
          api.get<{ categories: Category[] }>('/categories'),
        ]);

      setStats(statsRes.data.stats);
      setProducts(productsRes.data.products);
      setOrders(ordersRes.data.orders);
      setCategories(categoriesRes.data.categories);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }, [isAllowed, extractError]);

  useEffect(() => {
    if (authLoading) return;
    loadData();
  }, [authLoading, loadData]);

  function openCreateForm() {
    setEditingId(null);
    setTitle('');
    setCategoryId(categories[0]?.id || '');
    setPriceUsd('');
    setStock('1');
    setDescription('');
    setImageUrls([]);
    setActive(true);
    setError(null);
    setNotice(null);
    setShowForm(true);
  }

  function openEditForm(product: Product) {
    setEditingId(product.id);
    setTitle(product.title);
    setCategoryId(product.category.id);
    setPriceUsd((product.priceCents / 100).toFixed(2));
    setStock(String(product.stock));
    setDescription(product.description);
    setImageUrls(product.images.map((img) => img.url));
    setActive(product.active);
    setError(null);
    setNotice(null);
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setPendingProductFile(null);
  }

  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  function handleProductFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      validatePublicImageFile(file, file.name);
      setPendingProductFile(file);
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, t('upload.uploadError'))
          : t('upload.uploadError')
      );
    }
  }

  async function handleConfirmProductCrop(blob: Blob) {
    setError(null);
    setUploadingImage(true);
    setUploadProgress(0);
    try {
      const uploadedUrl = await uploadImageBlob(blob, 'product.jpg', {
        onProgress: (pct) => setUploadProgress(pct),
      });
      setImageUrls((prev) => [...prev, uploadedUrl]);
      setPendingProductFile(null);
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, t('upload.uploadError'))
          : t('upload.uploadError')
      );
      setPendingProductFile(null);
    } finally {
      setUploadingImage(false);
      setUploadProgress(null);
    }
  }

  function handleRemoveImage(index: number) {
    setImageUrls((prev) => prev.filter((_, i) => i !== index));
  }

  function handleMakePrimaryImage(index: number) {
    setImageUrls((prev) => {
      if (index <= 0 || index >= prev.length) return prev;
      const next = [...prev];
      const [chosen] = next.splice(index, 1);
      next.unshift(chosen);
      return next;
    });
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const parsedPrice = Number.parseFloat(priceUsd.replace(',', '.'));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError(t('seller.errors.INVALID_PRICE'));
      return;
    }

    const priceCents = Math.round(parsedPrice * 100);
    const parsedStock = Math.max(0, Number.parseInt(stock, 10) || 0);

    setSaving(true);
    try {
      if (editingId) {
        await api.patch(`/products/${editingId}`, {
          title: title.trim(),
          categoryId,
          priceCents,
          stock: parsedStock,
          description: description.trim(),
          active,
          images: imageUrls,
        });
      } else {
        await api.post('/products', {
          title: title.trim(),
          categoryId,
          priceCents,
          stock: parsedStock,
          description: description.trim(),
          images: imageUrls.length > 0 ? imageUrls : undefined,
        });
      }

      closeForm();
      setNotice(t('seller.savedNotice'));
      await loadData();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(product: Product) {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/products/${product.id}`, { active: !product.active });
      await loadData();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function handleDeleteProduct(product: Product) {
    const confirmed = window.confirm(
      t('seller.confirmDelete', { title: product.title })
    );
    if (!confirmed) return;

    setError(null);
    setNotice(null);
    try {
      await api.delete(`/products/${product.id}`);
      await loadData();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function handleStatusChange(orderId: string, status: OrderStatus) {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/seller/orders/${orderId}/status`, { status });
      setNotice(t('seller.savedNotice'));
      await loadData();
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-gray-500">
        {t('seller.loading')}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <Store size={40} className="mx-auto text-brand-primary" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            {t('seller.accessDeniedTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('seller.accessDeniedDesc')}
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

  if (!isAllowed) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <Store size={40} className="mx-auto text-gray-400" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            {t('seller.accessDeniedTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('seller.accessDeniedDesc')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {t('seller.title')}
          </h1>
          <p className="mt-1 text-sm text-gray-500">{t('seller.subtitle')}</p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
        >
          <Plus size={18} />
          {t('seller.newProduct')}
        </button>
      </div>

      {/* Indicadores */}
      {stats && (
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('seller.stats.revenue')}
              </span>
              <DollarSign size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {formatPrice(stats.netPayoutCents ?? stats.revenueCents)}
            </p>
            <p className="mt-1 text-[11px] text-gray-500">
              {t('seller.stats.grossAndFee', {
                gross: formatPrice(stats.revenueCents),
                fee: formatPrice(stats.platformFeeCents ?? 0),
              })}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('seller.stats.orders')}
              </span>
              <ShoppingBag size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {stats.totalOrders}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('seller.stats.unitsSold')}
              </span>
              <Package size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {stats.unitsSold}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('seller.stats.products')}
              </span>
              <Store size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {stats.activeProducts} / {stats.totalProducts}
            </p>
            {stats.lowStockProducts > 0 && (
              <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700">
                <AlertTriangle size={13} />
                {t('seller.stats.lowStock', { count: stats.lowStockProducts })}
              </p>
            )}
          </div>
        </div>
      )}

      {notice && (
        <div className="mt-5 flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="mt-5 rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Formulário de criar/editar produto */}
      {showForm && (
        <form
          onSubmit={handleSaveProduct}
          className="mt-6 rounded-xl border border-brand-accent/40 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex items-center justify-between border-b border-gray-100 pb-4">
            <h2 className="text-lg font-bold text-gray-900">
              {editingId ? t('seller.editProduct') : t('seller.newProduct')}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              className="cursor-pointer text-gray-400 hover:text-gray-700"
            >
              <X size={20} />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="prod-title"
                className="block text-sm font-medium text-gray-700"
              >
                {t('seller.form.titleLabel')}
              </label>
              <input
                id="prod-title"
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('seller.form.titlePlaceholder')}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label
                htmlFor="prod-category"
                className="block text-sm font-medium text-gray-700"
              >
                {t('seller.form.categoryLabel')}
              </label>
              <select
                id="prod-category"
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="prod-price"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('seller.form.priceLabel')}
                </label>
                <input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(e.target.value)}
                  placeholder={t('seller.form.pricePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-stock"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('seller.form.stockLabel')}
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  min="0"
                  required
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="prod-desc"
                className="block text-sm font-medium text-gray-700"
              >
                {t('seller.form.descriptionLabel')}
              </label>
              <textarea
                id="prod-desc"
                required
                minLength={10}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('seller.form.descriptionPlaceholder')}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            {/* Anexo de fotos do dispositivo + galeria */}
            <div className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-sm font-medium text-gray-700">
                    {t('upload.addProductImage')} ({imageUrls.length}/
                    {MAX_PRODUCT_IMAGES})
                  </span>
                  <p className="text-xs text-gray-500">
                    {t('upload.productImagesHint')}
                  </p>
                </div>

                <input
                  ref={productImageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleProductFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={
                    uploadingImage || imageUrls.length >= MAX_PRODUCT_IMAGES
                  }
                  onClick={() => productImageInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-primary bg-brand-light px-3.5 py-2 text-xs font-bold text-brand-primary transition hover:bg-blue-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ImagePlus size={16} />
                  {uploadingImage && uploadProgress !== null
                    ? t('upload.uploadingProgress', {
                        percent: uploadProgress,
                      })
                    : t('upload.addProductImage')}
                </button>
              </div>

              {uploadingImage && uploadProgress !== null && (
                <div className="mt-2.5 space-y-1">
                  <div className="flex items-center justify-between text-xs font-medium text-gray-600">
                    <span>{t('upload.uploading')}</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-md bg-gray-100">
                    <div
                      className="h-full rounded-md bg-brand-primary transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {imageUrls.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                  {imageUrls.map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      className={`group relative overflow-hidden rounded-lg border bg-gray-50 ${
                        index === 0
                          ? 'border-brand-primary ring-1 ring-brand-primary/30'
                          : 'border-gray-200'
                      }`}
                    >
                      <div className="aspect-square w-full overflow-hidden">
                        <img
                          src={getMediaVariantUrl(url, 'thumb')}
                          alt={`Foto ${index + 1}`}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => applyMediaVariantFallback(e, url)}
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveImage(index)}
                        title={t('seller.delete')}
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-black/65 text-white transition hover:bg-red-600"
                      >
                        <X size={13} />
                      </button>

                      {index === 0 ? (
                        <span className="block bg-brand-primary py-1 text-center text-[10px] font-bold text-white">
                          {t('upload.primaryBadge')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleMakePrimaryImage(index)}
                          className="flex w-full cursor-pointer items-center justify-center gap-1 bg-white py-1 text-[10px] font-semibold text-gray-700 hover:bg-brand-light hover:text-brand-primary"
                        >
                          <Star size={10} />
                          {t('upload.makePrimary')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {editingId && (
              <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300"
                />
                {t('seller.form.activeLabel')}
              </label>
            )}
          </div>

          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={closeForm}
              className="cursor-pointer rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {t('seller.form.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-lg bg-brand-primary px-5 py-2 text-sm font-bold text-white hover:bg-brand-secondary disabled:opacity-60"
            >
              {saving
                ? t('seller.form.saving')
                : editingId
                  ? t('seller.form.saveUpdate')
                  : t('seller.form.saveCreate')}
            </button>
          </div>
        </form>
      )}

      {/* Abas */}
      <div className="mt-8 flex gap-2 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'products'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          {t('seller.tabs.products', { count: products.length })}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'orders'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          {t('seller.tabs.orders', { count: orders.length })}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('wallet')}
          className={`inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'wallet'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Wallet size={15} />
          {t('seller.tabs.wallet')}
        </button>
      </div>

      {/* Conteúdo: Produtos */}
      {activeTab === 'products' && (
        <div className="mt-5 space-y-3">
          {products.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
              {t('seller.emptyProducts')}
            </div>
          ) : (
            products.map((product) => {
              const cover = product.images[0]?.url;

              return (
                <div
                  key={product.id}
                  className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
                >
                  <Link
                    to={`/product/${product.slug}`}
                    className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-gray-50 p-1.5"
                  >
                    {cover ? (
                      <img
                        src={getMediaVariantUrl(cover, 'thumb')}
                        alt={product.title}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => applyMediaVariantFallback(e, cover)}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <Package size={24} className="text-gray-400" />
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/product/${product.slug}`}
                        className="font-semibold text-gray-900 hover:text-brand-primary"
                      >
                        {product.title}
                      </Link>
                      <span
                        className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
                          product.active
                            ? 'bg-green-100 text-green-800'
                            : 'bg-gray-200 text-gray-700'
                        }`}
                      >
                        {product.active
                          ? t('seller.activeBadge')
                          : t('seller.pausedBadge')}
                      </span>
                    </div>

                    <p className="mt-1 text-xs text-gray-500">
                      {product.category.name} ·{' '}
                      <strong className="text-gray-800">
                        {formatPrice(product.priceCents)}
                      </strong>{' '}
                      · {t('seller.stockLabel', { count: product.stock })}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditForm(product)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      <Pencil size={14} />
                      {t('seller.edit')}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleActive(product)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      {product.active ? (
                        <EyeOff size={14} />
                      ) : (
                        <Eye size={14} />
                      )}
                      {product.active
                        ? t('seller.pause')
                        : t('seller.activate')}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteProduct(product)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                      {t('seller.delete')}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Conteúdo: Pedidos recebidos */}
      {activeTab === 'orders' && (
        <div className="mt-5 space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
              {t('seller.emptyOrders')}
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-5 py-3.5 text-sm">
                  <div>
                    <span className="font-bold text-gray-900">
                      {t('orders.orderNumber', {
                        id: order.id.slice(0, 8).toUpperCase(),
                      })}
                    </span>
                    <span className="ml-3 text-xs text-gray-500">
                      {new Date(order.createdAt).toLocaleDateString()}
                    </span>
                    <p className="mt-0.5 text-xs text-gray-600">
                      {t('seller.buyerLabel')}:{' '}
                      <strong>{order.buyer.name}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.payment && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">
                        <CreditCard size={12} />
                        {order.payment.provider} ·{' '}
                        {t(`payment.status.${order.payment.status}`)}
                      </span>
                    )}

                    <span
                      className={`rounded-md px-3 py-1 text-xs font-bold ${STATUS_STYLES[order.status]}`}
                    >
                      {t(`orders.status.${order.status}`)}
                    </span>

                    {order.fulfillmentType !== 'PICKUP' &&
                      order.status === 'PAID' &&
                      order.payment?.status === 'SUCCEEDED' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusChange(order.id, 'SHIPPED')
                          }
                          className="cursor-pointer rounded-md bg-brand-primary px-3 py-1 text-xs font-bold text-white transition hover:bg-brand-secondary"
                        >
                          Make kòm voye
                        </button>
                      )}
                  </div>
                </div>

                <div className="divide-y divide-gray-100 px-5">
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-gray-800">
                          {item.product.title}
                        </p>
                        <p className="text-xs text-gray-500">
                          {t('orders.quantityShort', { count: item.quantity })} ·{' '}
                          {formatPrice(item.unitPriceCents)}
                        </p>
                      </div>
                      <p className="font-bold text-gray-900">
                        {formatPrice(item.unitPriceCents * item.quantity)}
                      </p>
                    </div>
                  ))}
                </div>

                {(order.recipientName || order.isGiftForOther) && (
                  <div className="flex flex-wrap items-center gap-3 border-t border-gray-100 bg-amber-50/40 px-5 py-2.5 text-xs text-gray-700">
                    {order.isGiftForOther && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2 py-0.5 font-bold text-brand-secondary">
                        <Gift size={12} />
                        {t('orders.giftBadge')}
                      </span>
                    )}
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

                {order.fulfillmentType === 'PICKUP' ? (
                  <PickupVerifier
                    order={order}
                    onVerified={async () => {
                      setNotice(t('seller.pickup.verifiedNotice'));
                      await loadData();
                    }}
                    onError={(err) => setError(extractError(err))}
                  />
                ) : (
                  <ShipmentEditor
                    order={order}
                    onSaved={async () => {
                      setNotice(t('shipment.updatedNotice'));
                      await loadData();
                    }}
                    onError={(err) => setError(extractError(err))}
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/60 px-5 py-3 text-xs text-gray-600 sm:text-sm">
                  <div className="flex items-center gap-1.5">
                    <MapPin
                      size={15}
                      className="shrink-0 text-brand-primary"
                    />
                    <span>
                      {order.shippingAddress ||
                        t('seller.pickup.waitingPayment')}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-gray-900 sm:text-sm">
                    {t('seller.sellerSubtotal', {
                      gross: formatPrice(order.sellerTotalCents),
                      fee: formatPrice(order.sellerFeeCents ?? 0),
                      net: formatPrice(
                        order.sellerNetCents ?? order.sellerTotalCents
                      ),
                    })}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Conteúdo: Carteira e Saques */}
      {activeTab === 'wallet' && (
        <Suspense
          fallback={
            <div className="mt-5 rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              {t('seller.wallet.loading')}
            </div>
          }
        >
          <SellerWalletTab />
        </Suspense>
      )}

      {/* Modal de reenquadramento da foto do produto */}
      {pendingProductFile && (
        <ImageCropperModal
          file={pendingProductFile}
          shape="square"
          outputSize={800}
          title={t('upload.cropProductTitle')}
          onCancel={() => setPendingProductFile(null)}
          onConfirm={handleConfirmProductCrop}
        />
      )}
    </div>
  );
}