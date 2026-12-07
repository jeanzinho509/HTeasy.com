import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import {
  getSavedCookieConsent,
  OPEN_COOKIE_SETTINGS_EVENT,
  saveCookieConsent,
} from '../../lib/cookieConsent';

export function CookieConsentBanner() {
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const existing = getSavedCookieConsent();
    if (!existing) {
      setIsVisible(true);
    } else {
      setAnalytics(existing.analytics);
      setMarketing(existing.marketing);
    }

    function handleOpenSettings() {
      const current = getSavedCookieConsent();
      if (current) {
        setAnalytics(current.analytics);
        setMarketing(current.marketing);
      }
      setShowCustomize(true);
      setIsVisible(true);
    }

    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenSettings);
    return () => {
      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenSettings);
    };
  }, []);

  function handleAcceptAll() {
    saveCookieConsent({ analytics: true, marketing: true });
    setAnalytics(true);
    setMarketing(true);
    setShowCustomize(false);
    setIsVisible(false);
  }

  function handleRejectNonEssential() {
    saveCookieConsent({ analytics: false, marketing: false });
    setAnalytics(false);
    setMarketing(false);
    setShowCustomize(false);
    setIsVisible(false);
  }

  function handleSaveCustom() {
    saveCookieConsent({ analytics, marketing });
    setShowCustomize(false);
    setIsVisible(false);
  }

  if (!isVisible) return null;

  return (
    <aside
      aria-label={t('cookieBanner.title')}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white shadow-xl"
    >
      <div className="mx-auto max-w-6xl px-4 py-4 sm:py-5">
        {!showCustomize ? (
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5 text-sm text-gray-700">
              <div className="flex items-center gap-2 font-bold text-gray-900">
                <ShieldCheck size={18} className="shrink-0 text-brand-primary" />
                <span>{t('cookieBanner.title')}</span>
              </div>
              <p className="max-w-3xl leading-relaxed text-gray-600">
                {t('cookieBanner.description')}{' '}
                <Link
                  to="/cookies"
                  className="font-semibold text-brand-primary underline hover:text-brand-secondary"
                >
                  {t('cookieBanner.cookiePolicyLink')}
                </Link>{' '}
                ·{' '}
                <Link
                  to="/privacy"
                  className="font-semibold text-brand-primary underline hover:text-brand-secondary"
                >
                  {t('cookieBanner.privacyPolicyLink')}
                </Link>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowCustomize(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
              >
                <SlidersHorizontal size={14} />
                <span>{t('cookieBanner.customize')}</span>
              </button>
              <button
                type="button"
                onClick={handleRejectNonEssential}
                className="cursor-pointer rounded-md border border-gray-300 bg-gray-100 px-3.5 py-2 text-xs font-semibold text-gray-800 transition hover:bg-gray-200"
              >
                {t('cookieBanner.essentialOnly')}
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="cursor-pointer rounded-md bg-brand-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-secondary"
              >
                {t('cookieBanner.acceptAll')}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-gray-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  {t('cookieBanner.preferencesTitle')}
                </h2>
                <p className="text-xs text-gray-600">
                  {t('cookieBanner.preferencesSubtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomize(false)}
                aria-label={t('cookieBanner.close')}
                className="cursor-pointer rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-gray-800"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-900">
                    {t('cookieBanner.essentialTitle')}
                  </span>
                  <span className="rounded bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-brand-primary">
                    {t('cookieBanner.alwaysActive')}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
                  {t('cookieBanner.essentialDesc')}
                </p>
              </div>

              <label className="flex cursor-pointer flex-col justify-between rounded-md border border-gray-200 bg-white p-3 transition hover:border-brand-accent">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-900">
                      {t('cookieBanner.analyticsTitle')}
                    </span>
                    <input
                      type="checkbox"
                      checked={analytics}
                      onChange={(e) => setAnalytics(e.target.checked)}
                      className="h-4 w-4 accent-brand-primary"
                    />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
                    {t('cookieBanner.analyticsDesc')}
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer flex-col justify-between rounded-md border border-gray-200 bg-white p-3 transition hover:border-brand-accent">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-900">
                      {t('cookieBanner.marketingTitle')}
                    </span>
                    <input
                      type="checkbox"
                      checked={marketing}
                      onChange={(e) => setMarketing(e.target.checked)}
                      className="h-4 w-4 accent-brand-primary"
                    />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
                    {t('cookieBanner.marketingDesc')}
                  </p>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleRejectNonEssential}
                className="cursor-pointer rounded-md border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
              >
                {t('cookieBanner.essentialOnly')}
              </button>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="cursor-pointer rounded-md bg-brand-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-secondary"
              >
                {t('cookieBanner.savePreferences')}
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}