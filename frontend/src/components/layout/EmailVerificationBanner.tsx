import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function EmailVerificationBanner() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();

  if (!user || user.emailVerified !== false) {
    return null;
  }

  if (location.pathname === '/verify-email') {
    return null;
  }

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-950">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0 text-amber-600" />
          <span>{t('auth.unverifiedBannerText', { email: user.email })}</span>
        </div>
        <Link
          to={`/verify-email?email=${encodeURIComponent(user.email)}`}
          state={{ email: user.email, autoSend: true }}
          className="rounded-md bg-amber-600 px-3 py-1 text-xs font-bold text-white transition hover:bg-amber-700"
        >
          {t('auth.unverifiedBannerAction')}
        </Link>
      </div>
    </div>
  );
}