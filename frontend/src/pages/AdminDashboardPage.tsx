import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  FileText,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShoppingBag,
  Tag,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatPrice } from '../lib/formatPrice';
import { useAuth } from '../contexts/AuthContext';
import { AdminPromotionsTab } from '../components/admin/AdminPromotionsTab';
import type {
  AdminOrder,
  AdminOverview,
  AdminUser,
  Category,
  OrderStatus,
  Role,
} from '../types';
import { AdminSellerApplicationsTab } from '../components/admin/AdminSellerApplicationsTab';
import { AdminEmailUsageCard } from '../components/admin/AdminEmailUsageCard';

const AdminWithdrawalsTab = lazy(
  () => import('../components/admin/AdminWithdrawalsTab')
);
const AdminRefundsTab = lazy(
  () => import('../components/admin/AdminRefundsTab')
);
const AdminAuditExportsTab = lazy(
  () => import('../components/admin/AdminAuditExportsTab')
);

const ROLES: Role[] = ['BUYER', 'SELLER', 'ADMIN'];

const ORDER_STATUSES: OrderStatus[] = [
  'PENDING',
  'PAID',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

const STATUS_STYLES: Record<OrderStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  PAID: 'bg-blue-100 text-blue-800',
  SHIPPED: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

interface AdminSectionErrors {
  overview?: string;
  users?: string;
  categories?: string;
  orders?: string;
}

export function AdminDashboardPage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<
    | 'users'
    | 'categories'
    | 'orders'
    | 'promotions'
    | 'applications'
    | 'withdrawals'
    | 'refunds'
    | 'audit'
  >('users');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sectionErrors, setSectionErrors] = useState<AdminSectionErrors>({});

  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  const isAdmin = user?.role === 'ADMIN';

  const extractError = useCallback(
    (err: unknown) => {
      if (axios.isAxiosError(err)) {
        const code =
          (err.response?.data?.code as string | undefined) ||
          (err.response?.data?.error?.code as string | undefined);
        if (code) {
          return t(`admin.errors.${code}`, {
            defaultValue: t(`admin.audit.errors.${code}`, {
              defaultValue: t(`financialErrors.${code}`, {
                defaultValue: t(`auth.errors.${code}`, {
                  defaultValue: t('admin.errors.GENERIC'),
                }),
              }),
            }),
          });
        }
        if (!err.response) {
          return t('financialErrors.NETWORK_ERROR');
        }
        return t('admin.errors.GENERIC');
      }
      return t('admin.errors.GENERIC');
    },
    [t]
  );

  const loadData = useCallback(
    async (isBackgroundRefresh = false) => {
      if (!isAdmin) {
        setLoading(false);
        return;
      }

      if (isBackgroundRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const [overviewRes, usersRes, categoriesRes, ordersRes] =
          await Promise.allSettled([
            api.get<{ overview: AdminOverview }>('/admin/overview'),
            api.get<{ users: AdminUser[] }>('/admin/users'),
            api.get<{ categories: Category[] }>('/categories'),
            api.get<{ orders: AdminOrder[] }>('/admin/orders'),
          ]);

        const nextErrors: AdminSectionErrors = {};

        if (overviewRes.status === 'fulfilled') {
          setOverview(overviewRes.value.data.overview ?? null);
        } else {
          nextErrors.overview = extractError(overviewRes.reason);
        }

        if (usersRes.status === 'fulfilled') {
          setUsers(usersRes.value.data.users ?? []);
        } else {
          nextErrors.users = extractError(usersRes.reason);
        }

        if (categoriesRes.status === 'fulfilled') {
          setCategories(categoriesRes.value.data.categories ?? []);
        } else {
          nextErrors.categories = extractError(categoriesRes.reason);
        }

        if (ordersRes.status === 'fulfilled') {
          setOrders(ordersRes.value.data.orders ?? []);
        } else {
          nextErrors.orders = extractError(ordersRes.reason);
        }

        setSectionErrors(nextErrors);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isAdmin, extractError]
  );

  useEffect(() => {
    if (authLoading) return;
    loadData(false);
  }, [authLoading, loadData]);

  async function handleRoleChange(userId: string, role: Role) {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/admin/users/${userId}/role`, { role });
      await loadData(true);
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    const name = newCategoryName.trim();
    if (name.length < 2) return;

    setError(null);
    setNotice(null);
    setCreatingCategory(true);
    try {
      await api.post('/categories', { name });
      setNewCategoryName('');
      setNotice(t('admin.categories.createdNotice'));
      await loadData(true);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setCreatingCategory(false);
    }
  }

  async function handleOrderStatusChange(orderId: string, status: OrderStatus) {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/admin/orders/${orderId}/status`, { status });
      await loadData(true);
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-gray-500">
        {t('admin.loading')}
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <Shield size={40} className="mx-auto text-brand-primary" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            {t('admin.accessDeniedTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('admin.accessDeniedDesc')}
          </p>
          {!user && (
            <Link
              to="/login"
              className="mt-6 inline-block rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
            >
              {t('header.signIn')}
            </Link>
          )}
        </div>
      </div>
    );
  }

  const activeSectionError =
    activeTab === 'users'
      ? sectionErrors.users
      : activeTab === 'categories'
        ? sectionErrors.categories
        : activeTab === 'orders'
          ? sectionErrors.orders
          : undefined;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('admin.title')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('admin.subtitle')}</p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => loadData(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          {t('admin.audit.refreshButton')}
        </button>
      </div>

      {/* Erro isolado nos indicadores gerais */}
      {sectionErrors.overview && (
        <div
          role="alert"
          className="mt-5 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900"
        >
          <AlertTriangle size={18} className="shrink-0 text-amber-700" />
          <span>{sectionErrors.overview}</span>
        </div>
      )}

      {/* Indicadores gerais */}
      {overview && (
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('admin.overview.revenue')}
              </span>
              <DollarSign size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {formatPrice(overview.totalRevenueCents)}
            </p>
            <p className="mt-1 text-xs font-medium text-brand-primary">
              {t('admin.overview.platformFees', {
                fees: formatPrice(overview.totalPlatformFeesCents ?? 0),
              })}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('admin.overview.orders')}
              </span>
              <ShoppingBag size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {overview.totalOrders}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('admin.overview.users', { sellers: overview.totalSellers })}
              </span>
              <Users size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {overview.totalUsers}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {t('admin.overview.catalog')}
              </span>
              <Package size={18} className="text-brand-primary" />
            </div>
            <p className="mt-2 text-2xl font-black text-gray-900">
              {overview.totalProducts} / {overview.totalCategories}
            </p>
          </div>
        </div>
      )}

      <AdminEmailUsageCard />

      {notice && (
        <div
          role="status"
          className="mt-5 flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800"
        >
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
        >
          <AlertTriangle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Abas */}
      <div className="mt-8 flex gap-2 overflow-x-auto border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`shrink-0 cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'users'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          {t('admin.tabs.users', { count: users.length })}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('categories')}
          className={`shrink-0 cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'categories'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          {t('admin.tabs.categories', { count: categories.length })}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`shrink-0 cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'orders'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          {t('admin.tabs.orders', { count: orders.length })}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('promotions')}
          className={`shrink-0 cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'promotions'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          {t('coupons.adminTab')}
        </button>

          <button
            type="button"
            onClick={() => setActiveTab('applications')}
            className={`shrink-0 cursor-pointer border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === 'applications'
                ? 'border-brand-primary text-brand-primary'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            Demann Vandè
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('withdrawals')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === 'withdrawals'
                ? 'border-brand-primary text-brand-primary'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <Wallet size={15} />
            {t('admin.tabs.withdrawals')}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('refunds')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === 'refunds'
                ? 'border-brand-primary text-brand-primary'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <RotateCcw size={15} />
            {t('admin.tabs.refunds')}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === 'audit'
                ? 'border-brand-primary text-brand-primary'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <FileText size={15} />
            {t('admin.tabs.audit')}
          </button>
      </div>

      {activeSectionError && (
        <div
          role="alert"
          className="mt-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
        >
          <AlertTriangle size={18} className="shrink-0" />
          <span>{activeSectionError}</span>
        </div>
      )}

      {/* Aba Usuarios */}
      {activeTab === 'users' && (
        <div className="mt-5 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-3">{t('admin.users.name')}</th>
                <th className="px-5 py-3">{t('admin.users.activity')}</th>
                <th className="px-5 py-3">{t('admin.users.role')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map((u) => {
                const isSelf = u.id === user.id;

                return (
                  <tr key={u.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-gray-900">
                        {u.name}{' '}
                        {isSelf && (
                          <span className="ml-1 rounded bg-brand-light px-1.5 py-0.5 text-[10px] font-bold text-brand-primary">
                            {t('admin.users.you')}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">{u.email}</p>
                    </td>

                    <td className="px-5 py-3.5 text-xs text-gray-600">
                      {t('admin.users.productsCount', {
                        count: u._count.products,
                      })}{' '}
                      ·{' '}
                      {t('admin.users.ordersCount', { count: u._count.orders })}
                    </td>

                    <td className="px-5 py-3.5">
                      <select
                        value={u.role}
                        disabled={isSelf}
                        onChange={(e) =>
                          handleRoleChange(u.id, e.target.value as Role)
                        }
                        className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 outline-none focus:border-brand-primary disabled:opacity-50"
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {t(`admin.roles.${role}`)}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Aba Categorias */}
      {activeTab === 'categories' && (
        <div className="mt-5 space-y-5">
          <form
            onSubmit={handleCreateCategory}
            className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <label
                htmlFor="new-cat"
                className="block text-sm font-semibold text-gray-800"
              >
                {t('admin.categories.newTitle')}
              </label>
              <input
                id="new-cat"
                type="text"
                required
                minLength={2}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder={t('admin.categories.namePlaceholder')}
                className="mt-1.5 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <button
              type="submit"
              disabled={creatingCategory}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white hover:bg-brand-secondary disabled:opacity-60"
            >
              <Plus size={16} />
              {creatingCategory
                ? t('admin.categories.creating')
                : t('admin.categories.createButton')}
            </button>
          </form>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <Tag size={18} className="text-brand-primary" />
                  <div>
                    <p className="font-semibold text-gray-900">{cat.name}</p>
                    <p className="text-xs text-gray-500">/{cat.slug}</p>
                  </div>
                </div>
                <span className="rounded-md bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
                  {t('admin.categories.productsCount', {
                    count: cat._count?.products ?? 0,
                  })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Aba Pedidos */}
      {activeTab === 'orders' && (
        <div className="mt-5 space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
              {t('admin.orders.empty')}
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
                      {order.buyer.name} ({order.buyer.email})
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md px-3 py-1 text-xs font-bold ${STATUS_STYLES[order.status]}`}
                    >
                      {t(`orders.status.${order.status}`)}
                    </span>

                    <select
                      value={order.status}
                      disabled={order.status === 'CANCELLED'}
                      onChange={(e) =>
                        handleOrderStatusChange(
                          order.id,
                          e.target.value as OrderStatus
                        )
                      }
                      className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 outline-none focus:border-brand-primary disabled:opacity-50"
                    >
                      {ORDER_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {t(`orders.status.${status}`)}
                        </option>
                      ))}
                    </select>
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
                          {t('orders.quantityShort', { count: item.quantity })}{' '}
                          ·{' '}
                          {t('admin.orders.sellerLabel', {
                            name: item.product.seller.name,
                          })}
                        </p>
                      </div>
                      <p className="font-bold text-gray-900">
                        {formatPrice(item.unitPriceCents * item.quantity)}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/60 px-5 py-3 text-xs text-gray-600 sm:text-sm">
                  <div className="flex items-center gap-1.5">
                    <MapPin size={15} className="shrink-0 text-brand-primary" />
                    <span>{order.shippingAddress}</span>
                  </div>
                  <p className="font-extrabold text-gray-900">
                    {t('orders.total')}: {formatPrice(order.totalCents)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Aba Cupons e Promocoes */}
      {activeTab === 'promotions' && <AdminPromotionsTab />}
      {activeTab === 'applications' && (
        <AdminSellerApplicationsTab onReviewed={loadData} />
      )}
      {activeTab === 'withdrawals' && (
        <Suspense
          fallback={
            <div className="mt-5 rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              {t('admin.withdrawals.loading')}
            </div>
          }
        >
          <AdminWithdrawalsTab onDecisionComplete={loadData} />
        </Suspense>
      )}
      {activeTab === 'refunds' && (
        <Suspense
          fallback={
            <div className="mt-5 rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              {t('admin.refunds.loading')}
            </div>
          }
        >
          <AdminRefundsTab
            orders={orders}
            currentAdminId={user.id}
            onDecisionComplete={loadData}
          />
        </Suspense>
      )}
      {activeTab === 'audit' && (
        <Suspense
          fallback={
            <div className="mt-5 space-y-3 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="h-5 w-48 animate-pulse rounded bg-gray-200" />
              <div className="h-10 w-full animate-pulse rounded bg-gray-100" />
              <div className="h-10 w-full animate-pulse rounded bg-gray-100" />
              <p className="text-xs text-gray-500">{t('admin.audit.loading')}</p>
            </div>
          }
        >
          <AdminAuditExportsTab />
        </Suspense>
      )}
    </div>
  );
}