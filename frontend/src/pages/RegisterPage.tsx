import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Loader2, Store } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useInputShake } from '../hooks/useInputShake';
import { PasswordInput } from '../components/common/PasswordInput';
import {
  getConfiguredTurnstileSiteKey,
  TurnstileWidget,
} from '../components/security/TurnstileWidget';

interface RegisterPageProps {
  turnstileSiteKey?: string;
}

export function RegisterPage({ turnstileSiteKey }: RegisterPageProps = {}) {
  const { t } = useTranslation();
  const { register } = useAuth();
  const navigate = useNavigate();
  const { shaking, triggerShake } = useInputShake();

  const effectiveSiteKey = getConfiguredTurnstileSiteKey(turnstileSiteKey);
  const turnstileActive = effectiveSiteKey.length > 0;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [wantsToSell, setWantsToSell] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitLockRef.current) return;

    if (!acceptTerms) {
      setError(t('auth.errors.TERMS_ACCEPTANCE_REQUIRED'));
      triggerShake();
      return;
    }

    if (!isAdultConfirmed) {
      setError(t('auth.errors.ADULT_CONFIRMATION_REQUIRED'));
      triggerShake();
      return;
    }

    if (turnstileActive && !captchaToken) {
      setError(t('auth.captchaRequiredHint'));
      return;
    }

    submitLockRef.current = true;
    setError(null);
    setSubmitting(true);

    try {
      const result = await register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
        wantsToSell,
        acceptTerms: true,
        isAdultConfirmed: true,
        ...(captchaToken ? { captchaToken } : {}),
      });

      navigate(
        `/verify-email?email=${encodeURIComponent(result.user.email)}`,
        {
          replace: true,
          state: {
            email: result.user.email,
            devVerificationCode: result.devVerificationCode,
            sellerOnboardingRequired: result.sellerOnboardingRequired,
          },
        }
      );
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
      triggerShake();
      if (turnstileActive) {
        setCaptchaResetSignal((prev) => prev + 1);
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-gray-800">
          {t('auth.registerTitle')}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          {t('auth.registerSubtitle')}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="name"
              className="block text-sm font-medium text-gray-700"
            >
              {t('auth.nameLabel')}
            </label>
            <input
              id="name"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('auth.namePlaceholder')}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-gray-700"
            >
              {t('auth.emailLabel')}
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('auth.emailPlaceholder')}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label
              htmlFor="phone"
              className="block text-sm font-medium text-gray-700"
            >
              {t('auth.phoneLabel')}{' '}
              <span className="font-normal text-gray-400">
                ({t('auth.optionalTag')})
              </span>
            </label>
            <input
              id="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t('auth.phonePlaceholder')}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div className={shaking ? 'animate-input-shake' : ''}>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-gray-700"
            >
              {t('auth.passwordLabel')}
            </label>
            <div className="mt-1">
              <PasswordInput
                id="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                className={error ? 'border-red-400' : ''}
              />
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {t('auth.passwordRulesHint')}
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 bg-gray-50/70 p-3.5 text-sm transition hover:border-brand-primary">
            <input
              type="checkbox"
              checked={wantsToSell}
              onChange={(e) => setWantsToSell(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-brand-primary"
            />
            <div>
              <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900">
                <Store size={15} className="text-brand-primary" />
                {t('auth.roleSeller')}
              </span>
              <p className="mt-0.5 text-xs text-gray-500">
                {t('auth.sellerOnboardingNote')}
              </p>
            </div>
          </label>

          {/* Aceite legal obrigatório: Termos, Privacidade e Idade Mínima (18+) */}
          <div className="space-y-2.5 rounded-lg border border-gray-200 bg-gray-50/60 p-3.5">
            <div className="flex items-start gap-2.5">
              <input
                id="register-accept-terms"
                type="checkbox"
                required
                checked={acceptTerms}
                onChange={(e) => {
                  setAcceptTerms(e.target.checked);
                  if (error) setError(null);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-brand-primary"
              />
              <label
                htmlFor="register-accept-terms"
                className="cursor-pointer text-xs leading-relaxed text-gray-700"
              >
                {t('auth.legal.acceptPrefix')}{' '}
                <Link
                  to="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-brand-primary underline"
                >
                  {t('legal.terms.title')}
                </Link>{' '}
                {t('auth.legal.andWord')}{' '}
                <Link
                  to="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-brand-primary underline"
                >
                  {t('legal.privacy.title')}
                </Link>
                .
              </label>
            </div>

            <div className="flex items-start gap-2.5">
              <input
                id="register-adult-confirmed"
                type="checkbox"
                required
                checked={isAdultConfirmed}
                onChange={(e) => {
                  setIsAdultConfirmed(e.target.checked);
                  if (error) setError(null);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-brand-primary"
              />
              <label
                htmlFor="register-adult-confirmed"
                className="cursor-pointer text-xs leading-relaxed text-gray-700"
              >
                {t('auth.legal.adultConfirmationLabel')}
              </label>
            </div>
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
            disabled={
              submitting ||
              !acceptTerms ||
              !isAdultConfirmed ||
              (turnstileActive && !captchaToken)
            }
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            {submitting ? t('auth.submitting') : t('auth.registerSubmit')}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-600">
          {t('auth.hasAccount')}{' '}
          <Link
            to="/login"
            className="font-semibold text-brand-primary hover:underline"
          >
            {t('auth.signInLink')}
          </Link>
        </p>
      </div>
    </div>
  );
}