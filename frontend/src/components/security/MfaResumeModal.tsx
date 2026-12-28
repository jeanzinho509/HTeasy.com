import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useInputShake } from '../../hooks/useInputShake';

export function MfaResumeModal() {
  const { t } = useTranslation();
  const location = useLocation();
  const { user, mfaRequired, mfaFactorId, verifyMfa, logout } = useAuth();
  const { shaking, triggerShake } = useInputShake();

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (
    !user ||
    !mfaRequired ||
    !mfaFactorId ||
    location.pathname === '/login'
  ) {
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!mfaFactorId || code.length !== 6 || submitting) return;

    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(mfaFactorId, code.trim());
      setCode('');
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message ||
              t('profile.security.mfaResume.invalidCode')
          : t('profile.security.mfaResume.invalidCode')
      );
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4"
    >
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-xl">
        <div className="flex items-center gap-2 text-brand-primary">
          <ShieldCheck size={22} />
          <h2 className="text-lg font-bold text-gray-900">
            {t('profile.security.mfaResume.title')}
          </h2>
        </div>

        <p className="mt-1.5 text-sm text-gray-600">
          {t('profile.security.mfaResume.subtitle', { email: user.email })}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className={shaking ? 'animate-input-shake' : ''}>
            <label
              htmlFor="mfa-resume-code"
              className="mb-1 block text-xs font-semibold text-gray-700"
            >
              {t('profile.security.mfaResume.codeLabel')}
            </label>
            <input
              id="mfa-resume-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                if (error) setError(null);
              }}
              placeholder="000000"
              className={`w-full rounded-md border px-3 py-2.5 text-center font-mono text-xl tracking-[0.35em] outline-none focus:border-brand-primary ${
                error ? 'border-red-400' : 'border-gray-300'
              }`}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 px-3.5 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
            >
              <LogOut size={14} />
              {t('profile.security.mfaResume.signOut')}
            </button>

            <button
              type="submit"
              disabled={submitting || code.length !== 6}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-brand-primary px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              {submitting
                ? t('profile.security.mfaResume.verifying')
                : t('profile.security.mfaResume.confirm')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}