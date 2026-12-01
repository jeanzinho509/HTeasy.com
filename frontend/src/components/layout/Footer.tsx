import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="bg-gray-900 text-gray-300">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-6 text-sm sm:flex-row">
        <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
        <div className="flex gap-5">
          <Link to="/catalog" className="hover:text-white">
            {t('footer.catalog')}
          </Link>
          <Link to="/profile" className="hover:text-white">
            {t('footer.myAccount')}
          </Link>
          <Link to="/cart" className="hover:text-white">
            {t('footer.cart')}
          </Link>
        </div>
      </div>
    </footer>
  );
}