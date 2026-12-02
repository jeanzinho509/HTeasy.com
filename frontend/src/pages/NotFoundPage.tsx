import { Link } from 'react-router-dom';
import { Home, SearchX } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
        <SearchX size={44} className="mx-auto text-brand-primary" />
        <p className="mt-3 text-sm font-bold tracking-wider text-brand-primary">
          404
        </p>
        <h1 className="mt-1 text-2xl font-bold text-gray-900">
          Paj sa a pa egziste
        </h1>
        <p className="mt-2 text-sm text-gray-500">
          Lyen ou eseye ouvri a ka efase oswa li pa kòrèk.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
        >
          <Home size={16} />
          Retounen nan akèy la
        </Link>
      </div>
    </div>
  );
}