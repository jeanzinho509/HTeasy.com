import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { openCookieSettingsModal } from '../../lib/cookieConsent';

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="border-t border-gray-800 bg-gray-900 text-gray-300">
      <div className="mx-auto max-w-6xl px-4 py-8 text-sm">
        <div className="flex flex-col justify-between gap-6 border-b border-gray-800 pb-6 sm:flex-row sm:items-center">
          <div>
            <Link to="/" className="inline-flex items-center gap-1.5 text-xl font-black text-white">
              <span>HT</span>
              <span className="rounded bg-brand-highlight px-1.5 py-0.5 text-xs font-extrabold text-brand-secondary">
                Easy
              </span>
            </Link>
            <p className="mt-1.5 text-xs text-gray-400">
              {t('footer.rights', { year: new Date().getFullYear() })}
            </p>
          </div>

          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium">
            <Link to="/catalog" className="transition hover:text-white">
              {t('footer.catalog')}
            </Link>
            <Link to="/profile" className="transition hover:text-white">
              {t('footer.myAccount')}
            </Link>
            <Link to="/cart" className="transition hover:text-white">
              {t('footer.cart')}
            </Link>
            <Link to="/privacy" className="transition hover:text-white">
              {t('footer.privacy')}
            </Link>
            <Link to="/terms" className="transition hover:text-white">
              {t('footer.terms')}
            </Link>
            <Link to="/cookies" className="transition hover:text-white">
              {t('footer.cookies')}
            </Link>
            <button
              type="button"
              onClick={openCookieSettingsModal}
              className="cursor-pointer text-left text-gray-300 underline transition hover:text-white"
            >
              {t('footer.manageCookies')}
            </button>
          </nav>
        </div>
      </div>
    </footer>
  );
}