import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Mail,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { EmailDailyUsageSnapshot } from '../../types';

export function AdminEmailUsageCard() {
  const { t } = useTranslation();
  const [usage, setUsage] = useState<EmailDailyUsageSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadUsage = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const { data } = await api.get<{ usage: EmailDailyUsageSnapshot }>(
          '/admin/email-usage'
        );
        setUsage(data.usage);
      } catch {
        setError(t('admin.emailUsage.loadError'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [t]
  );

  useEffect(() => {
    loadUsage(false);
  }, [loadUsage]);

  if (loading) {
    return (
      <div
        className="mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
        aria-label={t('admin.emailUsage.loading')}
        data-testid="admin-email-usage-skeleton"
      >
        <div className="h-4 w-48 animate-pulse rounded bg-gray-200" />
        <div className="mt-3 h-2.5 w-full animate-pulse rounded bg-gray-100" />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div className="h-12 animate-pulse rounded-lg bg-gray-100" />
          <div className="h-12 animate-pulse rounded-lg bg-gray-100" />
          <div className="h-12 animate-pulse rounded-lg bg-gray-100" />
          <div className="h-12 animate-pulse rounded-lg bg-gray-100" />
          <div className="h-12 animate-pulse rounded-lg bg-gray-100" />
        </div>
      </div>
    );
  }

  if (error || !usage) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <div className="flex items-center gap-2 font-medium">
          <AlertTriangle size={16} className="shrink-0 text-amber-700" />
          <span>{error || t('admin.emailUsage.loadError')}</span>
        </div>
        <button
          type="button"
          onClick={() => loadUsage(true)}
          disabled={refreshing}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100 active:scale-[0.98] disabled:opacity-60"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          {t('admin.emailUsage.refreshButton')}
        </button>
      </div>
    );
  }

  const clampedPercent = Math.max(0, Math.min(100, usage.usagePercent));
  const isOverWarn = usage.usagePercent >= usage.warnPercent;
  const isOverReserve =
    usage.marketingPaused || usage.usagePercent >= usage.marketingReservePercent;

  const barColor = isOverReserve
    ? 'bg-red-600'
    : isOverWarn
      ? 'bg-amber-500'
      : 'bg-brand-primary';

  const providerLabel =
    usage.primaryProvider === 'none'
      ? t('admin.emailUsage.providerNone')
      : usage.primaryProvider.toUpperCase();

  return (
    <section
      className="mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5"
      data-testid="admin-email-usage-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-light text-brand-primary">
            <Mail size={18} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900 sm:text-base">
              {t('admin.emailUsage.title')}
            </h2>
            <p className="text-xs text-gray-500">
              {t('admin.emailUsage.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">
            {t('admin.emailUsage.primaryProvider')}: {providerLabel}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
              usage.fallbackConfigured
                ? 'bg-green-100 text-green-800'
                : 'bg-gray-100 text-gray-600'
            }`}
          >
            <ShieldCheck size={13} />
            {usage.fallbackConfigured
              ? t('admin.emailUsage.fallbackReady')
              : t('admin.emailUsage.fallbackMissing')}
          </span>
          <button
            type="button"
            onClick={() => loadUsage(true)}
            disabled={refreshing}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98] disabled:opacity-60"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            {t('admin.emailUsage.refreshButton')}
          </button>
        </div>
      </div>

      {/* Barra de progresso honesta */}
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-gray-800">
            {t('admin.emailUsage.sentToday', {
              sent: usage.totalSent,
              limit: usage.dailyLimit,
            })}
          </span>
          <span
            className={
              isOverReserve
                ? 'text-red-700'
                : isOverWarn
                  ? 'text-amber-700'
                  : 'text-brand-primary'
            }
          >
            {t('admin.emailUsage.usagePercent', {
              percent: usage.usagePercent,
            })}
          </span>
        </div>
        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-md bg-gray-100">
          <div
            className={`h-full rounded-md transition-all ${barColor}`}
            style={{ width: `${clampedPercent}%` }}
          />
        </div>
      </div>

      {/* Alertas de limiar */}
      {isOverReserve ? (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          <PauseCircle size={15} className="mt-0.5 shrink-0 text-red-600" />
          <span>
            {t('admin.emailUsage.marketingPausedBanner', {
              percent: usage.marketingReservePercent,
            })}
          </span>
        </div>
      ) : isOverWarn ? (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-700" />
          <span>
            {t('admin.emailUsage.warnBanner', {
              percent: usage.warnPercent,
            })}
          </span>
        </div>
      ) : null}

      {/* Detalhamento compacto por categoria e Plano B */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <div className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
          <p className="text-[11px] font-medium text-gray-500">
            {t('admin.emailUsage.critical')}
          </p>
          <p className="mt-0.5 text-base font-extrabold text-gray-900">
            {usage.criticalSent}
          </p>
        </div>

        <div className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
          <p className="text-[11px] font-medium text-gray-500">
            {t('admin.emailUsage.transactional')}
          </p>
          <p className="mt-0.5 text-base font-extrabold text-gray-900">
            {usage.transactionalSent}
          </p>
        </div>

        <div className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
          <p className="text-[11px] font-medium text-gray-500">
            {t('admin.emailUsage.marketing')}
          </p>
          <p className="mt-0.5 text-base font-extrabold text-gray-900">
            {usage.marketingSent}
          </p>
        </div>

        <div className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
          <p className="text-[11px] font-medium text-gray-500">
            {t('admin.emailUsage.marketingBlocked')}
          </p>
          <p className="mt-0.5 text-base font-extrabold text-amber-700">
            {usage.marketingBlocked}
          </p>
        </div>

        <div className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
          <p className="text-[11px] font-medium text-gray-500">
            {t('admin.emailUsage.fallbackUsed')}
          </p>
          <p className="mt-0.5 text-base font-extrabold text-brand-primary">
            {usage.fallbackUsed}
          </p>
        </div>
      </div>
    </section>
  );
}
