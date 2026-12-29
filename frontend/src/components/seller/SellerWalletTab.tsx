import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';
import {
  extractApiErrorCode,
  resolveIdempotencyKey,
  shouldResetIdempotencyKeyOnError,
  type IdempotencySlot,
} from '../../lib/idempotency';
import { useCurrency } from '../../contexts/CurrencyContext';
import type {
  EscrowEntry,
  EscrowStatus,
  PaginationMeta,
  PayoutAccount,
  PayoutChannel,
  SellerWalletSummary,
  WithdrawalRequest,
  WithdrawalStatus,
} from '../../types';

const CHANNELS: PayoutChannel[] = ['MONCASH', 'NATCASH', 'BANK_ACCOUNT'];
const ESCROW_FILTER_OPTIONS: Array<EscrowStatus | 'ALL'> = [
  'ALL',
  'HELD',
  'DISPUTED',
  'RELEASED',
  'REFUNDED',
];

const WITHDRAWAL_BADGE: Record<WithdrawalStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border border-amber-200',
  PROCESSING: 'bg-blue-50 text-blue-800 border border-blue-200',
  COMPLETED: 'bg-green-50 text-green-800 border border-green-200',
  REJECTED: 'bg-red-50 text-red-800 border border-red-200',
  CANCELLED: 'bg-gray-100 text-gray-700 border border-gray-200',
};

const ESCROW_BADGE: Record<EscrowStatus, string> = {
  HELD: 'bg-amber-50 text-amber-800 border border-amber-200',
  DISPUTED: 'bg-red-50 text-red-800 border border-red-200',
  RELEASED: 'bg-green-50 text-green-800 border border-green-200',
  REFUNDED: 'bg-gray-100 text-gray-700 border border-gray-200',
};

function formatDualMoney(
  cents: number,
  mode: 'BOTH' | 'USD' | 'HTG',
  htgRate: number
): { primary: string; secondary?: string } {
  const htgCents = Math.round(cents * htgRate);
  if (mode === 'USD') {
    return { primary: formatPrice(cents) };
  }
  if (mode === 'HTG') {
    return { primary: formatCurrency(htgCents, 'HTG') };
  }
  return {
    primary: formatPrice(cents),
    secondary: `≈ ${formatCurrency(htgCents, 'HTG')}`,
  };
}

function parseUsdInputToCents(raw: string): number {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized || !/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return NaN;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) {
    return NaN;
  }
  return Math.round(value * 100);
}

