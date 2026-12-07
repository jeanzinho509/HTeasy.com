import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

interface LegalLayoutProps {
  title: string;
  lastUpdated: string;
  children: ReactNode;
}

export function LegalLayout({ title, lastUpdated, children }: LegalLayoutProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  const navLinks = [
    { to: '/privacy', label: t('legal.nav.privacy') },
    { to: '/terms', label: t('legal.nav.terms') },
    { to: '/cookies', label: t('legal.nav.cookies') },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <nav
        aria-label={t('legal.nav.ariaLabel')}
        className="mb-6 flex flex-wrap gap-2 border-b border-gray-200 pb-4"
      >
        {navLinks.map((item) => {
          const active = pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-brand-primary text-white'
                  : 'border border-gray-200 bg-white text-gray-700 hover:border-brand-accent hover:text-brand-primary'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <article className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-10">
        <header className="border-b border-gray-200 pb-5">
          <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 text-xs font-medium text-gray-500">{lastUpdated}</p>
        </header>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-gray-700">
          {children}
        </div>
      </article>
    </div>
  );
}