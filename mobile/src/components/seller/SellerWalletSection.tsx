import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { formatCurrency, formatPrice } from '../../lib/formatPrice';
import {
  extractApiErrorCode,
  resolveIdempotencyKey,
  shouldResetIdempotencyKeyOnError,
  type IdempotencySlot,
} from '../../lib/idempotency';
import { useCurrency } from '../../contexts/CurrencyContext';
import { colors } from '../../theme/colors';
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

function getWithdrawalBadgeStyle(status: WithdrawalStatus) {
  switch (status) {
    case 'COMPLETED':
      return { bg: '#dcfce7', fg: '#166534' };
    case 'PROCESSING':
      return { bg: '#dbeafe', fg: '#1d4ed8' };
    case 'REJECTED':
      return { bg: '#fee2e2', fg: '#b91c1c' };
    case 'PENDING':
      return { bg: '#fef3c7', fg: '#92400e' };
    default:
      return { bg: '#f3f4f6', fg: '#374151' };
  }
}

function getEscrowBadgeStyle(status: EscrowStatus) {
  switch (status) {
    case 'RELEASED':
      return { bg: '#dcfce7', fg: '#166534' };
    case 'DISPUTED':
      return { bg: '#fee2e2', fg: '#b91c1c' };
    case 'HELD':
      return { bg: '#fef3c7', fg: '#92400e' };
    default:
      return { bg: '#f3f4f6', fg: '#374151' };
  }
}

