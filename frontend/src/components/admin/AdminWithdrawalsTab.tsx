import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/formatPrice';
import { extractApiErrorCode } from '../../lib/idempotency';
import type {
  PaginationMeta,
  WithdrawalRequest,
  WithdrawalStatus,
} from '../../types';

const STATUS_FILTERS: Array<WithdrawalStatus | 'ALL'> = [
  'ALL',
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'REJECTED',
];

const STATUS_BADGE: Record<WithdrawalStatus, string> = {
  PENDING: 'border-amber-200 bg-amber-50 text-amber-800',
  PROCESSING: 'border-blue-200 bg-blue-50 text-blue-800',
  COMPLETED: 'border-green-200 bg-green-50 text-green-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-800',
  CANCELLED: 'border-gray-200 bg-gray-100 text-gray-700',
};

export function AdminWithdrawalsTab({
  onDecisionComplete,
}: {
  onDecisionComplete?: () => void;
}) {
  const { t } = useTranslation();

  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [statusFilter, setStatusFilter] = useState<WithdrawalStatus | 'ALL'>(
    'PENDING'
  );
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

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

  const fetchWithdrawals = useCallback(
    async (nextStatus: WithdrawalStatus | 'ALL', nextPage: number) => {
      const query = new URLSearchParams({
        page: String(nextPage),
        limit: '20',
      });
      if (nextStatus !== 'ALL') {
        query.set('status', nextStatus);
      }
      const { data } = await api.get<{
        withdrawals: WithdrawalRequest[];
        pagination: PaginationMeta;
      }>(`/admin/withdrawals?${query.toString()}`);
      return data;
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    fetchWithdrawals(statusFilter, page)
      .then((data) => {
        if (!cancelled) {
          setWithdrawals(data.withdrawals);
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
  }, [fetchWithdrawals, statusFilter, page, mapError]);

  async function reload(
    nextStatus = statusFilter,
    nextPage = page
  ) {
    setRefreshing(true);
    setError(null);
    try {
      const data = await fetchWithdrawals(nextStatus, nextPage);
      setWithdrawals(data.withdrawals);
      setPagination(data.pagination);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleFilterChange(next: WithdrawalStatus | 'ALL') {
    setStatusFilter(next);
    setPage(1);
    setRejectingId(null);
    setRejectionReason('');
    setNotice(null);
    await reload(next, 1);
  }

  async function handleDecision(
    id: string,
    decision: 'PROCESSING' | 'COMPLETED' | 'REJECTED',
    reason?: string
  ) {
    if (decision === 'REJECTED' && (!reason || reason.trim().length < 5)) {
      setError(t('admin.withdrawals.rejectReasonMinError'));
      return;
    }

    setReviewingId(id);
    setError(null);
    setNotice(null);
    try {
      await api.patch<{ withdrawal: WithdrawalRequest }>(
        `/admin/withdrawals/${id}/review`,
        decision === 'REJECTED'
          ? { decision, rejectionReason: reason!.trim() }
          : { decision }
      );
      setRejectingId(null);
      setRejectionReason('');
      setNotice(t('admin.withdrawals.updatedSuccess'));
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
            <Wallet size={20} className="text-brand-primary" />
            {t('admin.withdrawals.title')}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {t('admin.withdrawals.subtitle')}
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
              ? t('admin.withdrawals.filterAll')
              : t(`seller.wallet.statuses.${opt}`)}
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
          {t('admin.withdrawals.loading')}
        </div>
      ) : withdrawals.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          {t('admin.withdrawals.empty')}
        </div>
      ) : (
        <div className="space-y-3">
          {withdrawals.map((item) => {
            const isActionable =
              item.status === 'PENDING' || item.status === 'PROCESSING';
            const isBusy = reviewingId === item.id;
            const kycApproved = item.seller?.sellerStatus === 'APPROVED';

            return (
              <div
                key={item.id}
                data-testid={`admin-withdrawal-${item.id}`}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-gray-900">
                        {item.seller?.name || item.sellerId}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          kycApproved
                            ? 'border-green-200 bg-green-50 text-green-800'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        <ShieldCheck size={12} />
                        {kycApproved
                          ? t('admin.withdrawals.kycVerified')
                          : t('admin.withdrawals.kycPending')}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[item.status]}`}
                      >
                        {t(`seller.wallet.statuses.${item.status}`)}
                      </span>
                    </div>
                    {item.seller?.email && (
                      <p className="text-xs text-gray-500">
                        {item.seller.email}
                      </p>
                    )}
                    <p className="text-xs text-gray-700">
                      <span className="font-semibold">
                        {t('admin.withdrawals.accountLabel')}:
                      </span>{' '}
                      {item.payoutAccount.accountLabel} (****
                      {item.payoutAccount.accountLast4}) ·{' '}
                      {item.payoutAccount.accountHolderName} ·{' '}
                      {t(`seller.wallet.channels.${item.channel}`)}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {t('admin.withdrawals.requestedAtLabel')}:{' '}
                      {new Date(item.createdAt).toLocaleString()}
                      {item.reviewedBy
                        ? ` · ${t('admin.withdrawals.reviewedByLabel')}: ${item.reviewedBy.name}`
                        : ''}
                    </p>
                  </div>

                  <p className="text-right font-mono text-xl font-black tabular-nums text-gray-900">
                    {formatPrice(item.amountCents)}
                  </p>
                </div>

                {item.status === 'REJECTED' && item.rejectionReason && (
                  <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <span className="font-bold">
                      {t('admin.withdrawals.rejectionReasonLabel')}:
                    </span>{' '}
                    {item.rejectionReason}
                  </p>
                )}

                {isActionable && (
                  <div className="mt-4 border-t border-gray-100 pt-4">
                    {rejectingId === item.id ? (
                      <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-3.5">
                        <div>
                          <label
                            htmlFor={`reject-reason-${item.id}`}
                            className="block text-xs font-semibold text-red-900"
                          >
                            {t('admin.withdrawals.rejectReasonLabelInput')}
                          </label>
                          <textarea
                            id={`reject-reason-${item.id}`}
                            rows={2}
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            placeholder={t(
                              'admin.withdrawals.rejectReasonPlaceholder'
                            )}
                            className="mt-1 w-full rounded-md border border-red-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-500"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setRejectingId(null);
                              setRejectionReason('');
                            }}
                            className="cursor-pointer rounded-lg border border-gray-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                          >
                            {t('admin.withdrawals.cancelRejectButton')}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleDecision(
                                item.id,
                                'REJECTED',
                                rejectionReason
                              )
                            }
                            className="cursor-pointer rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isBusy
                              ? t('admin.withdrawals.processingAction')
                              : t('admin.withdrawals.confirmRejectButton')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          {item.status === 'PENDING' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleDecision(item.id, 'PROCESSING')
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Clock size={14} />
                              {t('admin.withdrawals.markProcessing')}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDecision(item.id, 'COMPLETED')}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <CheckCircle2 size={14} />
                            {isBusy
                              ? t('admin.withdrawals.processingAction')
                              : t('admin.withdrawals.approveMarkPaid')}
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectingId(item.id);
                            setRejectionReason('');
                            setError(null);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <XCircle size={14} />
                          {t('admin.withdrawals.rejectButton')}
                        </button>
                      </div>
                    )}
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

export default AdminWithdrawalsTab;
