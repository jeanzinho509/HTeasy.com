import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogOut, Search, ShoppingCart, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function Header() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      navigate(`/catalog?q=${encodeURIComponent(trimmed)}`);
    }
  }

  function handleLogout() {
    logout();
    navigate('/');
  }

  return (
    <header className="bg-brand-primary text-white shadow-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        <Link to="/" className="flex items-center gap-1.5 text-2xl font-black tracking-tight">
          <span>HT</span>
          <span className="rounded bg-brand-highlight px-1.5 py-0.5 text-sm font-extrabold text-brand-secondary">
            Easy
          </span>
        </Link>

        <form onSubmit={handleSearch} className="flex max-w-xl flex-1 overflow-hidden rounded-md bg-white">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('header.searchPlaceholder')}
            className="w-full px-4 py-2 text-sm text-gray-800 outline-none"
          />
          <button
            type="submit"
            aria-label={t('header.searchAria')}
            className="cursor-pointer bg-brand-light px-4 text-brand-primary transition hover:bg-blue-100"
          >
            <Search size={18} />
          </button>
        </form>

        <nav className="flex items-center gap-5 text-sm font-medium">
          <Link to="/catalog" className="transition hover:text-brand-highlight">
            {t('header.catalog')}
          </Link>

          {user ? (
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-blue-100">
                <User size={18} />
                <span>{user.name.split(' ')[0]}</span>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="flex cursor-pointer items-center gap-1 transition hover:text-brand-highlight"
              >
                <LogOut size={16} />
                <span>{t('header.signOut')}</span>
              </button>
            </div>
          ) : (
            <Link to="/login" className="flex items-center gap-1.5 transition hover:text-brand-highlight">
              <User size={18} />
              <span>{t('header.signIn')}</span>
            </Link>
          )}

          <Link
            to="/cart"
            aria-label={t('header.cartAria')}
            className="flex items-center transition hover:text-brand-highlight"
          >
            <ShoppingCart size={20} />
          </Link>
        </nav>
      </div>
    </header>
  );
}