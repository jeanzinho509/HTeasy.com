import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/formatPrice';
import { extractApiErrorCode } from '../../lib/idempotency';
import type {
  AdminOrder,
  EscrowStatus,
  PaginationMeta,
  RefundRequest,
  RefundRequestStatus,
} from '../../types';

const STATUS_FILTERS: Array<RefundRequestStatus | 'ALL'> = [
  'ALL',
  'PENDING_ADMIN',
  'APPROVED',
  'AUTO_APPROVED',
  'REJECTED',
];

const STATUS_BADGE: Record<RefundRequestStatus, string> = {
  PENDING_ADMIN: 'border-amber-200 bg-amber-50 text-amber-900',
  AUTO_APPROVED: 'border-green-200 bg-green-50 text-green-800',
  APPROVED: 'border-green-200 bg-green-50 text-green-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-800',
};

const ESCROW_BADGE: Record<EscrowStatus, string> = {
  DISPUTED: 'border-red-200 bg-red-50 text-red-800',
  REFUNDED: 'border-gray-200 bg-gray-100 text-gray-700',
  RELEASED: 'border-green-200 bg-green-50 text-green-800',
  HELD: 'border-amber-200 bg-amber-50 text-amber-800',
};

function deriveEscrowState(refund: RefundRequest): EscrowStatus {
  if (refund.status === 'PENDING_ADMIN') return 'DISPUTED';
  if (refund.status === 'APPROVED' || refund.status === 'AUTO_APPROVED') {
    return 'REFUNDED';
  }
  return refund.order?.status === 'DELIVERED' ? 'RELEASED' : 'HELD';
}

function getSellerNamesForOrder(
  orders: AdminOrder[] | undefined,
  orderId: string
): string {
  if (!orders) return '';
  const match = orders.find((o) => o.id === orderId);
  if (!match) return '';
  const names = Array.from(
    new Set(match.items.map((item) => item.product.seller.name).filter(Boolean))
  );
  return names.join(', ');
}

