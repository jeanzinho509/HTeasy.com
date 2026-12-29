import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LogOut,
  Package,
  Search,
  Shield,
  ShoppingCart,
  Store,
  User,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { LanguageSelector } from '../common/LanguageSelector';
import { CurrencySelector } from '../common/CurrencySelector';
import { NotificationBell } from './NotificationBell';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../../lib/mediaVariants';

export function Header() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { cart } = useCart();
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

  const canSell = user?.role === 'SELLER' || user?.role === 'ADMIN';
  const isAdmin = user?.role === 'ADMIN';
  const shortName = (user?.preferredName || user?.name || '').split(' ')[0];

  return (
    <header className="bg-brand-primary text-white shadow-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
        <Link
          to="/"
          className="order-1 flex shrink-0 items-center gap-1.5 text-xl font-black tracking-tight sm:text-2xl"
        >
          <span>HT</span>
          <span className="rounded bg-brand-highlight px-1.5 py-0.5 text-xs font-extrabold text-brand-secondary sm:text-sm">
            Easy
          </span>
        </Link>

        <nav className="order-2 flex items-center gap-2.5 text-sm font-medium sm:gap-4 md:order-3">
          <LanguageSelector /> <CurrencySelector />

          <Link to="/catalog" className="transition hover:text-brand-highlight">
            {t('header.catalog')}
          </Link>

          {user ? (
            <div className="flex items-center gap-2.5 sm:gap-3">
              {canSell && (
                <Link
                  to="/seller"
                  title={t('header.seller')}
                  className="flex items-center gap-1 transition hover:text-brand-highlight"
                >
                  <Store size={18} />
                  <span className="hidden lg:inline">{t('header.seller')}</span>
                </Link>
              )}

              {isAdmin && (
                <Link
                  to="/admin"
                  title={t('header.admin')}
                  className="flex items-center gap-1 transition hover:text-brand-highlight"
                >
                  <Shield size={18} />
                  <span className="hidden lg:inline">{t('header.admin')}</span>
                </Link>
              )}

              <Link
                to="/orders"
                title={t('header.orders')}
                className="flex items-center gap-1 transition hover:text-brand-highlight"
              >
                <Package size={18} />
                <span className="hidden lg:inline">{t('header.orders')}</span>
              </Link>

              <Link
                to="/profile"
                title={t('header.profile')}
                className="flex items-center gap-1.5 text-blue-100 transition hover:text-brand-highlight"
              >
                {user.avatarUrl ? (
                  <img
                    src={getMediaVariantUrl(user.avatarUrl, 'thumb')}
                    alt={shortName}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => applyMediaVariantFallback(e, user.avatarUrl)}
                    className="h-6 w-6 rounded-full object-cover ring-1 ring-white/50"
                  />
                ) : (
                  <User size={18} />
                )}
                <span className="hidden sm:inline">{shortName}</span>
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                aria-label={t('header.signOut')}
                className="flex cursor-pointer items-center gap-1 transition hover:text-brand-highlight"
              >
                <LogOut size={16} />
                <span className="hidden xl:inline">{t('header.signOut')}</span>
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="flex items-center gap-1.5 transition hover:text-brand-highlight"
            >
              <User size={18} />
              <span>{t('header.signIn')}</span>
            </Link>
          )}

          <NotificationBell />
          <Link
            to="/cart"
            aria-label={t('header.cartAria')}
            className="relative flex items-center transition hover:text-brand-highlight"
          >
            <ShoppingCart size={20} />
            {cart.itemCount > 0 && (
              <span className="absolute -right-2.5 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-highlight px-1 text-[11px] font-extrabold text-brand-secondary">
                {cart.itemCount}
              </span>
            )}
          </Link>
        </nav>

        <form
          onSubmit={handleSearch}
          className="order-3 flex w-full overflow-hidden rounded-md bg-white md:order-2 md:max-w-xl md:flex-1"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('header.searchPlaceholder')}
            className="w-full px-3.5 py-2 text-sm text-gray-800 outline-none sm:px-4"
          />
          <button
            type="submit"
            aria-label={t('header.searchAria')}
            className="cursor-pointer bg-brand-light px-4 text-brand-primary transition hover:bg-blue-100"
          >
            <Search size={18} />
          </button>
        </form>
      </div>
    </header>
  );
}