export function SellerWalletTab() {
  const { t } = useTranslation();
  const { mode, htgRate } = useCurrency();

  const [summary, setSummary] = useState<SellerWalletSummary | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [withdrawalsPagination, setWithdrawalsPagination] =
    useState<PaginationMeta | null>(null);
  const [withdrawalsPage, setWithdrawalsPage] = useState(1);

  const [escrowEntries, setEscrowEntries] = useState<EscrowEntry[]>([]);
  const [escrowPagination, setEscrowPagination] =
    useState<PaginationMeta | null>(null);
  const [escrowPage, setEscrowPage] = useState(1);
  const [escrowFilter, setEscrowFilter] = useState<EscrowStatus | 'ALL'>('ALL');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Payout account creation form state (never persisted to storage)
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [channel, setChannel] = useState<PayoutChannel>('MONCASH');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [walletPhone, setWalletPhone] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [routingNumber, setRoutingNumber] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [accountPassword, setAccountPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountFormError, setAccountFormError] = useState<string | null>(null);

  // Withdrawal request form state
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [withdrawPassword, setWithdrawPassword] = useState('');
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);
  const withdrawalIdempotencyRef = useRef<IdempotencySlot | null>(null);

  const mapError = useCallback(
    (err: unknown): string => {
      const code = extractApiErrorCode(err);
      if (code) {
        return t(`financialErrors.${code}`, {
          defaultValue: t(`auth.errors.${code}`, {
            defaultValue: t('financialErrors.GENERIC'),
          }),
        });
      }
      const hasResponse = Boolean(
        (err as { response?: unknown } | undefined)?.response
      );
      if (!hasResponse) {
        return t('financialErrors.NETWORK_ERROR');
      }
      return t('financialErrors.GENERIC');
    },
    [t]
  );

  const loadAll = useCallback(
    async (
      nextWithdrawalsPage: number,
      nextEscrowPage: number,
      nextEscrowFilter: EscrowStatus | 'ALL'
    ) => {
      const escrowQuery = new URLSearchParams({
        page: String(nextEscrowPage),
        limit: '20',
      });
      if (nextEscrowFilter !== 'ALL') {
        escrowQuery.set('status', nextEscrowFilter);
      }

      const [walletRes, withdrawalsRes, escrowRes] = await Promise.allSettled([
        api.get<SellerWalletSummary>('/seller/wallet'),
        api.get<{
          withdrawals: WithdrawalRequest[];
          pagination: PaginationMeta;
        }>(`/seller/withdrawals?page=${nextWithdrawalsPage}&limit=20`),
        api.get<{
          entries: EscrowEntry[];
          pagination: PaginationMeta;
        }>(`/seller/escrow?${escrowQuery.toString()}`),
      ]);

      if (walletRes.status === 'rejected') {
        throw walletRes.reason;
      }

      return {
        wallet: walletRes.value.data,
        withdrawals:
          withdrawalsRes.status === 'fulfilled'
            ? withdrawalsRes.value.data
            : null,
        escrow: escrowRes.status === 'fulfilled' ? escrowRes.value.data : null,
      };
    },
    []
  );

  const applyLoadedData = useCallback(
    (data: {
      wallet: SellerWalletSummary;
      withdrawals: {
        withdrawals: WithdrawalRequest[];
        pagination: PaginationMeta;
      } | null;
      escrow: { entries: EscrowEntry[]; pagination: PaginationMeta } | null;
    }) => {
      setSummary(data.wallet);
      if (data.withdrawals) {
        setWithdrawals(data.withdrawals.withdrawals);
        setWithdrawalsPagination(data.withdrawals.pagination);
      }
      if (data.escrow) {
        setEscrowEntries(data.escrow.entries);
        setEscrowPagination(data.escrow.pagination);
      }

      setSelectedAccountId((prev) => {
        const accounts = data.wallet.payoutAccounts;
        if (prev && accounts.some((a) => a.id === prev)) {
          return prev;
        }
        const preferred = accounts.find((a) => a.isDefault) ?? accounts[0];
        return preferred ? preferred.id : '';
      });
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    loadAll(1, 1, 'ALL')
      .then((data) => {
        if (!cancelled) {
          applyLoadedData(data);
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
  }, [loadAll, applyLoadedData, mapError]);

  async function handleRefresh(
    wPage = withdrawalsPage,
    ePage = escrowPage,
    eFilter = escrowFilter,
    preserveError = false
  ) {
    setRefreshing(true);
    if (!preserveError) {
      setError(null);
    }
    try {
      const data = await loadAll(wPage, ePage, eFilter);
      applyLoadedData(data);
    } catch (err) {
      if (!preserveError) {
        setError(mapError(err));
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleEscrowFilterChange(nextFilter: EscrowStatus | 'ALL') {
    setEscrowFilter(nextFilter);
    setEscrowPage(1);
    setRefreshing(true);
    setError(null);
    try {
      const escrowQuery = new URLSearchParams({ page: '1', limit: '20' });
      if (nextFilter !== 'ALL') {
        escrowQuery.set('status', nextFilter);
      }
      const { data } = await api.get<{
        entries: EscrowEntry[];
        pagination: PaginationMeta;
      }>(`/seller/escrow?${escrowQuery.toString()}`);
      setEscrowEntries(data.entries);
      setEscrowPagination(data.pagination);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleEscrowPageChange(nextPage: number) {
    setEscrowPage(nextPage);
    setRefreshing(true);
    setError(null);
    try {
      const escrowQuery = new URLSearchParams({
        page: String(nextPage),
        limit: '20',
      });
      if (escrowFilter !== 'ALL') {
        escrowQuery.set('status', escrowFilter);
      }
      const { data } = await api.get<{
        entries: EscrowEntry[];
        pagination: PaginationMeta;
      }>(`/seller/escrow?${escrowQuery.toString()}`);
      setEscrowEntries(data.entries);
      setEscrowPagination(data.pagination);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleWithdrawalsPageChange(nextPage: number) {
    setWithdrawalsPage(nextPage);
    setRefreshing(true);
    setError(null);
    try {
      const { data } = await api.get<{
        withdrawals: WithdrawalRequest[];
        pagination: PaginationMeta;
      }>(`/seller/withdrawals?page=${nextPage}&limit=20`);
      setWithdrawals(data.withdrawals);
      setWithdrawalsPagination(data.pagination);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSavePayoutAccount(e: FormEvent) {
    e.preventDefault();
    if (savingAccount) return;
    setError(null);
    setAccountFormError(null);
    setNotice(null);
    setSavingAccount(true);

    try {
      const payload =
        channel === 'BANK_ACCOUNT'
          ? {
              channel,
              accountHolderName: accountHolderName.trim(),
              accountLabel: accountLabel.trim() || undefined,
              bankName: bankName.trim(),
              accountNumber: accountNumber.trim(),
              routingNumber: routingNumber.trim() || undefined,
              isDefault,
              currentPassword: accountPassword,
            }
          : {
              channel,
              accountHolderName: accountHolderName.trim(),
              accountLabel: accountLabel.trim() || undefined,
              walletPhone: walletPhone.trim(),
              isDefault,
              currentPassword: accountPassword,
            };

      const { data } = await api.post<{
        payoutAccount: PayoutAccount;
        withdrawalLockedUntil: string;
      }>('/seller/payout-accounts', payload);

      // Atualiza imediatamente a lista e o bloqueio de 48h com o retorno do servidor
      setSummary((prev) => {
        if (!prev) return prev;
        const previousAccounts = prev.payoutAccounts.map((acc) =>
          data.payoutAccount.isDefault ? { ...acc, isDefault: false } : acc
        );
        const filtered = previousAccounts.filter(
          (acc) => acc.id !== data.payoutAccount.id
        );
        const nextAccounts = data.payoutAccount.isDefault
          ? [data.payoutAccount, ...filtered]
          : [...filtered, data.payoutAccount];
        return {
          ...prev,
          payoutAccounts: nextAccounts,
          security: {
            ...prev.security,
            withdrawalLockedUntil: data.withdrawalLockedUntil,
            isWithdrawalLocked: true,
          },
        };
      });

      // Clear sensitive inputs from component memory immediately
      setAccountHolderName('');
      setAccountLabel('');
      setWalletPhone('');
      setBankName('');
      setAccountNumber('');
      setRoutingNumber('');
      setAccountPassword('');
      setAccountFormError(null);
      setShowAccountForm(false);
      setSelectedAccountId(data.payoutAccount.id);
      setNotice(t('seller.wallet.accountSavedSuccess'));
      await handleRefresh(1, escrowPage, escrowFilter, true);
    } catch (err) {
      const message = mapError(err);
      setAccountFormError(message);
      setError(message);
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleRequestWithdrawal(e: FormEvent) {
    e.preventDefault();
    if (!summary) return;
    setError(null);
    setNotice(null);

    if (summary.security.isWithdrawalLocked) {
      setError(t('financialErrors.WITHDRAWAL_LOCKED_48H'));
      return;
    }

    const amountCents = parseUsdInputToCents(amountInput);
    if (
      !Number.isInteger(amountCents) ||
      amountCents < summary.limits.minWithdrawalCents ||
      amountCents > summary.limits.maxDailyWithdrawalCents
    ) {
      setError(
        t('seller.wallet.amountRangeError', {
          min: formatPrice(summary.limits.minWithdrawalCents),
          max: formatPrice(summary.limits.maxDailyWithdrawalCents),
        })
      );
      return;
    }

    if (amountCents > summary.wallet.availableCents) {
      setError(t('financialErrors.INSUFFICIENT_AVAILABLE_BALANCE'));
      return;
    }

    if (amountCents > summary.limits.dailyRemainingCents) {
      setError(t('financialErrors.DAILY_WITHDRAWAL_LIMIT_EXCEEDED'));
      return;
    }

    if (!selectedAccountId) {
      setError(t('financialErrors.PAYOUT_ACCOUNT_NOT_FOUND'));
      return;
    }

    setSubmittingWithdrawal(true);

    const idempotencyPayload = {
      payoutAccountId: selectedAccountId,
      amountCents,
    };
    const slot = resolveIdempotencyKey(
      withdrawalIdempotencyRef.current,
      idempotencyPayload
    );
    withdrawalIdempotencyRef.current = slot;

    try {
      await api.post<{
        withdrawal: WithdrawalRequest;
        wallet: {
          heldCents: number;
          availableCents: number;
          totalWithdrawnCents: number;
        };
      }>(
        '/seller/withdrawals',
        {
          payoutAccountId: selectedAccountId,
          amountCents,
          currentPassword: withdrawPassword,
        },
        {
          headers: {
            'Idempotency-Key': slot.key,
          },
        }
      );

      withdrawalIdempotencyRef.current = null;
      setAmountInput('');
      setWithdrawPassword('');
      setNotice(t('seller.wallet.withdrawalRequestedSuccess'));
      setWithdrawalsPage(1);
      await handleRefresh(1, escrowPage, escrowFilter);
    } catch (err) {
      if (shouldResetIdempotencyKeyOnError(err)) {
        withdrawalIdempotencyRef.current = null;
      }
      setError(mapError(err));
    } finally {
      setSubmittingWithdrawal(false);
    }
  }

  if (loading) {
    return (
      <div className="mt-5 rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
        {t('seller.wallet.loading')}
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-700">
        {error || t('financialErrors.GENERIC')}
      </div>
    );
  }

  const pendingWithdrawalsCents = withdrawals
    .filter((w) => w.status === 'PENDING' || w.status === 'PROCESSING')
    .reduce((acc, w) => acc + w.amountCents, 0);

  const pagePlatformFeesCents = escrowEntries.reduce(
    (acc, entry) => acc + entry.platformFeeCents,
    0
  );

  const heldDisplay = formatDualMoney(summary.wallet.heldCents, mode, htgRate);
  const availableDisplay = formatDualMoney(
    summary.wallet.availableCents,
    mode,
    htgRate
  );
  const pendingDisplay = formatDualMoney(
    pendingWithdrawalsCents,
    mode,
    htgRate
  );
  const withdrawnDisplay = formatDualMoney(
    summary.wallet.totalWithdrawnCents,
    mode,
    htgRate
  );

  const parsedAmountCents = parseUsdInputToCents(amountInput);
  const hasValidParsedAmount = Number.isInteger(parsedAmountCents);
  const lockDateFormatted = summary.security.withdrawalLockedUntil
    ? new Date(summary.security.withdrawalLockedUntil).toLocaleString()
    : '';

  const isWithdrawalBlocked =
    summary.security.isWithdrawalLocked ||
    !summary.security.kycApproved ||
    !summary.security.twoFactorEnabled ||
    summary.payoutAccounts.length === 0;

  return (
    <div className="mt-5 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
            <Wallet size={20} className="text-brand-primary" />
            {t('seller.wallet.title')}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {t('seller.wallet.subtitle')}
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => handleRefresh()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          {t('seller.wallet.refreshButton')}
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800"
        >
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
        >
          <AlertTriangle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 48h security lock banner */}
      {summary.security.isWithdrawalLocked && (
        <div
          role="alert"
          data-testid="withdrawal-lock-banner"
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900"
        >
          <Lock size={20} className="mt-0.5 shrink-0 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold">
              {t('seller.wallet.lockBannerTitle')}
            </h3>
            <p className="mt-1 text-xs leading-relaxed">
              {t('seller.wallet.lockBannerBody', { date: lockDateFormatted })}
            </p>
          </div>
        </div>
      )}

      {/* Financial summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-amber-700">
            <span className="text-xs font-semibold">
              {t('seller.wallet.heldBalance')}
            </span>
            <Clock size={16} />
          </div>
          <p
            data-testid="wallet-held-balance"
            className="mt-2 text-right font-mono text-2xl font-black tabular-nums text-gray-900"
          >
            {heldDisplay.primary}
          </p>
          {heldDisplay.secondary && (
            <p className="text-right font-mono text-xs font-medium tabular-nums text-brand-primary">
              {heldDisplay.secondary}
            </p>
          )}
          <p className="mt-2 text-[11px] leading-snug text-gray-500">
            {t('seller.wallet.heldHint')}
          </p>
        </div>

        <div className="rounded-xl border border-green-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-green-700">
            <span className="text-xs font-semibold">
              {t('seller.wallet.availableBalance')}
            </span>
            <CheckCircle2 size={16} />
          </div>
          <p
            data-testid="wallet-available-balance"
            className="mt-2 text-right font-mono text-2xl font-black tabular-nums text-green-700"
          >
            {availableDisplay.primary}
          </p>
          {availableDisplay.secondary && (
            <p className="text-right font-mono text-xs font-medium tabular-nums text-brand-primary">
              {availableDisplay.secondary}
            </p>
          )}
          <p className="mt-2 text-[11px] leading-snug text-gray-500">
            {t('seller.wallet.availableHint')}
          </p>
        </div>

        <div className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-blue-700">
            <span className="text-xs font-semibold">
              {t('seller.wallet.pendingWithdrawals')}
            </span>
            <ArrowDownLeft size={16} />
          </div>
          <p className="mt-2 text-right font-mono text-2xl font-black tabular-nums text-gray-900">
            {pendingDisplay.primary}
          </p>
          {pendingDisplay.secondary && (
            <p className="text-right font-mono text-xs font-medium tabular-nums text-brand-primary">
              {pendingDisplay.secondary}
            </p>
          )}
          <p className="mt-2 text-[11px] leading-snug text-gray-500">
            {t('seller.wallet.pendingHint')}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-gray-600">
            <span className="text-xs font-semibold">
              {t('seller.wallet.totalWithdrawn')}
            </span>
            <Wallet size={16} />
          </div>
          <p className="mt-2 text-right font-mono text-2xl font-black tabular-nums text-gray-900">
            {withdrawnDisplay.primary}
          </p>
          {withdrawnDisplay.secondary && (
            <p className="text-right font-mono text-xs font-medium tabular-nums text-brand-primary">
              {withdrawnDisplay.secondary}
            </p>
          )}
          <p className="mt-2 text-[11px] leading-snug text-gray-500">
            {t('seller.wallet.totalWithdrawnHint')}
          </p>
        </div>
      </div>

      {/* KYC & Withdrawal Limits */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <ShieldCheck size={18} className="text-brand-primary" />
            {t('seller.wallet.kycTitle')}
          </h3>

          <div className="flex flex-wrap gap-2">
            <span
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                summary.security.kycApproved
                  ? 'border border-green-200 bg-green-50 text-green-800'
                  : 'border border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {summary.security.kycApproved
                ? t('seller.wallet.kycLevelVerified')
                : t('seller.wallet.kycLevelPending')}
            </span>

            <span
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                summary.security.twoFactorEnabled
                  ? 'border border-green-200 bg-green-50 text-green-800'
                  : 'border border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {summary.security.twoFactorEnabled
                ? t('seller.wallet.twoFactorActive')
                : t('seller.wallet.twoFactorMissing')}
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-[11px] font-medium text-gray-500">
              {t('seller.wallet.minPerWithdrawal')}
            </p>
            <p className="mt-1 text-right font-mono text-sm font-bold tabular-nums text-gray-900">
              {formatPrice(summary.limits.minWithdrawalCents)}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-[11px] font-medium text-gray-500">
              {t('seller.wallet.dailyLimit')}
            </p>
            <p className="mt-1 text-right font-mono text-sm font-bold tabular-nums text-gray-900">
              {formatPrice(summary.limits.maxDailyWithdrawalCents)}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-[11px] font-medium text-gray-500">
              {t('seller.wallet.dailyUsed')}
            </p>
            <p className="mt-1 text-right font-mono text-sm font-bold tabular-nums text-gray-900">
              {formatPrice(summary.limits.dailyUsedCents)}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-[11px] font-medium text-gray-500">
              {t('seller.wallet.dailyRemaining')}
            </p>
            <p className="mt-1 text-right font-mono text-sm font-bold tabular-nums text-green-700">
              {formatPrice(summary.limits.dailyRemainingCents)}
            </p>
          </div>
        </div>
      </div>

      {/* Payout Accounts & Withdrawal Request */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Payout Accounts */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
                <CreditCard size={18} className="text-brand-primary" />
                {t('seller.wallet.accountsTitle')}
              </h3>
              <p className="mt-1 text-xs text-gray-500">
                {t('seller.wallet.accountsSubtitle')}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAccountForm((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-primary px-3 py-1.5 text-xs font-bold text-brand-primary transition hover:bg-blue-50"
            >
              {showAccountForm ? <X size={14} /> : <Plus size={14} />}
              {showAccountForm
                ? t('seller.wallet.cancelAddAccount')
                : t('seller.wallet.addAccountButton')}
            </button>
          </div>

          {showAccountForm && (
            <form
              onSubmit={handleSavePayoutAccount}
              className="mt-4 space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4"
            >
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{t('seller.wallet.lockWarning48h')}</span>
              </div>

              <div>
                <label
                  htmlFor="payout-channel"
                  className="block text-xs font-semibold text-gray-700"
                >
                  {t('seller.wallet.channelLabel')}
                </label>
                <select
                  id="payout-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as PayoutChannel)}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                >
                  {CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {t(`seller.wallet.channels.${ch}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="payout-holder"
                  className="block text-xs font-semibold text-gray-700"
                >
                  {t('seller.wallet.holderNameLabel')}
                </label>
                <input
                  id="payout-holder"
                  type="text"
                  required
                  minLength={2}
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder={t('seller.wallet.holderNamePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div>
                <label
                  htmlFor="payout-label"
                  className="block text-xs font-semibold text-gray-700"
                >
                  {t('seller.wallet.accountLabelField')}
                </label>
                <input
                  id="payout-label"
                  type="text"
                  maxLength={80}
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  placeholder={t('seller.wallet.accountLabelPlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              {channel === 'BANK_ACCOUNT' ? (
                <>
                  <div>
                    <label
                      htmlFor="payout-bank-name"
                      className="block text-xs font-semibold text-gray-700"
                    >
                      {t('seller.wallet.bankNameLabel')}
                    </label>
                    <input
                      id="payout-bank-name"
                      type="text"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder={t('seller.wallet.bankNamePlaceholder')}
                      className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="payout-bank-number"
                      className="block text-xs font-semibold text-gray-700"
                    >
                      {t('seller.wallet.accountNumberLabel')}
                    </label>
                    <input
                      id="payout-bank-number"
                      type="text"
                      required
                      autoComplete="off"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder={t('seller.wallet.accountNumberPlaceholder')}
                      className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="payout-routing"
                      className="block text-xs font-semibold text-gray-700"
                    >
                      {t('seller.wallet.routingNumberLabel')}
                    </label>
                    <input
                      id="payout-routing"
                      type="text"
                      autoComplete="off"
                      value={routingNumber}
                      onChange={(e) => setRoutingNumber(e.target.value)}
                      placeholder={t('seller.wallet.routingNumberPlaceholder')}
                      className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label
                    htmlFor="payout-phone"
                    className="block text-xs font-semibold text-gray-700"
                  >
                    {t('seller.wallet.walletPhoneLabel')}
                  </label>
                  <input
                    id="payout-phone"
                    type="tel"
                    required
                    autoComplete="off"
                    value={walletPhone}
                    onChange={(e) => setWalletPhone(e.target.value)}
                    placeholder={t('seller.wallet.walletPhonePlaceholder')}
                    className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                />
                <span>{t('seller.wallet.setAsDefaultLabel')}</span>
              </label>

              <div>
                <label
                  htmlFor="payout-current-password"
                  className="block text-xs font-semibold text-gray-700"
                >
                  {t('seller.wallet.currentPasswordLabel')}
                </label>
                <input
                  id="payout-current-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={accountPassword}
                  onChange={(e) => {
                    setAccountPassword(e.target.value);
                    if (accountFormError) setAccountFormError(null);
                  }}
                  placeholder={t('seller.wallet.currentPasswordPlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              {accountFormError && (
                <div
                  role="alert"
                  data-testid="payout-account-form-error"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700"
                >
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>{accountFormError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={savingAccount}
                className="w-full cursor-pointer rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingAccount
                  ? t('seller.wallet.savingAccount')
                  : t('seller.wallet.saveAccountButton')}
              </button>
            </form>
          )}

          <div className="mt-4 space-y-2.5">
            {summary.payoutAccounts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-200 p-4 text-center text-xs text-gray-500">
                {t('seller.wallet.noAccounts')}
              </p>
            ) : (
              summary.payoutAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50/70 p-3"
                >
                  <div>
                    <p className="text-sm font-bold text-gray-900">
                      {acc.accountLabel}
                    </p>
                    <p className="text-xs text-gray-600">
                      {acc.accountHolderName} ·{' '}
                      {t('seller.wallet.maskedEnding', {
                        last4: acc.accountLast4,
                      })}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-gray-700">
                      {t(`seller.wallet.channels.${acc.channel}`)}
                    </span>
                    {acc.isDefault && (
                      <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-brand-primary">
                        {t('seller.wallet.defaultBadge')}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Withdrawal Request Form */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <ArrowDownLeft size={18} className="text-brand-primary" />
            {t('seller.wallet.requestTitle')}
          </h3>

          {!summary.security.kycApproved ||
          !summary.security.twoFactorEnabled ||
          summary.payoutAccounts.length === 0 ? (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              {t('seller.wallet.requiresKycAnd2faHint')}
            </p>
          ) : null}

          <form onSubmit={handleRequestWithdrawal} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="withdraw-account"
                className="block text-xs font-semibold text-gray-700"
              >
                {t('seller.wallet.selectAccountLabel')}
              </label>
              <select
                id="withdraw-account"
                required
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                disabled={summary.payoutAccounts.length === 0}
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary disabled:bg-gray-100"
              >
                {summary.payoutAccounts.length === 0 ? (
                  <option value="">{t('seller.wallet.noAccounts')}</option>
                ) : (
                  summary.payoutAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountLabel} (****{acc.accountLast4})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="withdraw-amount"
                className="block text-xs font-semibold text-gray-700"
              >
                {t('seller.wallet.amountUsdLabel')}
              </label>
              <input
                id="withdraw-amount"
                type="number"
                step="0.01"
                min={(summary.limits.minWithdrawalCents / 100).toFixed(2)}
                max={(summary.limits.maxDailyWithdrawalCents / 100).toFixed(2)}
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder={t('seller.wallet.amountPlaceholder')}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-right font-mono text-sm tabular-nums outline-none focus:border-brand-primary"
              />
              {hasValidParsedAmount &&
                parsedAmountCents > summary.wallet.availableCents && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {t('seller.wallet.insufficientAvailableHint', {
                      available: formatPrice(summary.wallet.availableCents),
                    })}
                  </p>
                )}
              {hasValidParsedAmount &&
                parsedAmountCents > summary.limits.dailyRemainingCents && (
                  <p className="mt-1 text-xs font-medium text-amber-800">
                    {t('seller.wallet.exceedsDailyRemainingHint', {
                      remaining: formatPrice(summary.limits.dailyRemainingCents),
                    })}
                  </p>
                )}
            </div>

            <div>
              <label
                htmlFor="withdraw-password"
                className="block text-xs font-semibold text-gray-700"
              >
                {t('seller.wallet.currentPasswordLabel')}
              </label>
              <input
                id="withdraw-password"
                type="password"
                required
                autoComplete="current-password"
                value={withdrawPassword}
                onChange={(e) => setWithdrawPassword(e.target.value)}
                placeholder={t('seller.wallet.currentPasswordPlaceholder')}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <button
              type="submit"
              data-testid="request-withdrawal-btn"
              disabled={submittingWithdrawal || isWithdrawalBlocked}
              className="w-full cursor-pointer rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submittingWithdrawal
                ? t('seller.wallet.requestingWithdrawal')
                : summary.security.isWithdrawalLocked
                  ? t('seller.wallet.lockedButtonLabel')
                  : hasValidParsedAmount
                    ? t('seller.wallet.requestButton', {
                        amount: formatPrice(parsedAmountCents),
                      })
                    : t('seller.wallet.requestButtonIdle')}
            </button>
          </form>
        </div>
      </div>

      {/* Withdrawal History */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900">
          {t('seller.wallet.historyTitle')}
        </h3>

        {withdrawals.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-gray-200 p-6 text-center text-xs text-gray-500">
            {t('seller.wallet.noWithdrawals')}
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {withdrawals.map((w) => (
              <div
                key={w.id}
                className="rounded-lg border border-gray-200 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-gray-900">
                      {w.payoutAccount.accountLabel} (****
                      {w.payoutAccount.accountLast4})
                    </p>
                    <p className="text-xs text-gray-500">
                      {t(`seller.wallet.channels.${w.channel}`)} ·{' '}
                      {new Date(w.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${WITHDRAWAL_BADGE[w.status]}`}
                    >
                      {t(`seller.wallet.statuses.${w.status}`)}
                    </span>
                    <span className="text-right font-mono text-sm font-bold tabular-nums text-gray-900">
                      {formatPrice(w.amountCents)}
                    </span>
                  </div>
                </div>

                {w.status === 'REJECTED' && w.rejectionReason && (
                  <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <span className="font-bold">
                      {t('seller.wallet.rejectionReasonLabel')}:
                    </span>{' '}
                    {w.rejectionReason}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {withdrawalsPagination && withdrawalsPagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
            <button
              type="button"
              disabled={withdrawalsPage <= 1 || refreshing}
              onClick={() => handleWithdrawalsPageChange(withdrawalsPage - 1)}
              className="cursor-pointer rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('seller.wallet.prevPage')}
            </button>
            <span className="text-xs text-gray-500">
              {t('seller.wallet.pageInfo', {
                page: withdrawalsPagination.page,
                total: withdrawalsPagination.totalPages,
              })}
            </span>
            <button
              type="button"
              disabled={
                withdrawalsPage >= withdrawalsPagination.totalPages ||
                refreshing
              }
              onClick={() => handleWithdrawalsPageChange(withdrawalsPage + 1)}
              className="cursor-pointer rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('seller.wallet.nextPage')}
            </button>
          </div>
        )}
      </div>

      {/* Escrow Ledger */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              {t('seller.wallet.ledgerTitle')}
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              {t('seller.wallet.ledgerSubtitle')}
            </p>
          </div>
          <p className="text-right font-mono text-xs font-semibold tabular-nums text-gray-600">
            {t('seller.wallet.platformFees')}:{' '}
            {formatPrice(pagePlatformFeesCents)}
          </p>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {ESCROW_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => handleEscrowFilterChange(opt)}
              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                escrowFilter === opt
                  ? 'border-brand-primary bg-brand-primary text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {opt === 'ALL'
                ? t('seller.wallet.filterAll')
                : t(`seller.wallet.escrowStatuses.${opt}`)}
            </button>
          ))}
        </div>

        {escrowEntries.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-gray-200 p-6 text-center text-xs text-gray-500">
            {t('seller.wallet.noEscrowEntries')}
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {escrowEntries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-gray-200 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-gray-900">
                      {t('seller.wallet.orderLabel', {
                        id: entry.orderId.slice(0, 8).toUpperCase(),
                      })}
                    </p>
                    <p className="text-xs text-gray-500">
                      {new Date(entry.createdAt).toLocaleString()}
                      {entry.releaseReason
                        ? ` · ${t(`seller.wallet.releaseReasons.${entry.releaseReason}`)}`
                        : ''}
                    </p>
                  </div>

                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${ESCROW_BADGE[entry.status]}`}
                  >
                    {t(`seller.wallet.escrowStatuses.${entry.status}`)}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-gray-100 pt-2.5 text-xs">
                  <div>
                    <p className="text-gray-500">
                      {t('seller.wallet.grossAmount')}
                    </p>
                    <p className="text-right font-mono font-semibold tabular-nums text-gray-800">
                      {formatPrice(entry.grossCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500">
                      {t('seller.wallet.platformFee')}
                    </p>
                    <p className="text-right font-mono font-semibold tabular-nums text-gray-600">
                      -{formatPrice(entry.platformFeeCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500">
                      {t('seller.wallet.netAmount')}
                    </p>
                    <p className="text-right font-mono font-bold tabular-nums text-gray-900">
                      {formatPrice(entry.netCents)}
                    </p>
                  </div>
                </div>

                {entry.status === 'HELD' && entry.releaseAt && (
                  <p className="mt-2 text-[11px] font-medium text-amber-800">
                    {t('seller.wallet.releaseScheduledFor', {
                      date: new Date(entry.releaseAt).toLocaleString(),
                    })}
                  </p>
                )}
                {entry.status === 'RELEASED' && entry.releasedAt && (
                  <p className="mt-2 text-[11px] font-medium text-green-700">
                    {t('seller.wallet.releasedOn', {
                      date: new Date(entry.releasedAt).toLocaleString(),
                    })}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {escrowPagination && escrowPagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
            <button
              type="button"
              disabled={escrowPage <= 1 || refreshing}
              onClick={() => handleEscrowPageChange(escrowPage - 1)}
              className="cursor-pointer rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('seller.wallet.prevPage')}
            </button>
            <span className="text-xs text-gray-500">
              {t('seller.wallet.pageInfo', {
                page: escrowPagination.page,
                total: escrowPagination.totalPages,
              })}
            </span>
            <button
              type="button"
              disabled={
                escrowPage >= escrowPagination.totalPages || refreshing
              }
              onClick={() => handleEscrowPageChange(escrowPage + 1)}
              className="cursor-pointer rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('seller.wallet.nextPage')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default SellerWalletTab;