export function SellerWalletSection({
  refreshTrigger = 0,
}: {
  refreshTrigger?: number;
}) {
  const { t } = useTranslation();
  const { mode, htgRate } = useCurrency();

  const [summary, setSummary] = useState<SellerWalletSummary | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [escrowEntries, setEscrowEntries] = useState<EscrowEntry[]>([]);
  const [escrowPagination, setEscrowPagination] =
    useState<PaginationMeta | null>(null);
  const [escrowPage, setEscrowPage] = useState(1);
  const [escrowFilter, setEscrowFilter] = useState<EscrowStatus | 'ALL'>('ALL');
  const [withdrawalsPagination, setWithdrawalsPagination] =
    useState<PaginationMeta | null>(null);
  const [withdrawalsPage, setWithdrawalsPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Payout account creation form state (never persisted to AsyncStorage)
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

  // Withdrawal request form state
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [withdrawPassword, setWithdrawPassword] = useState('');
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);
  const withdrawalIdempotencyRef = useRef<IdempotencySlot | null>(null);

  const formatDual = useCallback(
    (cents: number) => {
      const htgCents = Math.round(cents * htgRate);
      if (mode === 'USD') return { primary: formatPrice(cents), secondary: null };
      if (mode === 'HTG')
        return { primary: formatCurrency(htgCents, 'HTG'), secondary: null };
      return {
        primary: formatPrice(cents),
        secondary: `≈ ${formatCurrency(htgCents, 'HTG')}`,
      };
    },
    [mode, htgRate]
  );

  const mapError = useCallback(
    (err: unknown) => {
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
      return hasResponse
        ? t('financialErrors.GENERIC')
        : t('financialErrors.NETWORK_ERROR');
    },
    [t]
  );

  const [accountFormError, setAccountFormError] = useState<string | null>(null);

  const loadAll = useCallback(
    async (
      wPage: number,
      ePage: number,
      eFilter: EscrowStatus | 'ALL'
    ) => {
      const escrowQuery = new URLSearchParams({
        page: String(ePage),
        limit: '20',
      });
      if (eFilter !== 'ALL') {
        escrowQuery.set('status', eFilter);
      }

      const [walletRes, withdrawalsRes, escrowRes] = await Promise.allSettled([
        api.get<SellerWalletSummary>('/seller/wallet'),
        api.get<{
          withdrawals: WithdrawalRequest[];
          pagination: PaginationMeta;
        }>(`/seller/withdrawals?page=${wPage}&limit=20`),
        api.get<{
          entries: EscrowEntry[];
          pagination: PaginationMeta;
        }>(`/seller/escrow?${escrowQuery.toString()}`),
      ]);

      if (walletRes.status === 'rejected') {
        throw walletRes.reason;
      }

      const walletData = walletRes.value.data;
      setSummary(walletData);
      if (withdrawalsRes.status === 'fulfilled') {
        setWithdrawals(withdrawalsRes.value.data.withdrawals);
        setWithdrawalsPagination(withdrawalsRes.value.data.pagination);
      }
      if (escrowRes.status === 'fulfilled') {
        setEscrowEntries(escrowRes.value.data.entries);
        setEscrowPagination(escrowRes.value.data.pagination);
      }

      setSelectedAccountId((prev) => {
        const accounts = walletData.payoutAccounts;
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
    loadAll(withdrawalsPage, escrowPage, escrowFilter)
      .catch((err) => {
        if (!cancelled) setError(mapError(err));
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadAll, refreshTrigger, withdrawalsPage, escrowPage, escrowFilter, mapError]);

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      await loadAll(withdrawalsPage, escrowPage, escrowFilter);
    } catch (err) {
      setError(mapError(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSavePayoutAccount() {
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
      Alert.alert('HTEasy', t('seller.wallet.accountSavedSuccess'));
      await loadAll(1, escrowPage, escrowFilter).catch(() => {});
    } catch (err) {
      const message = mapError(err);
      setAccountFormError(message);
      setError(message);
      Alert.alert('HTEasy', message);
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleRequestWithdrawal() {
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
    const slot = resolveIdempotencyKey(withdrawalIdempotencyRef.current, {
      payoutAccountId: selectedAccountId,
      amountCents,
    });
    withdrawalIdempotencyRef.current = slot;

    try {
      await api.post(
        '/seller/withdrawals',
        {
          payoutAccountId: selectedAccountId,
          amountCents,
          currentPassword: withdrawPassword,
        },
        { headers: { 'Idempotency-Key': slot.key } }
      );
      withdrawalIdempotencyRef.current = null;
      setAmountInput('');
      setWithdrawPassword('');
      setNotice(t('seller.wallet.withdrawalRequestedSuccess'));
      Alert.alert('HTEasy', t('seller.wallet.withdrawalRequestedSuccess'));
      setWithdrawalsPage(1);
      await loadAll(1, escrowPage, escrowFilter);
    } catch (err) {
      if (shouldResetIdempotencyKeyOnError(err)) {
        withdrawalIdempotencyRef.current = null;
      }
      const message = mapError(err);
      setError(message);
      Alert.alert('HTEasy', message);
    } finally {
      setSubmittingWithdrawal(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator color={colors.brandPrimary} />
        <Text style={styles.mutedText}>{t('seller.wallet.loading')}</Text>
      </View>
    );
  }

  if (!summary) {
    return (
      <View style={styles.errorBox}>
        <Text style={styles.errorText}>
          {error || t('financialErrors.GENERIC')}
        </Text>
      </View>
    );
  }

  const pendingWithdrawalsCents = withdrawals
    .filter((w) => w.status === 'PENDING' || w.status === 'PROCESSING')
    .reduce((acc, w) => acc + w.amountCents, 0);

  const pagePlatformFeesCents = escrowEntries.reduce(
    (acc, entry) => acc + entry.platformFeeCents,
    0
  );

  const held = formatDual(summary.wallet.heldCents);
  const avail = formatDual(summary.wallet.availableCents);
  const pending = formatDual(pendingWithdrawalsCents);
  const withdrawn = formatDual(summary.wallet.totalWithdrawnCents);
  const parsedAmountCents = parseUsdInputToCents(amountInput);
  const hasValidAmount = Number.isInteger(parsedAmountCents);

  const isWithdrawalBlocked =
    summary.security.isWithdrawalLocked ||
    !summary.security.kycApproved ||
    !summary.security.twoFactorEnabled ||
    summary.payoutAccounts.length === 0;

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <View style={styles.inlineRow}>
            <Wallet size={17} color={colors.brandPrimary} />
            <Text style={styles.sectionTitle}>{t('seller.wallet.title')}</Text>
          </View>
          <Text style={styles.mutedText}>{t('seller.wallet.subtitle')}</Text>
        </View>
        <Pressable
          disabled={refreshing}
          onPress={handleRefresh}
          style={[styles.refreshBtn, refreshing && { opacity: 0.6 }]}
        >
          <RefreshCw size={14} color={colors.textPrimary} />
          <Text style={styles.refreshBtnText}>
            {t('seller.wallet.refreshButton')}
          </Text>
        </Pressable>
      </View>

      {notice ? (
        <View style={styles.noticeBox}>
          <CheckCircle2 size={16} color={colors.success} />
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBox}>
          <AlertTriangle size={16} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {summary.security.isWithdrawalLocked ? (
        <View style={styles.lockBanner}>
          <Lock size={18} color="#92400e" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.lockTitle}>
              {t('seller.wallet.lockBannerTitle')}
            </Text>
            <Text style={styles.lockBody}>
              {t('seller.wallet.lockBannerBody', {
                date: summary.security.withdrawalLockedUntil
                  ? new Date(
                      summary.security.withdrawalLockedUntil
                    ).toLocaleString()
                  : '',
              })}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Summary Grid */}
      <View style={styles.grid}>
        <View style={[styles.statCard, { borderColor: '#fde68a' }]}>
          <View style={styles.inlineBetween}>
            <Text style={styles.statLabel}>
              {t('seller.wallet.heldBalance')}
            </Text>
            <Clock size={14} color="#b45309" />
          </View>
          <Text style={styles.statValue}>{held.primary}</Text>
          {held.secondary ? (
            <Text style={styles.statSecondary}>{held.secondary}</Text>
          ) : null}
          <Text style={styles.statHint}>{t('seller.wallet.heldHint')}</Text>
        </View>

        <View style={[styles.statCard, { borderColor: '#bbf7d0' }]}>
          <View style={styles.inlineBetween}>
            <Text style={styles.statLabel}>
              {t('seller.wallet.availableBalance')}
            </Text>
            <CheckCircle2 size={14} color="#15803d" />
          </View>
          <Text style={[styles.statValue, { color: '#15803d' }]}>
            {avail.primary}
          </Text>
          {avail.secondary ? (
            <Text style={styles.statSecondary}>{avail.secondary}</Text>
          ) : null}
          <Text style={styles.statHint}>
            {t('seller.wallet.availableHint')}
          </Text>
        </View>

        <View style={[styles.statCard, { borderColor: '#bfdbfe' }]}>
          <View style={styles.inlineBetween}>
            <Text style={styles.statLabel}>
              {t('seller.wallet.pendingWithdrawals')}
            </Text>
            <ArrowDownLeft size={14} color="#1d4ed8" />
          </View>
          <Text style={styles.statValue}>{pending.primary}</Text>
          {pending.secondary ? (
            <Text style={styles.statSecondary}>{pending.secondary}</Text>
          ) : null}
          <Text style={styles.statHint}>{t('seller.wallet.pendingHint')}</Text>
        </View>

        <View style={styles.statCard}>
          <View style={styles.inlineBetween}>
            <Text style={styles.statLabel}>
              {t('seller.wallet.totalWithdrawn')}
            </Text>
            <Wallet size={14} color={colors.textSecondary} />
          </View>
          <Text style={styles.statValue}>{withdrawn.primary}</Text>
          {withdrawn.secondary ? (
            <Text style={styles.statSecondary}>{withdrawn.secondary}</Text>
          ) : null}
          <Text style={styles.statHint}>
            {t('seller.wallet.totalWithdrawnHint')}
          </Text>
        </View>
      </View>

      {/* KYC & Limits */}
      <View style={styles.card}>
        <View style={styles.inlineRow}>
          <ShieldCheck size={16} color={colors.brandPrimary} />
          <Text style={styles.cardTitle}>{t('seller.wallet.kycTitle')}</Text>
        </View>

        <View style={styles.badgesRow}>
          <View
            style={[
              styles.badge,
              {
                backgroundColor: summary.security.kycApproved
                  ? '#dcfce7'
                  : '#fef3c7',
              },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                {
                  color: summary.security.kycApproved ? '#166534' : '#92400e',
                },
              ]}
            >
              {summary.security.kycApproved
                ? t('seller.wallet.kycLevelVerified')
                : t('seller.wallet.kycLevelPending')}
            </Text>
          </View>
          <View
            style={[
              styles.badge,
              {
                backgroundColor: summary.security.twoFactorEnabled
                  ? '#dcfce7'
                  : '#fee2e2',
              },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                {
                  color: summary.security.twoFactorEnabled
                    ? '#166534'
                    : '#b91c1c',
                },
              ]}
            >
              {summary.security.twoFactorEnabled
                ? t('seller.wallet.twoFactorActive')
                : t('seller.wallet.twoFactorMissing')}
            </Text>
          </View>
        </View>

        <View style={styles.limitGrid}>
          <View style={styles.limitCell}>
            <Text style={styles.limitLabel}>
              {t('seller.wallet.minPerWithdrawal')}
            </Text>
            <Text style={styles.limitValue}>
              {formatPrice(summary.limits.minWithdrawalCents)}
            </Text>
          </View>
          <View style={styles.limitCell}>
            <Text style={styles.limitLabel}>
              {t('seller.wallet.dailyLimit')}
            </Text>
            <Text style={styles.limitValue}>
              {formatPrice(summary.limits.maxDailyWithdrawalCents)}
            </Text>
          </View>
          <View style={styles.limitCell}>
            <Text style={styles.limitLabel}>
              {t('seller.wallet.dailyUsed')}
            </Text>
            <Text style={styles.limitValue}>
              {formatPrice(summary.limits.dailyUsedCents)}
            </Text>
          </View>
          <View style={styles.limitCell}>
            <Text style={styles.limitLabel}>
              {t('seller.wallet.dailyRemaining')}
            </Text>
            <Text style={[styles.limitValue, { color: '#15803d' }]}>
              {formatPrice(summary.limits.dailyRemainingCents)}
            </Text>
          </View>
        </View>
      </View>

      {/* Payout Accounts */}
      <View style={styles.card}>
        <View style={styles.inlineBetween}>
          <View style={{ flex: 1 }}>
            <View style={styles.inlineRow}>
              <CreditCard size={16} color={colors.brandPrimary} />
              <Text style={styles.cardTitle}>
                {t('seller.wallet.accountsTitle')}
              </Text>
            </View>
            <Text style={styles.mutedText}>
              {t('seller.wallet.accountsSubtitle')}
            </Text>
          </View>
          <Pressable
            onPress={() => setShowAccountForm((prev) => !prev)}
            style={styles.outlineBtn}
          >
            {showAccountForm ? (
              <X size={14} color={colors.brandPrimary} />
            ) : (
              <Plus size={14} color={colors.brandPrimary} />
            )}
            <Text style={styles.outlineBtnText}>
              {showAccountForm
                ? t('seller.wallet.cancelAddAccount')
                : t('seller.wallet.addAccountButton')}
            </Text>
          </Pressable>
        </View>

        {showAccountForm ? (
          <View style={styles.formBox}>
            <View style={styles.warnBox}>
              <AlertTriangle size={14} color="#92400e" />
              <Text style={styles.warnText}>
                {t('seller.wallet.lockWarning48h')}
              </Text>
            </View>

            <Text style={styles.label}>{t('seller.wallet.channelLabel')}</Text>
            <View style={styles.chipsRow}>
              {CHANNELS.map((ch) => {
                const active = channel === ch;
                return (
                  <Pressable
                    key={ch}
                    onPress={() => setChannel(ch)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {t(`seller.wallet.channels.${ch}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>
              {t('seller.wallet.holderNameLabel')}
            </Text>
            <TextInput
              value={accountHolderName}
              onChangeText={setAccountHolderName}
              placeholder={t('seller.wallet.holderNamePlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />

            <Text style={styles.label}>
              {t('seller.wallet.accountLabelField')}
            </Text>
            <TextInput
              value={accountLabel}
              onChangeText={setAccountLabel}
              placeholder={t('seller.wallet.accountLabelPlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />

            {channel === 'BANK_ACCOUNT' ? (
              <>
                <Text style={styles.label}>
                  {t('seller.wallet.bankNameLabel')}
                </Text>
                <TextInput
                  value={bankName}
                  onChangeText={setBankName}
                  placeholder={t('seller.wallet.bankNamePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />

                <Text style={styles.label}>
                  {t('seller.wallet.accountNumberLabel')}
                </Text>
                <TextInput
                  value={accountNumber}
                  onChangeText={setAccountNumber}
                  autoCapitalize="none"
                  placeholder={t('seller.wallet.accountNumberPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />

                <Text style={styles.label}>
                  {t('seller.wallet.routingNumberLabel')}
                </Text>
                <TextInput
                  value={routingNumber}
                  onChangeText={setRoutingNumber}
                  autoCapitalize="none"
                  placeholder={t('seller.wallet.routingNumberPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </>
            ) : (
              <>
                <Text style={styles.label}>
                  {t('seller.wallet.walletPhoneLabel')}
                </Text>
                <TextInput
                  value={walletPhone}
                  onChangeText={setWalletPhone}
                  keyboardType="phone-pad"
                  placeholder={t('seller.wallet.walletPhonePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </>
            )}

            <Pressable
              onPress={() => setIsDefault((prev) => !prev)}
              style={styles.checkboxRow}
            >
              <View
                style={[styles.checkbox, isDefault && styles.checkboxChecked]}
              />
              <Text style={styles.checkboxText}>
                {t('seller.wallet.setAsDefaultLabel')}
              </Text>
            </Pressable>

            <Text style={styles.label}>
              {t('seller.wallet.currentPasswordLabel')}
            </Text>
            <TextInput
              value={accountPassword}
              onChangeText={(v) => {
                setAccountPassword(v);
                if (accountFormError) setAccountFormError(null);
              }}
              secureTextEntry
              placeholder={t('seller.wallet.currentPasswordPlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />

            {accountFormError ? (
              <View style={styles.errorBox}>
                <AlertTriangle size={14} color={colors.danger} />
                <Text style={styles.errorText}>{accountFormError}</Text>
              </View>
            ) : null}

            <Pressable
              disabled={savingAccount}
              onPress={handleSavePayoutAccount}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed &&
                  !savingAccount && {
                    opacity: 0.88,
                    transform: [{ scale: 0.98 }],
                  },
                savingAccount && { opacity: 0.6 },
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {savingAccount
                  ? t('seller.wallet.savingAccount')
                  : t('seller.wallet.saveAccountButton')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {summary.payoutAccounts.length === 0 ? (
          <Text style={styles.emptyText}>{t('seller.wallet.noAccounts')}</Text>
        ) : (
          summary.payoutAccounts.map((acc) => (
            <View key={acc.id} style={styles.accountRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.accountTitle}>{acc.accountLabel}</Text>
                <Text style={styles.mutedText}>
                  {acc.accountHolderName} ·{' '}
                  {t('seller.wallet.maskedEnding', { last4: acc.accountLast4 })}
                </Text>
              </View>
              <View style={styles.badgesRow}>
                <View style={[styles.badge, { backgroundColor: '#f3f4f6' }]}>
                  <Text style={[styles.badgeText, { color: '#374151' }]}>
                    {t(`seller.wallet.channels.${acc.channel}`)}
                  </Text>
                </View>
                {acc.isDefault ? (
                  <View style={[styles.badge, { backgroundColor: '#dbeafe' }]}>
                    <Text
                      style={[
                        styles.badgeText,
                        { color: colors.brandPrimary },
                      ]}
                    >
                      {t('seller.wallet.defaultBadge')}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          ))
        )}
      </View>

      {/* Request Withdrawal */}
      <View style={styles.card}>
        <View style={styles.inlineRow}>
          <ArrowDownLeft size={16} color={colors.brandPrimary} />
          <Text style={styles.cardTitle}>
            {t('seller.wallet.requestTitle')}
          </Text>
        </View>

        {!summary.security.kycApproved ||
        !summary.security.twoFactorEnabled ||
        summary.payoutAccounts.length === 0 ? (
          <View style={styles.warnBox}>
            <AlertTriangle size={14} color="#92400e" />
            <Text style={styles.warnText}>
              {t('seller.wallet.requiresKycAnd2faHint')}
            </Text>
          </View>
        ) : null}

        <Text style={styles.label}>
          {t('seller.wallet.selectAccountLabel')}
        </Text>
        <View style={styles.chipsRow}>
          {summary.payoutAccounts.map((acc) => {
            const active = selectedAccountId === acc.id;
            return (
              <Pressable
                key={acc.id}
                onPress={() => setSelectedAccountId(acc.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {acc.accountLabel} (****{acc.accountLast4})
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>{t('seller.wallet.amountUsdLabel')}</Text>
        <TextInput
          value={amountInput}
          onChangeText={setAmountInput}
          keyboardType="decimal-pad"
          placeholder={t('seller.wallet.amountPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, styles.numberInput]}
        />

        {hasValidAmount && parsedAmountCents > summary.wallet.availableCents ? (
          <Text style={styles.inlineError}>
            {t('seller.wallet.insufficientAvailableHint', {
              available: formatPrice(summary.wallet.availableCents),
            })}
          </Text>
        ) : null}

        {hasValidAmount &&
        parsedAmountCents > summary.limits.dailyRemainingCents ? (
          <Text style={styles.inlineWarn}>
            {t('seller.wallet.exceedsDailyRemainingHint', {
              remaining: formatPrice(summary.limits.dailyRemainingCents),
            })}
          </Text>
        ) : null}

        <Text style={styles.label}>
          {t('seller.wallet.currentPasswordLabel')}
        </Text>
        <TextInput
          value={withdrawPassword}
          onChangeText={setWithdrawPassword}
          secureTextEntry
          placeholder={t('seller.wallet.currentPasswordPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />

        <Pressable
          disabled={submittingWithdrawal || isWithdrawalBlocked}
          onPress={handleRequestWithdrawal}
          style={[
            styles.primaryBtn,
            (submittingWithdrawal || isWithdrawalBlocked) && { opacity: 0.5 },
          ]}
        >
          <Text style={styles.primaryBtnText}>
            {submittingWithdrawal
              ? t('seller.wallet.requestingWithdrawal')
              : summary.security.isWithdrawalLocked
                ? t('seller.wallet.lockedButtonLabel')
                : hasValidAmount
                  ? t('seller.wallet.requestButton', {
                      amount: formatPrice(parsedAmountCents),
                    })
                  : t('seller.wallet.requestButtonIdle')}
          </Text>
        </Pressable>
      </View>

      {/* Withdrawal History */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('seller.wallet.historyTitle')}</Text>
        {withdrawals.length === 0 ? (
          <Text style={styles.emptyText}>
            {t('seller.wallet.noWithdrawals')}
          </Text>
        ) : (
          withdrawals.map((w) => {
            const badge = getWithdrawalBadgeStyle(w.status);
            return (
              <View key={w.id} style={styles.listItem}>
                <View style={styles.inlineBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountTitle}>
                      {w.payoutAccount.accountLabel} (****
                      {w.payoutAccount.accountLast4})
                    </Text>
                    <Text style={styles.mutedText}>
                      {t(`seller.wallet.channels.${w.channel}`)} ·{' '}
                      {new Date(w.createdAt).toLocaleString()}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={styles.moneyRight}>
                      {formatPrice(w.amountCents)}
                    </Text>
                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.badgeText, { color: badge.fg }]}>
                        {t(`seller.wallet.statuses.${w.status}`)}
                      </Text>
                    </View>
                  </View>
                </View>

                {w.status === 'REJECTED' && w.rejectionReason ? (
                  <View style={styles.rejectionBox}>
                    <Text style={styles.rejectionText}>
                      {t('seller.wallet.rejectionReasonLabel')}:{' '}
                      {w.rejectionReason}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        {withdrawalsPagination && withdrawalsPagination.totalPages > 1 ? (
          <View style={styles.paginationRow}>
            <Pressable
              disabled={withdrawalsPage <= 1}
              onPress={() => setWithdrawalsPage((p) => Math.max(1, p - 1))}
              style={[
                styles.pageBtn,
                withdrawalsPage <= 1 && { opacity: 0.4 },
              ]}
            >
              <Text style={styles.pageBtnText}>
                {t('seller.wallet.prevPage')}
              </Text>
            </Pressable>
            <Text style={styles.mutedText}>
              {t('seller.wallet.pageInfo', {
                page: withdrawalsPagination.page,
                total: withdrawalsPagination.totalPages,
              })}
            </Text>
            <Pressable
              disabled={withdrawalsPage >= withdrawalsPagination.totalPages}
              onPress={() => setWithdrawalsPage((p) => p + 1)}
              style={[
                styles.pageBtn,
                withdrawalsPage >= withdrawalsPagination.totalPages && {
                  opacity: 0.4,
                },
              ]}
            >
              <Text style={styles.pageBtnText}>
                {t('seller.wallet.nextPage')}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Escrow Ledger */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('seller.wallet.ledgerTitle')}</Text>
        <Text style={styles.mutedText}>
          {t('seller.wallet.ledgerSubtitle')}
        </Text>
        <Text style={styles.feesSummary}>
          {t('seller.wallet.platformFees')}:{' '}
          {formatPrice(pagePlatformFeesCents)}
        </Text>

        <View style={styles.chipsRow}>
          {ESCROW_FILTER_OPTIONS.map((opt) => {
            const active = escrowFilter === opt;
            return (
              <Pressable
                key={opt}
                onPress={() => {
                  setEscrowFilter(opt);
                  setEscrowPage(1);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {opt === 'ALL'
                    ? t('seller.wallet.filterAll')
                    : t(`seller.wallet.escrowStatuses.${opt}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {escrowEntries.length === 0 ? (
          <Text style={styles.emptyText}>
            {t('seller.wallet.noEscrowEntries')}
          </Text>
        ) : (
          escrowEntries.map((entry) => {
            const badge = getEscrowBadgeStyle(entry.status);
            return (
              <View key={entry.id} style={styles.listItem}>
                <View style={styles.inlineBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountTitle}>
                      {t('seller.wallet.orderLabel', {
                        id: entry.orderId.slice(0, 8).toUpperCase(),
                      })}
                    </Text>
                    <Text style={styles.mutedText}>
                      {new Date(entry.createdAt).toLocaleString()}
                      {entry.releaseReason
                        ? ` · ${t(`seller.wallet.releaseReasons.${entry.releaseReason}`)}`
                        : ''}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.badgeText, { color: badge.fg }]}>
                      {t(`seller.wallet.escrowStatuses.${entry.status}`)}
                    </Text>
                  </View>
                </View>

                <View style={styles.ledgerNumbers}>
                  <View style={styles.ledgerCol}>
                    <Text style={styles.limitLabel}>
                      {t('seller.wallet.grossAmount')}
                    </Text>
                    <Text style={styles.moneyRightSm}>
                      {formatPrice(entry.grossCents)}
                    </Text>
                  </View>
                  <View style={styles.ledgerCol}>
                    <Text style={styles.limitLabel}>
                      {t('seller.wallet.platformFee')}
                    </Text>
                    <Text style={styles.moneyRightSm}>
                      -{formatPrice(entry.platformFeeCents)}
                    </Text>
                  </View>
                  <View style={styles.ledgerCol}>
                    <Text style={styles.limitLabel}>
                      {t('seller.wallet.netAmount')}
                    </Text>
                    <Text style={styles.moneyRight}>
                      {formatPrice(entry.netCents)}
                    </Text>
                  </View>
                </View>

                {entry.status === 'HELD' && entry.releaseAt ? (
                  <Text style={styles.inlineWarn}>
                    {t('seller.wallet.releaseScheduledFor', {
                      date: new Date(entry.releaseAt).toLocaleString(),
                    })}
                  </Text>
                ) : null}
                {entry.status === 'RELEASED' && entry.releasedAt ? (
                  <Text style={styles.releasedText}>
                    {t('seller.wallet.releasedOn', {
                      date: new Date(entry.releasedAt).toLocaleString(),
                    })}
                  </Text>
                ) : null}
              </View>
            );
          })
        )}

        {escrowPagination && escrowPagination.totalPages > 1 ? (
          <View style={styles.paginationRow}>
            <Pressable
              disabled={escrowPage <= 1}
              onPress={() => setEscrowPage((p) => Math.max(1, p - 1))}
              style={[styles.pageBtn, escrowPage <= 1 && { opacity: 0.4 }]}
            >
              <Text style={styles.pageBtnText}>
                {t('seller.wallet.prevPage')}
              </Text>
            </Pressable>
            <Text style={styles.mutedText}>
              {t('seller.wallet.pageInfo', {
                page: escrowPagination.page,
                total: escrowPagination.totalPages,
              })}
            </Text>
            <Pressable
              disabled={escrowPage >= escrowPagination.totalPages}
              onPress={() => setEscrowPage((p) => p + 1)}
              style={[
                styles.pageBtn,
                escrowPage >= escrowPagination.totalPages && { opacity: 0.4 },
              ]}
            >
              <Text style={styles.pageBtnText}>
                {t('seller.wallet.nextPage')}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 12 },
  centerBox: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inlineBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  cardTitle: { fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  mutedText: { fontSize: 12, color: colors.textMuted, lineHeight: 16 },
  emptyText: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 14,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  refreshBtnText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 8,
    padding: 12,
  },
  noticeText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#166534' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 8,
    padding: 12,
  },
  errorText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.danger },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fcd34d',
    borderRadius: 8,
    padding: 12,
  },
  lockTitle: { fontSize: 13, fontWeight: '800', color: '#92400e' },
  lockBody: { fontSize: 12, color: '#92400e', lineHeight: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    flex: 1,
    minWidth: '47%',
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 4,
  },
  statLabel: { fontSize: 11, fontWeight: '700', color: colors.textSecondary, flex: 1 },
  statValue: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  statSecondary: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.brandPrimary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  statHint: { fontSize: 10, color: colors.textMuted, lineHeight: 14 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  limitGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  limitCell: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: '#f9fafb',
    borderRadius: 6,
    padding: 9,
  },
  limitLabel: { fontSize: 10, color: colors.textMuted, fontWeight: '600' },
  limitValue: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'right',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  outlineBtnText: { fontSize: 11, fontWeight: '700', color: colors.brandPrimary },
  formBox: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 8,
    padding: 12,
    gap: 8,
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fcd34d',
    borderRadius: 6,
    padding: 9,
  },
  warnText: { flex: 1, fontSize: 11, color: '#92400e', lineHeight: 15 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary, marginTop: 2 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.textPrimary,
  },
  numberInput: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  chipText: { fontSize: 11, fontWeight: '700', color: colors.textPrimary },
  chipTextActive: { color: '#ffffff' },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  checkboxChecked: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  checkboxText: { fontSize: 12, color: colors.textPrimary, fontWeight: '600' },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: colors.brandPrimary,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: '#f9fafb',
    padding: 10,
  },
  accountTitle: { fontSize: 13, fontWeight: '800', color: colors.textPrimary },
  listItem: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    gap: 6,
  },
  moneyRight: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  moneyRightSm: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  rejectionBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: 6,
    padding: 8,
  },
  rejectionText: { fontSize: 11, color: colors.danger, fontWeight: '600' },
  ledgerNumbers: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
    paddingTop: 8,
    gap: 8,
  },
  ledgerCol: { flex: 1 },
  feesSummary: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  inlineError: { fontSize: 11, fontWeight: '600', color: colors.danger },
  inlineWarn: { fontSize: 11, fontWeight: '600', color: '#92400e' },
  releasedText: { fontSize: 11, fontWeight: '600', color: '#166534' },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  pageBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pageBtnText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
});
