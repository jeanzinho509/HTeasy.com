import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { api } from '../lib/api';
import { PasswordInput } from '../components/common/PasswordInput';

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError(t('auth.missingTokenError'));
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(t('auth.passwordMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword });
      setDone(true);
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

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-brand-primary">
          <KeyRound size={22} />
          <h1 className="text-2xl font-bold text-gray-800">
            {t('auth.resetTitle')}
          </h1>
        </div>
        <p className="mt-1 text-sm text-gray-500">{t('auth.resetSubtitle')}</p>

        {error && (
          <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {done ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 size={18} className="shrink-0 text-green-600" />
                <span>{t('auth.resetSuccessTitle')}</span>
              </div>
              <p className="mt-1.5 text-xs text-green-800 sm:text-sm">
                {t('auth.resetSuccessDesc')}
              </p>
            </div>

            <Link
              to="/login"
              className="block w-full rounded-md bg-brand-primary px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-brand-secondary"
            >
              {t('auth.loginSubmit')}
            </Link>
          </div>
        ) : !token ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
              {t('auth.missingTokenError')}
            </div>
            <Link
              to="/forgot-password"
              className="block w-full rounded-md bg-brand-primary px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-brand-secondary"
            >
              {t('auth.forgotTitle')}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="new-password"
                className="block text-sm font-medium text-gray-700"
              >
                {t('auth.newPasswordLabel')}
              </label>
              <div className="mt-1">
                <PasswordInput
                  id="new-password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('auth.passwordHint')}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="block text-sm font-medium text-gray-700"
              >
                {t('auth.confirmPasswordLabel')}
              </label>
              <div className="mt-1">
                <PasswordInput
                  id="confirm-password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t('auth.confirmPasswordPlaceholder')}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full cursor-pointer rounded-md bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-secondary disabled:opacity-60"
            >
              {submitting ? t('auth.submitting') : t('auth.resetSubmit')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}