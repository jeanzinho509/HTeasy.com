import { useTranslation } from 'react-i18next';
import { LegalLayout } from './LegalLayout';

export function PrivacyPolicyPage() {
  const { t } = useTranslation();

  return (
    <LegalLayout
      title={t('legal.privacy.title')}
      lastUpdated={t('legal.lastUpdated')}
    >
      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.privacy.s1Title')}
        </h2>
        <p>{t('legal.privacy.s1Body')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.privacy.s2Title')}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>{t('legal.privacy.s2Item1')}</li>
          <li>{t('legal.privacy.s2Item2')}</li>
          <li>{t('legal.privacy.s2Item3')}</li>
          <li>{t('legal.privacy.s2Item4')}</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.privacy.s3Title')}
        </h2>
        <p>{t('legal.privacy.s3Body')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.privacy.s4Title')}
        </h2>
        <p>{t('legal.privacy.s4Body')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.privacy.s5Title')}
        </h2>
        <p>{t('legal.privacy.s5Body')}</p>
      </section>
    </LegalLayout>
  );
}