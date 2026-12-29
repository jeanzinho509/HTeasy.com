import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  AdminExportCreateResponse,
  AdminExportFormat,
  AdminExportRecord,
  AdminExportScope,
  AuditAction,
  AuditLogEntry,
  PaginationMeta,
} from '../../types';

const ALL_AUDIT_ACTIONS: AuditAction[] = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGOUT',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_COMPLETED',
  'SENSITIVE_CONTACT_CHANGED',
  'MFA_ENROLLED',
  'MFA_UNENROLLED',
  'USER_ROLE_CHANGED',
  'USER_STATUS_CHANGED',
  'SELLER_APPLICATION_REVIEWED',
  'WITHDRAWAL_REQUESTED',
  'WITHDRAWAL_REVIEWED',
  'REFUND_REQUESTED',
  'REFUND_REVIEWED',
  'PRIVATE_DOCUMENT_ACCESSED',
  'USER_DATA_EXPORTED',
  'ADMIN_DATA_EXPORTED',
  'ACCOUNT_DELETED_ANONYMIZED',
  'TERMS_ACCEPTED',
];

const TARGET_TYPE_OPTIONS = [
  'User',
  'AuthSession',
  'UserMfa',
  'Order',
  'WithdrawalRequest',
  'RefundRequest',
  'SellerApplication',
  'PrivateDocument',
  'AdminDataExport',
] as const;

const EXPORT_SCOPES: AdminExportScope[] = [
  'ORDERS_SUMMARY',
  'WITHDRAWALS_SUMMARY',
  'AUDIT_LOGS',
];

const EXPORT_FORMATS: AdminExportFormat[] = ['JSON', 'CSV'];

interface PendingAdminDownload {
  id: string;
  scope: AdminExportScope;
  format: AdminExportFormat;
  expiresAt: string;
  expiresInSeconds: number;
  downloadToken: string;
}

async function extractErrorCodeFromAxios(err: unknown): Promise<string | undefined> {
  if (!axios.isAxiosError(err)) return undefined;
  const data = err.response?.data as unknown;
  if (data && typeof data === 'object' && 'code' in data) {
    const code = (data as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) return code.trim();
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text) as { code?: unknown };
      if (typeof parsed.code === 'string' && parsed.code.trim()) {
        return parsed.code.trim();
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function formatMetadataSummary(metadata?: Record<string, unknown> | null): string {
  if (!metadata || typeof metadata !== 'object') return '';
  const entries = Object.entries(metadata).slice(0, 4);
  if (entries.length === 0) return '';
  return entries
    .map(([key, value]) => {
      const rendered =
        value === null || value === undefined
          ? 'null'
          : typeof value === 'object'
            ? JSON.stringify(value)
            : String(value);
      return `${key}: ${rendered.slice(0, 48)}`;
    })
    .join(' · ');
}

function resolveExportStatus(
  record: AdminExportRecord
): 'DOWNLOADED' | 'EXPIRED' | 'AVAILABLE' {
  if (record.downloadedAt) return 'DOWNLOADED';
  if (new Date(record.expiresAt).getTime() <= Date.now()) return 'EXPIRED';
  return 'AVAILABLE';
}

function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-14 w-full animate-pulse rounded-lg bg-gray-100"
        />
      ))}
    </div>
  );
}

