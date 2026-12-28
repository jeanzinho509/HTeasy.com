import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertTriangle,
  CheckCircle2,
  Home,
  Loader2,
  MailX,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { api } from '../lib/api';
import type { UnsubscribeVerifyResponse } from '../types';

type PageState =
  | 'missing_token'
  | 'loading'
  | 'ready'
  | 'already_unsubscribed'
  | 'success'
  | 'invalid_token'
  | 'network_error';

export function UnsubscribePage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [state, setState] = useState<PageState>(
    token ? 'loading' : 'missing_token'
  );
  const [maskedEmail, setMaskedEmail] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const verifyToken = useCallback(async () => {
    if (!token) {
      setState('missing_token');
      return;
    }

    setState('loading');
    setSubmitError(null);

    try {
      const { data } = await api.get<UnsubscribeVerifyResponse>(
        '/notifications/unsubscribe/verify',
        { params: { token } }
      );

      setMaskedEmail(data.maskedEmail);
      if (data.marketingEmailsEnabled) {
        setState('ready');
      } else {
        setState('already_unsubscribed');
      }
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        if (code === 'INVALID_UNSUBSCRIBE_TOKEN' || err.response?.status === 400) {
          setState('invalid_token');
          return;
        }
        if (code === 'RATE_LIMITED') {
          setSubmitError(t('auth.errors.RATE_LIMITED'));
          setState('network_error');
          return;
        }
      }
      setState('network_error');
    }
  }, [token, t]);

  useEffect(() => {
    verifyToken();
  }, [verifyToken]);

  async function handleConfirmUnsubscribe() {
    if (!token || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      await api.post<{ unsubscribed: boolean }>('/notifications/unsubscribe', {
        token,
      });
      setState('success');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        if (code === 'INVALID_UNSUBSCRIBE_TOKEN') {
          setState('invalid_token');
          return;
        }
        if (code === 'RATE_LIMITED') {
          setSubmitError(t('auth.errors.RATE_LIMITED'));
          return;
        }
      }
      setSubmitError(t('unsubscribe.networkError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:py-16">
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-light text-brand-primary">
            <MailX size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              {t('unsubscribe.title')}
            </h1>
            <p className="text-xs text-gray-500 sm:text-sm">
              {t('unsubscribe.subtitle')}
            </p>
          </div>
        </div>

        {/* Estado 1: Skeleton loading enquanto verifica o token */}
        {state === 'loading' && (
          <div
            className="mt-6 space-y-4"
            role="status"
            aria-label={t('unsubscribe.loadingLabel')}
            data-testid="unsubscribe-skeleton"
          >
            <div className="h-14 w-full animate-pulse rounded-lg bg-gray-100" />
            <div className="h-16 w-full animate-pulse rounded-lg bg-gray-100" />
            <div className="h-10 w-full animate-pulse rounded-lg bg-gray-200" />
          </div>
        )}

        {/* Estado 2: Token ausente na URL */}
        {state === 'missing_token' && (
          <div className="mt-6 space-y-5">
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-700" />
              <div>
                <p className="font-bold">{t('unsubscribe.missingTokenTitle')}</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800 sm:text-sm">
                  {t('unsubscribe.missingTokenDesc')}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link
                to="/catalog"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98]"
              >
                <ShoppingBag size={16} />
                {t('unsubscribe.backCatalogButton')}
              </Link>
              <Link
                to="/"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
              >
                <Home size={16} />
                {t('unsubscribe.backHomeButton')}
              </Link>
            </div>
          </div>
        )}

        {/* Estado 3: Pronto para confirmar descadastro */}
        {state === 'ready' && (
          <div className="mt-6 space-y-5">
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <p className="text-xs font-medium text-gray-500">
                {t('unsubscribe.emailLabel')}
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-gray-900">
                {maskedEmail}
              </p>
            </div>

            <div className="flex items-start gap-2.5 rounded-lg border border-blue-100 bg-blue-50/70 p-3.5 text-xs leading-relaxed text-gray-700 sm:text-sm">
              <ShieldCheck
                size={18}
                className="mt-0.5 shrink-0 text-brand-primary"
              />
              <p>{t('unsubscribe.criticalNotice')}</p>
            </div>

            {submitError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {submitError}
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmUnsubscribe}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && <Loader2 size={16} className="animate-spin" />}
                {submitting
                  ? t('unsubscribe.confirming')
                  : t('unsubscribe.confirmButton')}
              </button>

              <Link
                to="/"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
              >
                <Home size={16} />
                {t('unsubscribe.backHomeButton')}
              </Link>
            </div>
          </div>
        )}

        {/* Estado 4: Já descadastrado ou descadastro confirmado */}
        {(state === 'already_unsubscribed' || state === 'success') && (
          <div className="mt-6 space-y-5">
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 size={18} className="shrink-0 text-green-600" />
                <span>
                  {state === 'success'
                    ? t('unsubscribe.successTitle')
                    : t('unsubscribe.alreadyUnsubscribedTitle')}
                </span>
              </div>
              {maskedEmail && (
                <p className="mt-1.5 font-mono text-xs font-semibold text-green-800">
                  {maskedEmail}
                </p>
              )}
              <p className="mt-1.5 text-xs leading-relaxed text-green-800 sm:text-sm">
                {state === 'success'
                  ? t('unsubscribe.successDesc')
                  : t('unsubscribe.alreadyUnsubscribedDesc')}
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link
                to="/"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98]"
              >
                <Home size={16} />
                {t('unsubscribe.backHomeButton')}
              </Link>
              <Link
                to="/profile?tab=privacy"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
              >
                <Settings size={16} />
                {t('unsubscribe.managePreferencesButton')}
              </Link>
            </div>
          </div>
        )}

        {/* Estado 5: Token inválido ou erro de rede */}
        {(state === 'invalid_token' || state === 'network_error') && (
          <div className="mt-6 space-y-5">
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
              <div>
                <p className="font-bold">
                  {state === 'invalid_token'
                    ? t('unsubscribe.invalidTokenTitle')
                    : t('unsubscribe.title')}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-red-800 sm:text-sm">
                  {submitError ||
                    (state === 'invalid_token'
                      ? t('unsubscribe.invalidTokenDesc')
                      : t('unsubscribe.networkError'))}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => verifyToken()}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98]"
              >
                <RefreshCw size={16} />
                {t('unsubscribe.retryButton')}
              </button>
              <Link
                to="/"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
              >
                <Home size={16} />
                {t('unsubscribe.backHomeButton')}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default UnsubscribePage;
