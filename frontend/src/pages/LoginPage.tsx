import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PasswordInput } from '../components/common/PasswordInput';
import type { User } from '../types';

export function LoginPage() {
  const { t } = useTranslation();
  const {
    user,
    mfaRequired,
    mfaFactorId: sessionMfaFactorId,
    login,
    verifyMfa,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Etapa de desafio 2FA (retoma automaticamente do AuthContext após F5/reabertura)
  const [localMfaFactorId, setLocalMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const activeMfaFactorId =
    localMfaFactorId || (mfaRequired ? sessionMfaFactorId : null);

  function redirectAfterLogin(loggedUser: User, setupRequired: boolean) {
    if (loggedUser.emailVerified === false) {
      navigate(
        `/verify-email?email=${encodeURIComponent(loggedUser.email)}`,
        {
          replace: true,
          state: { email: loggedUser.email, autoSend: true },
        }
      );
      return;
    }

    if (setupRequired) {
      navigate('/profile?tab=security', { replace: true });
      return;
    }

    if (
      loggedUser.role === 'BUYER' &&
      loggedUser.wantsToSell &&
      loggedUser.sellerStatus === 'ONBOARDING_PENDING'
    ) {
      navigate('/become-seller', { replace: true });
      return;
    }

    if (loggedUser.role === 'ADMIN') {
      navigate('/admin', { replace: true });
      return;
    }

    navigate(loggedUser.role === 'SELLER' ? '/seller' : '/', {
      replace: true,
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const result = await login({ email: email.trim(), password });

      if (result.mfaRequired && result.mfaFactorId) {
        setLocalMfaFactorId(result.mfaFactorId);
        return;
      }

      redirectAfterLogin(result.user, result.mfaSetupRequired);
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
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMfaSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeMfaFactorId) return;
    setError(null);
    setSubmitting(true);

    try {
      const verifiedUser = await verifyMfa(activeMfaFactorId, mfaCode.trim());
      setLocalMfaFactorId(null);
      setMfaCode('');
      redirectAfterLogin(verifiedUser, false);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setError(
          code
            ? t(
                `auth.errors.${code}`,
                t('profile.security.mfaResume.invalidCode')
              )
            : t('profile.security.mfaResume.invalidCode')
        );
      } else {
        setError(t('profile.security.mfaResume.invalidCode'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelMfa() {
    setError(null);
    setLocalMfaFactorId(null);
    setMfaCode('');
    await logout();
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        {activeMfaFactorId ? (
          <>
            <div className="flex items-center gap-2 text-brand-primary">
              <ShieldCheck size={22} />
              <h1 className="text-xl font-bold text-gray-800">
                {t('profile.security.mfaResume.title')}
              </h1>
            </div>
            <p className="mt-1 text-sm text-gray-500">
              {user?.email
                ? t('profile.security.mfaResume.subtitle', {
                    email: user.email,
                  })
                : t('profile.security.twoFactorDesc')}
            </p>

            {error && (
              <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleMfaSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="mfa-code"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('profile.security.mfaResume.codeLabel')}
                </label>
                <input
                  id="mfa-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={mfaCode}
                  onChange={(e) =>
                    setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="000000"
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2.5 text-center font-mono text-lg tracking-widest outline-none focus:border-brand-primary"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCancelMfa}
                  className="cursor-pointer rounded-md border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
                >
                  {t('profile.security.mfaResume.signOut')}
                </button>
                <button
                  type="submit"
                  disabled={submitting || mfaCode.length !== 6}
                  className="flex-1 cursor-pointer rounded-md bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-secondary disabled:opacity-60"
                >
                  {submitting
                    ? t('profile.security.mfaResume.verifying')
                    : t('profile.security.mfaResume.confirm')}
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-gray-800">
              {t('auth.loginTitle')}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {t('auth.loginSubtitle')}
            </p>

            {error && (
              <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-gray-700"
                  >
                    {t('auth.passwordLabel')}
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-semibold text-brand-primary hover:underline"
                  >
                    {t('auth.forgotPasswordLink')}
                  </Link>
                </div>
                <div className="mt-1">
                  <PasswordInput
                    id="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full cursor-pointer rounded-md bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-secondary disabled:opacity-60"
              >
                {submitting ? t('auth.submitting') : t('auth.loginSubmit')}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-gray-600">
              {t('auth.noAccount')}{' '}
              <Link
                to="/register"
                className="font-semibold text-brand-primary hover:underline"
              >
                {t('auth.createAccountLink')}
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}