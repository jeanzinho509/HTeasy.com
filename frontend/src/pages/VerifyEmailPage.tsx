import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useInputShake } from '../hooks/useInputShake';
import {
  getConfiguredTurnstileSiteKey,
  TurnstileWidget,
} from '../components/security/TurnstileWidget';
import type { User } from '../types';

interface VerifyLocationState {
  email?: string;
  devVerificationCode?: string;
  autoSend?: boolean;
  sellerOnboardingRequired?: boolean;
}

interface VerifyEmailPageProps {
  turnstileSiteKey?: string;
}

function resolvePostVerifyPath(
  targetUser: User,
  sellerOnboardingRequired?: boolean
): string {
  if (
    targetUser.role === 'BUYER' &&
    (targetUser.wantsToSell || sellerOnboardingRequired)
  ) {
    return '/become-seller';
  }
  if (targetUser.role === 'ADMIN') {
    return '/admin';
  }
  if (targetUser.role === 'SELLER') {
    return '/seller';
  }
  return '/';
}

export function VerifyEmailPage({ turnstileSiteKey }: VerifyEmailPageProps = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, setAuthSession } = useAuth();
  const { shaking, triggerShake } = useInputShake();

  const effectiveSiteKey = getConfiguredTurnstileSiteKey(turnstileSiteKey);
  const turnstileActive = effectiveSiteKey.length > 0;

  const state = (location.state as VerifyLocationState | null) || null;
  const email = state?.email || searchParams.get('email') || user?.email || '';

  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | undefined>(
    state?.devVerificationCode
  );
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(state?.devVerificationCode ? 60 : 0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);

  const autoSentRef = useRef(false);

  useEffect(() => {
    if (user?.emailVerified) {
      navigate(
        resolvePostVerifyPath(user, state?.sellerOnboardingRequired),
        { replace: true }
      );
    }
  }, [user, navigate, state?.sellerOnboardingRequired]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!state?.autoSend || !email || autoSentRef.current || turnstileActive) {
      return;
    }
    autoSentRef.current = true;

    api
      .post<{ sent: boolean; devVerificationCode?: string }>(
        '/auth/resend-verification',
        { email }
      )
      .then(({ data }) => {
        if (data.devVerificationCode) {
          setDevCode(data.devVerificationCode);
        }
        setCooldown(60);
      })
      .catch(() => {
        // Ignora caso ja exista envio recente dentro da janela de 1 minuto
      });
  }, [state?.autoSend, email, turnstileActive]);

  const extractApiError = (err: unknown): string => {
    if (axios.isAxiosError(err)) {
      const apiCode = err.response?.data?.code as string | undefined;
      if (apiCode) {
        const translated = t(`auth.errors.${apiCode}`, { defaultValue: '' });
        if (translated) return translated;
      }
      if (typeof err.response?.data?.message === 'string') {
        return err.response.data.message;
      }
    }
    return t('auth.errors.GENERIC');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email || code.length !== 6 || submitting) return;

    setSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const { data } = await api.post<{
        verified: boolean;
        user: User;
        token?: string;
      }>('/auth/verify-email', {
        email,
        code,
      });

      setAuthSession(data.user, data.token);
      setVerifiedSuccess(true);

      const nextPath = resolvePostVerifyPath(
        data.user,
        state?.sellerOnboardingRequired
      );

      window.setTimeout(() => {
        navigate(nextPath, {
          replace: true,
        });
      }, 1200);
    } catch (err) {
      setErrorMessage(extractApiError(err));
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!email || cooldown > 0 || resending) return;

    if (turnstileActive && !captchaToken) {
      setErrorMessage(t('auth.captchaRequiredHint'));
      return;
    }

    setResending(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const { data } = await api.post<{
        sent: boolean;
        devVerificationCode?: string;
      }>('/auth/resend-verification', {
        email,
        ...(captchaToken ? { captchaToken } : {}),
      });

      if (data.devVerificationCode) {
        setDevCode(data.devVerificationCode);
      }
      setCooldown(60);
      setInfoMessage(t('auth.resendCodeSuccess'));
      if (turnstileActive) {
        setCaptchaResetSignal((prev) => prev + 1);
      }
    } catch (err) {
      setErrorMessage(extractApiError(err));
      if (turnstileActive) {
        setCaptchaResetSignal((prev) => prev + 1);
      }
    } finally {
      setResending(false);
    }
  };

  if (!email) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <AlertCircle size={36} className="mx-auto text-amber-500" />
          <h1 className="mt-3 text-xl font-bold text-gray-900">
            {t('auth.verifyTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            {t('auth.errors.GENERIC')}
          </p>
          <Link
            to="/login"
            className="mt-6 inline-block rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98]"
          >
            {t('auth.backToLogin')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-brand-light text-brand-primary">
          <MailCheck size={24} />
        </div>

        <h1 className="mt-4 text-center text-2xl font-bold text-gray-900">
          {t('auth.verifyTitle')}
        </h1>
        <p className="mt-2 text-center text-sm text-gray-600">
          {t('auth.verifySubtitle', { email })}
        </p>

        {devCode && (
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-center text-xs font-medium text-brand-secondary">
            {t('auth.devVerificationCodeLabel', { code: devCode })}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {infoMessage && (
          <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm text-green-700">
            {infoMessage}
          </div>
        )}

        {verifiedSuccess ? (
          <div className="mt-6 rounded-lg border border-green-200 bg-green-50 p-5 text-center">
            <CheckCircle2 size={34} className="mx-auto text-green-600" />
            <h2 className="mt-2 text-base font-bold text-green-900">
              {t('auth.verifySuccessTitle')}
            </h2>
            <p className="mt-1 text-xs text-green-700">
              {t('auth.verifySuccessDesc')}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className={shaking ? 'animate-input-shake' : ''}>
              <label
                htmlFor="verification-code"
                className="block text-sm font-medium text-gray-700"
              >
                {t('auth.verifyCodeLabel')}
              </label>
              <input
                id="verification-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder={t('auth.verifyCodePlaceholder')}
                className={`mt-1.5 w-full rounded-lg border px-4 py-3 text-center text-2xl font-extrabold tracking-[0.35em] text-gray-900 focus:border-brand-primary focus:outline-none ${
                  errorMessage ? 'border-red-400' : 'border-gray-300'
                }`}
              />
            </div>

            <button
              type="submit"
              disabled={submitting || code.length !== 6}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 size={16} className="animate-spin" />}
              {submitting ? t('auth.verifying') : t('auth.verifySubmit')}
            </button>
          </form>
        )}

        {!verifiedSuccess && (
          <div className="mt-5 flex flex-col items-center gap-3 border-t border-gray-100 pt-4 text-sm">
            <TurnstileWidget
              siteKey={turnstileSiteKey}
              resetSignal={captchaResetSignal}
              onToken={(token) => {
                setCaptchaToken(token);
                if (token && errorMessage === t('auth.captchaRequiredHint')) {
                  setErrorMessage(null);
                }
              }}
              onExpire={() => setCaptchaToken('')}
              onError={() => setCaptchaToken('')}
            />

            <button
              type="button"
              onClick={handleResend}
              disabled={
                cooldown > 0 || resending || (turnstileActive && !captchaToken)
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold text-brand-primary transition hover:text-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:text-gray-400"
            >
              <RefreshCw size={15} className={resending ? 'animate-spin' : ''} />
              {cooldown > 0
                ? t('auth.resendCodeCountdown', { seconds: cooldown })
                : t('auth.resendCodeButton')}
            </button>

            <Link
              to="/"
              className="text-xs font-medium text-gray-500 underline hover:text-gray-700"
            >
              {t('auth.verifyLaterLink')}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}