export function AdminRefundsTab({
  orders,
  currentAdminId,
  onDecisionComplete,
}: {
  orders?: AdminOrder[];
  currentAdminId?: string;
  onDecisionComplete?: () => void;
}) {
  const { t } = useTranslation();

  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [statusFilter, setStatusFilter] = useState<RefundRequestStatus | 'ALL'>(
    'PENDING_ADMIN'
  );
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});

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

  const fetchRefunds = useCallback(
    async (nextStatus: RefundRequestStatus | 'ALL', nextPage: number) => {
      const query = new URLSearchParams({
        page: String(nextPage),
        limit: '20',
      });
      if (nextStatus !== 'ALL') {
        query.set('status', nextStatus);
      }
      const { data } = await api.get<{
        refunds: RefundRequest[];
        pagination: PaginationMeta;
      }>(`/admin/refunds?${query.toString()}`);
      return data;
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    fetchRefunds(statusFilter, page)
      .then((data) => {
        if (!cancelled) {
          setRefunds(data.refunds);
          setPagination(data.pagination);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(mapError(err));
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
  }, [fetchRefunds, statusFilter, page, mapError]);

  async function reload(nextStatus = statusFilter, nextPage = page) {
    setRefreshing(true);
    setError(null);
    try {
      const data = await fetchRefunds(nextStatus, nextPage);
      setRefunds(data.refunds);
      setPagination(data.pagination);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleFilterChange(next: RefundRequestStatus | 'ALL') {
    setStatusFilter(next);
    setPage(1);
    setNotice(null);
    await reload(next, 1);
  }

  async function handleDecision(
    refund: RefundRequest,
    decision: 'APPROVED' | 'REJECTED'
  ) {
    const note = (notesById[refund.id] || '').trim();
    if (decision === 'REJECTED' && note.length < 5) {
      setError(t('admin.refunds.reviewNoteRequiredOnReject'));
      return;
    }

    setReviewingId(refund.id);
    setError(null);
    setNotice(null);
    try {
      await api.patch<{ refundRequest: RefundRequest }>(
        `/admin/refunds/${refund.id}/review`,
        {
          decision,
          reviewNote: note || undefined,
        }
      );
      setNotesById((prev) => {
        const next = { ...prev };
        delete next[refund.id];
        return next;
      });
      setNotice(t('admin.refunds.updatedSuccess'));
      await reload(statusFilter, page);
      onDecisionComplete?.();
    } catch (err) {
      setError(mapError(err));
    } finally {
      setReviewingId(null);
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
            <RotateCcw size={20} className="text-brand-primary" />
            {t('admin.refunds.title')}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {t('admin.refunds.subtitle')}
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => reload()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          {t('seller.wallet.refreshButton')}
        </button>
      </div>

      {/* Status Filters */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => handleFilterChange(opt)}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              statusFilter === opt
                ? 'border-brand-primary bg-brand-primary text-white'
                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {opt === 'ALL'
              ? t('admin.refunds.filterAll')
              : t(`orders.refund.statuses.${opt}`)}
          </button>
        ))}
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3.5 text-sm font-medium text-green-800"
        >
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700"
        >
          <AlertTriangle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
          {t('admin.refunds.loading')}
        </div>
      ) : refunds.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          {t('admin.refunds.empty')}
        </div>
      ) : (
        <div className="space-y-3">
          {refunds.map((refund) => {
            const escrowState = deriveEscrowState(refund);
            const sellerNames = getSellerNamesForOrder(orders, refund.orderId);
            const isSelfRequest = Boolean(
              currentAdminId && refund.requestedById === currentAdminId
            );
            const isBusy = reviewingId === refund.id;

            return (
              <div
                key={refund.id}
                data-testid={`admin-refund-${refund.id}`}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-gray-900">
                        {t('admin.refunds.orderLabel', {
                          id: refund.orderId.slice(0, 8).toUpperCase(),
                        })}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[refund.status]}`}
                      >
                        {t(`orders.refund.statuses.${refund.status}`)}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ESCROW_BADGE[escrowState]}`}
                      >
                        {t('admin.refunds.escrowStateLabel')}:{' '}
                        {t(`admin.refunds.escrowStates.${escrowState}`)}
                      </span>
                    </div>

                    <p className="text-xs text-gray-700">
                      <span className="font-semibold">
                        {t('admin.refunds.buyerLabel')}:
                      </span>{' '}
                      {refund.requestedBy?.name || refund.requestedById}
                      {refund.requestedBy?.email
                        ? ` (${refund.requestedBy.email})`
                        : ''}
                    </p>

                    {sellerNames && (
                      <p className="text-xs text-gray-700">
                        <span className="font-semibold">
                          {t('admin.refunds.sellerLabel')}:
                        </span>{' '}
                        {sellerNames}
                      </p>
                    )}

                    <p className="mt-1 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-800">
                      <span className="font-semibold">
                        {t('admin.refunds.reasonLabel')}:
                      </span>{' '}
                      {refund.reason}
                    </p>

                    <p className="text-[11px] text-gray-500">
                      <span className="font-semibold">
                        {t('admin.refunds.requestedByLabel')}:
                      </span>{' '}
                      {refund.requestedBy?.name || refund.requestedById} ·{' '}
                      {new Date(refund.createdAt).toLocaleString()}
                      {refund.autoApproved
                        ? ` · ${t('admin.refunds.reviewedByLabel')}: ${t('admin.refunds.autoSystemLabel')}`
                        : refund.reviewedBy
                          ? ` · ${t('admin.refunds.reviewedByLabel')}: ${refund.reviewedBy.name}`
                          : ''}
                    </p>
                  </div>

                  <p className="text-right font-mono text-xl font-black tabular-nums text-gray-900">
                    {formatPrice(refund.amountCents)}
                  </p>
                </div>

                {refund.reviewNote && refund.status !== 'PENDING_ADMIN' && (
                  <p className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                    <span className="font-bold">
                      {t('orders.refund.adminNoteLabel')}:
                    </span>{' '}
                    {refund.reviewNote}
                  </p>
                )}

                {refund.status === 'PENDING_ADMIN' && (
                  <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
                    {isSelfRequest && (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                        <ShieldAlert size={15} className="shrink-0" />
                        <span>{t('admin.refunds.selfApprovalBlocked')}</span>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor={`refund-note-${refund.id}`}
                        className="block text-xs font-semibold text-gray-700"
                      >
                        {t('admin.refunds.reviewNoteLabel')}
                      </label>
                      <textarea
                        id={`refund-note-${refund.id}`}
                        rows={2}
                        value={notesById[refund.id] || ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({
                            ...prev,
                            [refund.id]: e.target.value,
                          }))
                        }
                        placeholder={t('admin.refunds.reviewNotePlaceholder')}
                        className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={isBusy || isSelfRequest}
                        onClick={() => handleDecision(refund, 'APPROVED')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} />
                        {isBusy
                          ? t('admin.refunds.processing')
                          : t('admin.refunds.approveButton')}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || isSelfRequest}
                        onClick={() => handleDecision(refund, 'REJECTED')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <XCircle size={14} />
                        {t('admin.refunds.rejectButton')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={page <= 1 || refreshing}
            onClick={() => {
              const next = Math.max(1, page - 1);
              setPage(next);
              reload(statusFilter, next);
            }}
            className="cursor-pointer rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {t('seller.wallet.prevPage')}
          </button>
          <span className="text-xs text-gray-500">
            {t('seller.wallet.pageInfo', {
              page: pagination.page,
              total: pagination.totalPages,
            })}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages || refreshing}
            onClick={() => {
              const next = page + 1;
              setPage(next);
              reload(statusFilter, next);
            }}
            className="cursor-pointer rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {t('seller.wallet.nextPage')}
          </button>
        </div>
      )}
    </div>
  );
}

export default AdminRefundsTab;