export function AdminAuditExportsTab() {
  const { t } = useTranslation();

  // Bloco A: Trilha de Auditoria
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [actionFilter, setActionFilter] = useState<string>('');
  const [targetTypeFilter, setTargetTypeFilter] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [loadingLogs, setLoadingLogs] = useState<boolean>(true);
  const [logsError, setLogsError] = useState<string | null>(null);

  // Bloco B: Exportacoes Seguras (token mantido exclusivamente em memoria)
  const [exportsList, setExportsList] = useState<AdminExportRecord[]>([]);
  const [loadingExports, setLoadingExports] = useState<boolean>(true);
  const [exportScope, setExportScope] =
    useState<AdminExportScope>('ORDERS_SUMMARY');
  const [exportFormat, setExportFormat] = useState<AdminExportFormat>('CSV');
  const [creatingExport, setCreatingExport] = useState<boolean>(false);
  const [downloadingExport, setDownloadingExport] = useState<boolean>(false);
  const [pendingDownload, setPendingDownload] =
    useState<PendingAdminDownload | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const translateAdminError = useCallback(
    (code?: string) => {
      if (!code) return t('admin.errors.GENERIC');
      return t(`admin.audit.errors.${code}`, {
        defaultValue: t(`admin.errors.${code}`, {
          defaultValue: t(`auth.errors.${code}`, {
            defaultValue: t('admin.errors.GENERIC'),
          }),
        }),
      });
    },
    [t]
  );

  const loadAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    setLogsError(null);
    try {
      const params: Record<string, string | number> = {
        page,
        limit: 20,
      };
      if (actionFilter) params.action = actionFilter;
      if (targetTypeFilter) params.targetType = targetTypeFilter;
      if (fromDate) params.from = `${fromDate}T00:00:00.000Z`;
      if (toDate) params.to = `${toDate}T23:59:59.999Z`;

      const { data } = await api.get<{
        logs: AuditLogEntry[];
        pagination: PaginationMeta;
      }>('/admin/audit-logs', { params });

      setLogs(data.logs || []);
      setPagination(
        data.pagination || {
          page,
          limit: 20,
          total: data.logs?.length ?? 0,
          totalPages: 1,
        }
      );
    } catch (err) {
      const code = await extractErrorCodeFromAxios(err);
      setLogsError(translateAdminError(code));
    } finally {
      setLoadingLogs(false);
    }
  }, [actionFilter, targetTypeFilter, fromDate, toDate, page, translateAdminError]);

  const loadExports = useCallback(async () => {
    setLoadingExports(true);
    try {
      const { data } = await api.get<{ exports: AdminExportRecord[] }>(
        '/admin/exports'
      );
      setExportsList(data.exports || []);
    } catch (err) {
      const code = await extractErrorCodeFromAxios(err);
      setExportError(translateAdminError(code));
    } finally {
      setLoadingExports(false);
    }
  }, [translateAdminError]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  useEffect(() => {
    loadExports();
  }, [loadExports]);

  async function handleCreateExport() {
    if (creatingExport) return;
    setCreatingExport(true);
    setExportError(null);
    setExportNotice(null);

    try {
      const { data } = await api.post<AdminExportCreateResponse>(
        '/admin/exports',
        {
          scope: exportScope,
          format: exportFormat,
        }
      );

      // Token mantido exclusivamente em memoria React (nunca localStorage/sessionStorage/URL)
      setPendingDownload({
        id: data.export.id,
        scope: data.export.scope,
        format: data.export.format,
        expiresAt: data.export.expiresAt,
        expiresInSeconds: data.export.expiresInSeconds,
        downloadToken: data.downloadToken,
      });
      setExportNotice(t('admin.exports.readyNotice'));
      await loadExports();
    } catch (err) {
      const code = await extractErrorCodeFromAxios(err);
      setExportError(translateAdminError(code));
    } finally {
      setCreatingExport(false);
    }
  }

  async function handleDownloadPending() {
    if (!pendingDownload || downloadingExport) return;
    setDownloadingExport(true);
    setExportError(null);
    setExportNotice(null);

    const current = pendingDownload;
    try {
      const response = await api.get<Blob>(
        `/admin/exports/${current.id}/download`,
        {
          params: { token: current.downloadToken },
          responseType: 'blob',
        }
      );

      const ext = current.format === 'CSV' ? 'csv' : 'json';
      const contentType =
        current.format === 'CSV'
          ? 'text/csv; charset=utf-8'
          : 'application/json; charset=utf-8';
      const blob =
        response.data instanceof Blob
          ? response.data
          : new Blob(
              [
                typeof response.data === 'string'
                  ? response.data
                  : JSON.stringify(response.data, null, 2),
              ],
              { type: contentType }
            );

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `hteasy-${current.scope.toLowerCase()}-${new Date()
        .toISOString()
        .slice(0, 10)}.${ext}`;
      link.click();
      URL.revokeObjectURL(objectUrl);

      setPendingDownload(null);
      setExportNotice(t('admin.exports.downloadedNotice'));
      await Promise.all([loadExports(), loadAuditLogs()]);
    } catch (err) {
      const code = await extractErrorCodeFromAxios(err);
      setExportError(translateAdminError(code));
      if (
        code === 'EXPORT_LINK_EXPIRED' ||
        code === 'EXPORT_ALREADY_USED' ||
        code === 'INVALID_EXPORT_TOKEN'
      ) {
        setPendingDownload(null);
      }
      await loadExports();
    } finally {
      setDownloadingExport(false);
    }
  }

  return (
    <div className="mt-5 space-y-6">
      {/* BLOCO B: Exportacoes Seguras (Validade 5 min / Uso Unico) */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-brand-primary">
              <FileSpreadsheet size={19} />
              <h2 className="text-base font-bold text-gray-900">
                {t('admin.exports.title')}
              </h2>
            </div>
            <p className="mt-1 text-xs text-gray-600">
              {t('admin.exports.subtitle')}
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-gray-700">
          <Lock size={14} className="mt-0.5 shrink-0 text-brand-primary" />
          <span>{t('admin.exports.securityNotice')}</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
          <div>
            <label
              htmlFor="admin-export-scope"
              className="block text-xs font-bold text-gray-700"
            >
              {t('admin.exports.scopeLabel')}
            </label>
            <select
              id="admin-export-scope"
              value={exportScope}
              onChange={(e) =>
                setExportScope(e.target.value as AdminExportScope)
              }
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-primary"
            >
              {EXPORT_SCOPES.map((scope) => (
                <option key={scope} value={scope}>
                  {t(`admin.exports.scopes.${scope}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="admin-export-format"
              className="block text-xs font-bold text-gray-700"
            >
              {t('admin.exports.formatLabel')}
            </label>
            <select
              id="admin-export-format"
              value={exportFormat}
              onChange={(e) =>
                setExportFormat(e.target.value as AdminExportFormat)
              }
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-primary"
            >
              {EXPORT_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              disabled={creatingExport}
              onClick={handleCreateExport}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-brand-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download size={16} />
              {creatingExport
                ? t('admin.exports.creating')
                : t('admin.exports.createButton')}
            </button>
          </div>
        </div>

        {pendingDownload && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-green-200 bg-green-50/80 p-4">
            <div className="space-y-0.5 text-xs text-green-900">
              <p className="font-bold">
                {t(`admin.exports.scopes.${pendingDownload.scope}`)} (
                {pendingDownload.format})
              </p>
              <p className="inline-flex items-center gap-1 text-green-800">
                <Clock size={13} />
                {t('admin.exports.expiresAtLabel', {
                  time: new Date(pendingDownload.expiresAt).toLocaleTimeString(),
                })}
              </p>
            </div>

            <button
              type="button"
              disabled={downloadingExport}
              onClick={handleDownloadPending}
              className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-green-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-green-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download size={14} />
              {downloadingExport
                ? t('admin.exports.downloading')
                : t('admin.exports.downloadNowButton')}
            </button>
          </div>
        )}

        {exportNotice && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-green-50 p-3 text-xs font-medium text-green-800">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{exportNotice}</span>
          </div>
        )}

        {exportError && (
          <div
            role="alert"
            className="mt-3 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700"
          >
            {exportError}
          </div>
        )}

        {/* Historico recente de exportacoes */}
        <div className="mt-5 border-t border-gray-100 pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500">
            {t('admin.exports.historyTitle')}
          </h3>

          <div className="mt-3">
            {loadingExports ? (
              <ListSkeleton rows={2} />
            ) : exportsList.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50/60 px-4 py-4 text-center text-xs text-gray-500">
                {t('admin.exports.emptyHistory')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-gray-200 bg-gray-50 text-[11px] uppercase text-gray-500">
                    <tr>
                      <th className="px-3 py-2">{t('admin.exports.colScope')}</th>
                      <th className="px-3 py-2">
                        {t('admin.exports.colRequestedBy')}
                      </th>
                      <th className="px-3 py-2">
                        {t('admin.exports.colRecords')}
                      </th>
                      <th className="px-3 py-2">
                        {t('admin.exports.colStatus')}
                      </th>
                      <th className="px-3 py-2">{t('admin.exports.colDate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {exportsList.map((item) => {
                      const status = resolveExportStatus(item);
                      const statusClass =
                        status === 'DOWNLOADED'
                          ? 'bg-gray-100 text-gray-700'
                          : status === 'EXPIRED'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-green-100 text-green-800';

                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5 font-semibold text-gray-900">
                            {t(`admin.exports.scopes.${item.scope}`)}{' '}
                            <span className="ml-1 rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-600">
                              {item.format}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-gray-600">
                            {item.requestedBy
                              ? `${item.requestedBy.name} (${item.requestedBy.email})`
                              : t('admin.audit.systemActor')}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-gray-700">
                            {item.recordCount}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${statusClass}`}
                            >
                              {t(`admin.exports.statuses.${status}`)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-gray-500">
                            {new Date(item.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* BLOCO A: Trilha de Auditoria Paginada */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-brand-primary">
              <ShieldAlert size={19} />
              <h2 className="text-base font-bold text-gray-900">
                {t('admin.audit.title')}
              </h2>
            </div>
            <p className="mt-1 text-xs text-gray-600">
              {t('admin.audit.subtitle')}
            </p>
          </div>

          <button
            type="button"
            disabled={loadingLogs}
            onClick={loadAuditLogs}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              size={14}
              className={loadingLogs ? 'animate-spin' : ''}
            />
            {t('admin.audit.refreshButton')}
          </button>
        </div>

        {/* Filtros com rotulos fixos acima dos campos */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="audit-filter-action"
              className="block text-xs font-bold text-gray-700"
            >
              {t('admin.audit.filterAction')}
            </label>
            <select
              id="audit-filter-action"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-2 text-xs text-gray-800 outline-none focus:border-brand-primary"
            >
              <option value="">{t('admin.audit.allActions')}</option>
              {ALL_AUDIT_ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {t(`admin.audit.actions.${action}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="audit-filter-target"
              className="block text-xs font-bold text-gray-700"
            >
              {t('admin.audit.filterTargetType')}
            </label>
            <select
              id="audit-filter-target"
              value={targetTypeFilter}
              onChange={(e) => {
                setTargetTypeFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-2 text-xs text-gray-800 outline-none focus:border-brand-primary"
            >
              <option value="">{t('admin.audit.allTargets')}</option>
              {TARGET_TYPE_OPTIONS.map((target) => (
                <option key={target} value={target}>
                  {target}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="audit-filter-from"
              className="block text-xs font-bold text-gray-700"
            >
              {t('admin.audit.filterFrom')}
            </label>
            <input
              id="audit-filter-from"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-2 text-xs text-gray-800 outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label
              htmlFor="audit-filter-to"
              className="block text-xs font-bold text-gray-700"
            >
              {t('admin.audit.filterTo')}
            </label>
            <input
              id="audit-filter-to"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-2 text-xs text-gray-800 outline-none focus:border-brand-primary"
            />
          </div>
        </div>

        {logsError && (
          <div
            role="alert"
            className="mt-4 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700"
          >
            {logsError}
          </div>
        )}

        <div className="mt-4">
          {loadingLogs ? (
            <ListSkeleton rows={5} />
          ) : logs.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50/60 px-4 py-8 text-center text-xs text-gray-500">
              {t('admin.audit.empty')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-gray-200 bg-gray-50 text-[11px] uppercase text-gray-500">
                  <tr>
                    <th className="px-3 py-2">{t('admin.audit.colDate')}</th>
                    <th className="px-3 py-2">{t('admin.audit.colAction')}</th>
                    <th className="px-3 py-2">{t('admin.audit.colActor')}</th>
                    <th className="px-3 py-2">{t('admin.audit.colTarget')}</th>
                    <th className="px-3 py-2">{t('admin.audit.colDetails')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {logs.map((entry) => {
                    const metaSummary = formatMetadataSummary(entry.metadata);
                    return (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap px-3 py-2.5 text-gray-500">
                          {new Date(entry.createdAt).toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-brand-secondary">
                            {t(`admin.audit.actions.${entry.action}`, {
                              defaultValue: entry.action,
                            })}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-gray-700">
                          <p className="font-semibold text-gray-900">
                            {entry.actor
                              ? entry.actor.name
                              : t('admin.audit.systemActor')}
                          </p>
                          <p className="text-[11px] text-gray-500">
                            {entry.actor?.email || entry.actorId || ''}
                            {entry.actorRole ? ` · ${entry.actorRole}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-gray-700">
                          <span className="font-semibold">
                            {entry.targetType}
                          </span>
                          {entry.targetId && (
                            <span className="ml-1 font-mono text-[11px] text-gray-500">
                              #{entry.targetId.slice(0, 8)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-gray-600">
                          {entry.ipHash && (
                            <span className="mr-2 font-mono text-gray-400">
                              IP:{entry.ipHash.slice(0, 10)}
                            </span>
                          )}
                          <span>{metaSummary || t('admin.audit.noMetadata')}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Paginacao real */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3 text-xs text-gray-600">
          <span>
            {t('admin.audit.paginationSummary', {
              page: pagination.page,
              totalPages: pagination.totalPages,
              total: pagination.total,
            })}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadingLogs || pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft size={14} />
              {t('admin.audit.prevPage')}
            </button>
            <button
              type="button"
              disabled={loadingLogs || pagination.page >= pagination.totalPages}
              onClick={() =>
                setPage((p) => Math.min(pagination.totalPages, p + 1))
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('admin.audit.nextPage')}
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default AdminAuditExportsTab;
