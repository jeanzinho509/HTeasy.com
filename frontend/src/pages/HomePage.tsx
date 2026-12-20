import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Truck, CreditCard, Globe } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Product } from '../types';
import { ProductCard } from '../components/products/ProductCard';

const CATEGORIES = [
  { key: 'electronics', slug: 'electronics' },
  { key: 'fashion', slug: 'fashion' },
  { key: 'home', slug: 'home' },
  { key: 'sports', slug: 'sports' },
];

const HIGHLIGHTS = [
  { icon: Truck, titleKey: 'shippingTitle', descKey: 'shippingDesc' },
  { icon: CreditCard, titleKey: 'paymentTitle', descKey: 'paymentDesc' },
  { icon: Globe, titleKey: 'offersTitle', descKey: 'offersDesc' },
  { icon: ShieldCheck, titleKey: 'guaranteeTitle', descKey: 'guaranteeDesc' },
];

export function HomePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [latestProducts, setLatestProducts] = useState<Product[]>([]);

  const sellTarget = user
    ? user.role === 'SELLER' || user.role === 'ADMIN'
      ? '/seller'
      : '/become-seller'
    : '/register';

  useEffect(() => {
    api
      .get<{ products: Product[] }>('/products', { params: { limit: 4 } })
      .then((res) => setLatestProducts(res.data.products))
      .catch(() => setLatestProducts([]));
  }, []);

  return (
    <div className="space-y-10 pb-12">
      <section className="border-b border-brand-secondary bg-brand-primary py-12 text-white sm:py-16">
        <div className="mx-auto max-w-6xl px-4">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              {t('home.heroTitle')}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-blue-100 sm:text-lg">
              {t('home.heroSubtitle')}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/catalog"
                className="inline-flex items-center justify-center rounded-md bg-brand-highlight px-6 py-3 text-sm font-bold text-brand-secondary transition hover:brightness-95"
              >
                {t('home.exploreOffers')}
              </Link>
              <Link
                to={sellTarget}
                className="inline-flex items-center justify-center rounded-md border border-white/40 bg-brand-secondary/40 px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-secondary"
              >
                {t('home.sellOnHteasy')}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HIGHLIGHTS.map(({ icon: Icon, titleKey, descKey }) => (
            <div
              key={titleKey}
              className="flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
            >
              <Icon className="mt-0.5 shrink-0 text-brand-primary" size={22} />
              <div>
                <h2 className="text-sm font-bold text-gray-900">
                  {t(`home.highlights.${titleKey}`)}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-gray-600">
                  {t(`home.highlights.${descKey}`)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4">
        <h2 className="mb-4 text-xl font-bold text-gray-900">
          {t('home.popularCategories')}
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {CATEGORIES.map((category) => (
            <Link
              key={category.slug}
              to={`/catalog?category=${category.slug}`}
              className="rounded-lg border border-gray-200 bg-white p-5 text-center text-sm font-semibold text-gray-800 shadow-sm transition hover:border-brand-primary hover:text-brand-primary"
            >
              {t(`home.categories.${category.key}`)}
            </Link>
          ))}
        </div>
      </section>

      {latestProducts.length > 0 && (
        <section className="mx-auto max-w-6xl px-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">
              {t('home.latestProducts')}
            </h2>
            <Link
              to="/catalog"
              className="text-sm font-semibold text-brand-primary hover:underline"
            >
              {t('home.viewAll')}
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {latestProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}