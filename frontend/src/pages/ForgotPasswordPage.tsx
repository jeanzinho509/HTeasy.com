import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { api } from '../lib/api';
import {
  getConfiguredTurnstileSiteKey,
  TurnstileWidget,
} from '../components/security/TurnstileWidget';

interface ForgotPasswordPageProps {
  turnstileSiteKey?: string;
}

export function ForgotPasswordPage({
  turnstileSiteKey,
}: ForgotPasswordPageProps = {}) {
  const { t } = useTranslation();
  const effectiveSiteKey = getConfiguredTurnstileSiteKey(turnstileSiteKey);
  const turnstileActive = effectiveSiteKey.length > 0;

  const [email, setEmail] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    if (turnstileActive && !captchaToken) {
      setError(t('auth.captchaRequiredHint'));
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const { data } = await api.post<{ sent: boolean; devResetUrl?: string }>(
        '/auth/forgot-password',
        {
          email: email.trim(),
          ...(captchaToken ? { captchaToken } : {}),
        }
      );
      setSent(true);
      setDevResetUrl(data.devResetUrl || null);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setError(
          code
            ? t(`auth.errors.${code}`, t('auth.errors.GENERIC'))
            : t('auth.errors.GENERIC')
        );
      } else {
        setError(t('auth.errors.GENERIC'));
      }
      if (turnstileActive) {
        setCaptchaResetSignal((prev) => prev + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-brand-primary">
          <Mail size={22} />
          <h1 className="text-2xl font-bold text-gray-800">
            {t('auth.forgotTitle')}
          </h1>
        </div>
        <p className="mt-1 text-sm text-gray-500">{t('auth.forgotSubtitle')}</p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {sent ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 size={18} className="shrink-0 text-green-600" />
                <span>{t('auth.forgotSuccessTitle')}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-green-800 sm:text-sm">
                {t('auth.forgotSuccessDesc')}
              </p>
            </div>

            {devResetUrl && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <a
                  href={devResetUrl}
                  className="font-bold text-brand-primary underline break-all"
                >
                  {t('auth.devResetLinkLabel')}
                </a>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="forgot-email"
                className="block text-sm font-medium text-gray-700"
              >
                {t('auth.emailLabel')}
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.emailPlaceholder')}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <TurnstileWidget
              siteKey={turnstileSiteKey}
              resetSignal={captchaResetSignal}
              onToken={(token) => {
                setCaptchaToken(token);
                if (token && error === t('auth.captchaRequiredHint')) {
                  setError(null);
                }
              }}
              onExpire={() => setCaptchaToken('')}
              onError={() => setCaptchaToken('')}
            />

            <button
              type="submit"
              disabled={submitting || (turnstileActive && !captchaToken)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 size={16} className="animate-spin" />}
              {submitting ? t('auth.submitting') : t('auth.forgotSubmit')}
            </button>
          </form>
        )}

        <div className="mt-6 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline"
          >
            <ArrowLeft size={15} />
            {t('auth.backToLogin')}
          </Link>
        </div>
      </div>
    </div>
  );
}