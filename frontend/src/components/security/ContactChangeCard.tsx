import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useInputShake } from '../../hooks/useInputShake';
import { PasswordInput } from '../common/PasswordInput';
import type { User } from '../../types';

type ContactChangeType = 'EMAIL' | 'PHONE';

interface ContactChangeRequestResponse {
  requestId: string;
  type: ContactChangeType;
  expiresAt: string;
  devOldCode?: string;
  devNewCode?: string;
}

interface ContactChangeConfirmResponse {
  user: User;
  withdrawalLockedUntil: string;
}

interface ContactChangeCardProps {
  onUserUpdated?: (user: User) => void;
}

function formatDateTime(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function ContactChangeCard({ onUserUpdated }: ContactChangeCardProps) {
  const { t, i18n } = useTranslation();
  const { user, updateUser } = useAuth();
  const { shaking: shakingStep1, triggerShake: triggerStep1Shake } =
    useInputShake();
  const { shaking: shakingStep2, triggerShake: triggerStep2Shake } =
    useInputShake();

  const [changeType, setChangeType] = useState<ContactChangeType>('EMAIL');
  const [newValue, setNewValue] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');

  const [pendingRequest, setPendingRequest] =
    useState<ContactChangeRequestResponse | null>(null);
  const [oldCode, setOldCode] = useState('');
  const [newCode, setNewCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lockUntil = user?.withdrawalLockedUntil ?? null;
  const isWithdrawalLocked = Boolean(
    lockUntil && new Date(lockUntil).getTime() > nowMs
  );

  function extractError(err: unknown): string {
    if (axios.isAxiosError(err)) {
      const code = err.response?.data?.code as string | undefined;
      if (code) {
        return t(`profile.errors.${code}`, t('profile.errors.GENERIC'));
      }
      if (typeof err.response?.data?.message === 'string') {
        return err.response.data.message;
      }
    }
    return t('profile.errors.GENERIC');
  }

  function handleSwitchType(nextType: ContactChangeType) {
    if (pendingRequest) return;
    setChangeType(nextType);
    setNewValue('');
    setError(null);
    setNotice(null);
  }

  function handleCancelPending() {
    setPendingRequest(null);
    setOldCode('');
    setNewCode('');
    setError(null);
  }

  async function handleRequestChange(e: FormEvent) {
    e.preventDefault();
    const trimmed = newValue.trim();
    if (!trimmed || !currentPassword) {
      setError(t('profile.errors.VALIDATION_ERROR'));
      triggerStep1Shake();
      return;
    }

    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data } = await api.post<ContactChangeRequestResponse>(
        '/profile/security/contact-change/request',
        {
          type: changeType,
          newValue: trimmed,
          currentPassword,
        }
      );
      setPendingRequest(data);
      setCurrentPassword('');
      setOldCode('');
      setNewCode('');
    } catch (err) {
      setError(extractError(err));
      triggerStep1Shake();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmChange(e: FormEvent) {
    e.preventDefault();
    if (!pendingRequest || oldCode.length !== 6 || newCode.length !== 6) {
      setError(t('profile.errors.VALIDATION_ERROR'));
      triggerStep2Shake();
      return;
    }

    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data } = await api.post<ContactChangeConfirmResponse>(
        '/profile/security/contact-change/confirm',
        {
          requestId: pendingRequest.requestId,
          oldCode: oldCode.trim(),
          newCode: newCode.trim(),
        }
      );
      const changedType = pendingRequest.type;
      setNowMs(Date.now());
      updateUser(data.user);
      onUserUpdated?.(data.user);
      setPendingRequest(null);
      setNewValue('');
      setOldCode('');
      setNewCode('');
      setNotice(
        changedType === 'EMAIL'
          ? t('profile.security.contactChange.successEmail')
          : t('profile.security.contactChange.successPhone')
      );
    } catch (err) {
      setError(extractError(err));
      triggerStep2Shake();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Lock size={20} className="mt-0.5 shrink-0 text-brand-primary" />
          <div>
            <h2 className="text-lg font-bold text-gray-900">
              {t('profile.security.contactChange.title')}
            </h2>
            <p className="text-xs text-gray-500">
              {t('profile.security.contactChange.subtitle')}
            </p>
          </div>
        </div>

        <span className="rounded-md bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700">
          {t('profile.security.contactChange.stepProgress', {
            current: pendingRequest ? 2 : 1,
            total: 2,
          })}
        </span>
      </div>

      {/* Valores atuais visíveis na linha (regra da tela de configurações) */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-100 bg-gray-50 p-3.5 text-xs sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <Mail size={15} className="shrink-0 text-gray-500" />
          <div className="min-w-0">
            <p className="font-medium text-gray-500">
              {t('profile.security.contactChange.currentEmail')}
            </p>
            <p className="truncate font-semibold text-gray-900">
              {user?.email || t('profile.security.contactChange.notSet')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Phone size={15} className="shrink-0 text-gray-500" />
          <div className="min-w-0">
            <p className="font-medium text-gray-500">
              {t('profile.security.contactChange.currentPhone')}
            </p>
            <p className="truncate font-semibold text-gray-900">
              {user?.phone || t('profile.security.contactChange.notSet')}
            </p>
          </div>
        </div>
      </div>

      {/* Banner de trava de saque de 48h quando ativa */}
      {isWithdrawalLocked && lockUntil && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <Clock size={16} className="mt-0.5 shrink-0 text-amber-700" />
          <div>
            <p className="font-bold">
              {t('profile.security.contactChange.withdrawalLockTitle')}
            </p>
            <p className="mt-0.5">
              {t('profile.security.contactChange.withdrawalLockDesc', {
                date: formatDateTime(lockUntil, i18n.language),
              })}
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-xs font-semibold text-green-800">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">
          <ShieldAlert size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Seletor de canal (E-mail ou Telefone) */}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={Boolean(pendingRequest)}
          onClick={() => handleSwitchType('EMAIL')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-bold transition disabled:opacity-60 ${
            changeType === 'EMAIL'
              ? 'bg-brand-primary text-white'
              : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          <Mail size={14} />
          {t('profile.security.contactChange.tabEmail')}
        </button>

        <button
          type="button"
          disabled={Boolean(pendingRequest)}
          onClick={() => handleSwitchType('PHONE')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-bold transition disabled:opacity-60 ${
            changeType === 'PHONE'
              ? 'bg-brand-primary text-white'
              : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          <Phone size={14} />
          {t('profile.security.contactChange.tabPhone')}
        </button>
      </div>

      {!pendingRequest ? (
        <form onSubmit={handleRequestChange} className="space-y-4">
          {changeType === 'PHONE' && (
            <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
              {t('profile.security.contactChange.phoneProdNote')}
            </div>
          )}

          <div
            className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
              shakingStep1 ? 'animate-input-shake' : ''
            }`}
          >
            <div>
              <label
                htmlFor="contact-change-new-value"
                className="block text-sm font-medium text-gray-700"
              >
                {changeType === 'EMAIL'
                  ? t('profile.security.contactChange.newEmailLabel')
                  : t('profile.security.contactChange.newPhoneLabel')}
              </label>
              <input
                id="contact-change-new-value"
                type={changeType === 'EMAIL' ? 'email' : 'tel'}
                required
                value={newValue}
                onChange={(e) => {
                  setNewValue(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={
                  changeType === 'EMAIL'
                    ? t('profile.security.contactChange.newEmailPlaceholder')
                    : t('profile.security.contactChange.newPhonePlaceholder')
                }
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label
                htmlFor="contact-change-password"
                className="block text-sm font-medium text-gray-700"
              >
                {t('profile.security.contactChange.currentPasswordLabel')}
              </label>
              <div className="mt-1">
                <PasswordInput
                  id="contact-change-password"
                  required
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  className={error ? 'border-red-400' : ''}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:opacity-60"
            >
              {busy && <Loader2 size={15} className="animate-spin" />}
              {busy
                ? t('profile.security.contactChange.requesting')
                : t('profile.security.contactChange.requestButton')}
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handleConfirmChange}
          className="space-y-4 border-t border-gray-100 pt-4"
        >
          <p className="text-xs text-gray-600">
            {t('profile.security.contactChange.codesSentHint')}
          </p>

          {(pendingRequest.devOldCode || pendingRequest.devNewCode) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <p className="font-bold">
                {t('profile.security.contactChange.devCodesTitle')}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-4 font-mono">
                {pendingRequest.devOldCode && (
                  <span>
                    {t('profile.security.contactChange.devOldCode')}:{' '}
                    <strong>{pendingRequest.devOldCode}</strong>
                  </span>
                )}
                {pendingRequest.devNewCode && (
                  <span>
                    {t('profile.security.contactChange.devNewCode')}:{' '}
                    <strong>{pendingRequest.devNewCode}</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          <div
            className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
              shakingStep2 ? 'animate-input-shake' : ''
            }`}
          >
            <div>
              <label
                htmlFor="contact-change-old-code"
                className="block text-sm font-medium text-gray-700"
              >
                {t('profile.security.contactChange.oldCodeLabel')}
              </label>
              <input
                id="contact-change-old-code"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={oldCode}
                onChange={(e) => {
                  setOldCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (error) setError(null);
                }}
                placeholder="000000"
                className={`mt-1 w-full rounded-md border px-3 py-2 text-center font-mono text-base tracking-[0.3em] outline-none focus:border-brand-primary ${
                  error ? 'border-red-400' : 'border-gray-300'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="contact-change-new-code"
                className="block text-sm font-medium text-gray-700"
              >
                {pendingRequest.type === 'EMAIL'
                  ? t('profile.security.contactChange.newCodeEmailLabel')
                  : t('profile.security.contactChange.newCodePhoneLabel')}
              </label>
              <input
                id="contact-change-new-code"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={newCode}
                onChange={(e) => {
                  setNewCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (error) setError(null);
                }}
                placeholder="000000"
                className={`mt-1 w-full rounded-md border px-3 py-2 text-center font-mono text-base tracking-[0.3em] outline-none focus:border-brand-primary ${
                  error ? 'border-red-400' : 'border-gray-300'
                }`}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelPending}
              className="cursor-pointer rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98] disabled:opacity-60"
            >
              {t('profile.security.contactChange.cancelButton')}
            </button>
            <button
              type="submit"
              disabled={busy || oldCode.length !== 6 || newCode.length !== 6}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-primary px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:opacity-60"
            >
              {busy && <Loader2 size={15} className="animate-spin" />}
              {busy
                ? t('profile.security.contactChange.confirming')
                : t('profile.security.contactChange.confirmButton')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
