import { useTranslation } from 'react-i18next';
import { LegalLayout } from './LegalLayout';
import { openCookieSettingsModal } from '../../lib/cookieConsent';

export function CookiePolicyPage() {
  const { t } = useTranslation();

  return (
    <LegalLayout
      title={t('legal.cookies.title')}
      lastUpdated={t('legal.lastUpdated')}
    >
      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.cookies.s1Title')}
        </h2>
        <p>{t('legal.cookies.s1Body')}</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.cookies.s2Title')}
        </h2>
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-gray-50 text-gray-800">
              <tr>
                <th className="border-b border-gray-200 px-3.5 py-2.5 font-bold">
                  {t('legal.cookies.tableCategory')}
                </th>
                <th className="border-b border-gray-200 px-3.5 py-2.5 font-bold">
                  {t('legal.cookies.tablePurpose')}
                </th>
                <th className="border-b border-gray-200 px-3.5 py-2.5 font-bold">
                  {t('legal.cookies.tableDuration')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              <tr>
                <td className="px-3.5 py-2.5 font-semibold text-gray-900">
                  {t('legal.cookies.catEssential')}
                </td>
                <td className="px-3.5 py-2.5 text-gray-600">
                  {t('legal.cookies.catEssentialDesc')}
                </td>
                <td className="px-3.5 py-2.5 text-gray-600">
                  {t('legal.cookies.catEssentialDuration')}
                </td>
              </tr>
              <tr>
                <td className="px-3.5 py-2.5 font-semibold text-gray-900">
                  {t('legal.cookies.catAnalytics')}
                </td>
                <td className="px-3.5 py-2.5 text-gray-600">
                  {t('legal.cookies.catAnalyticsDesc')}
                </td>
                <td className="px-3.5 py-2.5 text-gray-600">
                  {t('legal.cookies.catAnalyticsDuration')}
                </td>
              </tr>
              <tr>
                <td className="px-3.5 py-2.5 font-semibold text-gray-900">
                  {t('legal.cookies.catMarketing')}
                </td>
                <td className="px-3.5 py-2.5 text-gray-600">
                  {t('legal.cookies.catMarketingDesc')}
                </td>
                <td className="px-3.5 py-2.5 text-gray-600">
                  {t('legal.cookies.catMarketingDuration')}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.cookies.s3Title')}
        </h2>
        <p>{t('legal.cookies.s3Body')}</p>
        <div>
          <button
            type="button"
            onClick={openCookieSettingsModal}
            className="cursor-pointer rounded-md bg-brand-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-secondary"
          >
            {t('legal.cookies.manageButton')}
          </button>
        </div>
      </section>
    </LegalLayout>
  );
}