import { useTranslation } from 'react-i18next';
import { LegalLayout } from './LegalLayout';

export function TermsPage() {
  const { t } = useTranslation();

  return (
    <LegalLayout
      title={t('legal.terms.title')}
      lastUpdated={t('legal.lastUpdated')}
    >
      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.terms.s1Title')}
        </h2>
        <p>{t('legal.terms.s1Body')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.terms.s2Title')}
        </h2>
        <p>{t('legal.terms.s2Body')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.terms.s3Title')}
        </h2>
        <p>{t('legal.terms.s3Body')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.terms.s4Title')}
        </h2>
        <p>{t('legal.terms.s4Body')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">
          {t('legal.terms.s5Title')}
        </h2>
        <p>{t('legal.terms.s5Body')}</p>
      </section>
    </LegalLayout>
  );
}