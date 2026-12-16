import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { PasswordInput } from '../components/common/PasswordInput';


export function RegisterPage() {
  const { t } = useTranslation();
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const submittingRef = useRef(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'BUYER' | 'SELLER'>('BUYER');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user || submitting) return;

    if (user.emailVerified === false) {
      navigate(`/verify-email?email=${encodeURIComponent(user.email)}`, {
        replace: true,
        state: { email: user.email },
      });
      return;
    }

    navigate(user.role === 'SELLER' ? '/seller' : '/', { replace: true });
  }, [user, submitting, navigate]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;

    submittingRef.current = true;
    setError(null);
    setSubmitting(true);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      const result = await register({
        name: name.trim(),
        email: normalizedEmail,
        password,
        role,
      });

      const targetEmail = result?.user?.email || normalizedEmail;

      navigate(`/verify-email?email=${encodeURIComponent(targetEmail)}`, {
        replace: true,
        state: {
          email: targetEmail,
          devVerificationCode: result?.devVerificationCode,
        },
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
      submittingRef.current = false;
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
          <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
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
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('auth.passwordHint')}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="role"
              className="block text-sm font-medium text-gray-700"
            >
              {t('auth.roleLabel')}
            </label>
            <select
              id="role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'BUYER' | 'SELLER')}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
            >
              <option value="BUYER">{t('auth.roleBuyer')}</option>
              <option value="SELLER">{t('auth.roleSeller')}</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer rounded-md bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-secondary disabled:opacity-60"
          >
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