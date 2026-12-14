import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { PasswordInput } from '../components/common/PasswordInput';

export function LoginPage() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login({ email, password });
      const loggedUser = await login({ email, password });

      if (loggedUser.emailVerified === false) {
        navigate(
          `/verify-email?email=${encodeURIComponent(loggedUser.email)}`,
          {
            replace: true,
            state: {
              email: loggedUser.email,
              autoSend: true,
            },
          }
        );
        return;
      }

      navigate(loggedUser.role === 'SELLER' ? '/seller' : '/', {
        replace: true,
      });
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
    const loggedUser = await login({ email, password });

      if (loggedUser.emailVerified === false) {
        navigate(
          `/verify-email?email=${encodeURIComponent(loggedUser.email)}`,
          {
            replace: true,
            state: {
              email: loggedUser.email,
              autoSend: true,
            },
          }
        );
        return;
      }

      navigate(loggedUser.role === 'SELLER' ? '/seller' : '/', {
        replace: true,
      });
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-gray-800">
          {t('auth.loginTitle')}
        </h1>
        <p className="mt-1 text-sm text-gray-500">{t('auth.loginSubtitle')}</p>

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
            <div className="flex items-center justify-between gap-2">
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
      </div>
    </div>
  );
}