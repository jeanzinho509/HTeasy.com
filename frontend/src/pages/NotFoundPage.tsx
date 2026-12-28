import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home, SearchX, ShoppingBag } from 'lucide-react';

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <div className="mx-auto max-w-lg px-4 py-16 sm:py-20">
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-lg bg-brand-light text-brand-primary">
          <SearchX size={28} />
        </div>

        <p className="mt-4 text-xs font-extrabold tracking-widest text-brand-primary uppercase">
          HTEasy | {t('notFound.code')}
        </p>

        <h1 className="mt-1.5 text-2xl font-bold text-gray-900">
          {t('notFound.title')}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          {t('notFound.subtitle')}
        </p>

        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link
            to="/catalog"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98]"
          >
            <ShoppingBag size={16} />
            {t('notFound.catalogButton')}
          </Link>

          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
          >
            <Home size={16} />
            {t('notFound.homeButton')}
          </Link>
        </div>
      </div>
    </div>
  );
}