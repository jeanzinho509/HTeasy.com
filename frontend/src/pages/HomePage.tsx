import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Truck, CreditCard, Tag } from 'lucide-react';
import { api } from '../lib/api';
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
  { icon: Tag, titleKey: 'offersTitle', descKey: 'offersDesc' },
  { icon: ShieldCheck, titleKey: 'guaranteeTitle', descKey: 'guaranteeDesc' },
];

export function HomePage() {
  const { t } = useTranslation();
  const [latestProducts, setLatestProducts] = useState<Product[]>([]);

  useEffect(() => {
    api
      .get<{ products: Product[] }>('/products', { params: { limit: 4 } })
      .then((res) => setLatestProducts(res.data.products))
      .catch(() => setLatestProducts([]));
  }, []);

  return (
    <div className="space-y-10 pb-12">
      <section className="bg-gradient-to-r from-brand-primary to-brand-secondary py-10 sm:py-14 text-white">
        <div className="mx-auto max-w-6xl px-4">
          <h1 className="text-3xl font-black tracking-tight sm:text-5xl">
            {t('home.heroTitle')}
          </h1>
          <p className="mt-2 text-lg text-blue-100">
            {t('home.heroSubtitle')}
          </p>
          <Link
            to="/catalog"
            className="mt-6 inline-block rounded-md bg-brand-highlight px-6 py-3 font-bold text-brand-secondary transition hover:brightness-95"
          >
            {t('home.exploreOffers')}
          </Link>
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
                <h2 className="font-semibold text-gray-800">{t(`home.highlights.${titleKey}`)}</h2>
                <p className="text-sm text-gray-500">{t(`home.highlights.${descKey}`)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4">
        <h2 className="mb-4 text-xl font-bold text-gray-800">{t('home.popularCategories')}</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {CATEGORIES.map((category) => (
            <Link
              key={category.slug}
              to={`/catalog?category=${category.slug}`}
              className="rounded-lg border border-gray-200 bg-white p-6 text-center font-semibold text-gray-700 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent hover:text-brand-primary"
            >
              {t(`home.categories.${category.key}`)}
            </Link>
          ))}
        </div>
      </section>

      {latestProducts.length > 0 && (
        <section className="mx-auto max-w-6xl px-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-800">{t('home.latestProducts')}</h2>
            <Link to="/catalog" className="text-sm font-semibold text-brand-primary hover:underline">
              {t('home.viewAll')}
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {latestProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}