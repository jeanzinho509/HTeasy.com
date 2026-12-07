import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import { api } from '../lib/api';
import type { Category, Product } from '../types';
import { ProductCard } from '../components/products/ProductCard';
import { translateCategory } from '../lib/translateCategory';

interface ProductsResponse {
  products: Product[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function CatalogPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Number(searchParams.get('page')) || 1;

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ categories: Category[] }>('/categories')
      .then((res) => setCategories(res.data.categories))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .get<ProductsResponse>('/products', {
        params: {
          q: q || undefined,
          category: category || undefined,
          sort,
          page,
          limit: 12,
        },
      })
      .then((res) => {
        if (cancelled) return;
        setProducts(res.data.products);
        setPagination({
          page: res.data.pagination.page,
          total: res.data.pagination.total,
          totalPages: Math.max(1, res.data.pagination.totalPages),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setError(t('catalog.error'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [q, category, sort, page, t]);

  function updateFilter(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (!value) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    });
    if (!('page' in updates)) {
      next.delete('page');
    }
    setSearchParams(next);
  }

  function clearFilters() {
    setSearchParams({});
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-col justify-between gap-4 border-b border-gray-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('catalog.title')}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {q
              ? `${t('catalog.searchFor', { query: q })} — ${t('catalog.resultsCount', { count: pagination.total })}`
              : t('catalog.resultsCount', { count: pagination.total })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <SlidersHorizontal size={16} className="text-gray-500" />
          <label htmlFor="sort" className="text-sm text-gray-600">
            {t('catalog.sortLabel')}:
          </label>
          <select
            id="sort"
            value={sort}
            onChange={(e) => updateFilter({ sort: e.target.value })}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 outline-none focus:border-brand-primary"
          >
            <option value="newest">{t('catalog.sortNewest')}</option>
            <option value="price_asc">{t('catalog.sortPriceAsc')}</option>
            <option value="price_desc">{t('catalog.sortPriceDesc')}</option>
          </select>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        <button
          type="button"
          onClick={() => updateFilter({ category: null })}
          className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition ${
            !category
              ? 'bg-brand-primary text-white'
              : 'border border-gray-300 bg-white text-gray-700 hover:border-brand-primary'
          }`}
        >
          {t('catalog.allCategories')}
        </button>

        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => updateFilter({ category: cat.slug })}
            className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition ${
              category === cat.slug
                ? 'bg-brand-primary text-white'
                : 'border border-gray-300 bg-white text-gray-700 hover:border-brand-primary'
            }`}
          >
            {translateCategory(cat, t)}
          </button>
        ))}

        {(q || category) && (
          <button
            type="button"
            onClick={clearFilters}
            className="ml-auto cursor-pointer text-sm font-medium text-brand-primary hover:underline"
          >
            {t('catalog.clearFilters')}
          </button>
        )}
      </div>

      <div className="mt-8">
        {loading ? (
          <p className="py-12 text-center text-gray-500">{t('catalog.loading')}</p>
        ) : error ? (
          <div className="rounded-lg bg-red-50 p-6 text-center text-red-700">{error}</div>
        ) : products.length === 0 ? (
          <div className="rounded-lg border border-gray-200 bg-white p-10 text-center">
            <h2 className="text-lg font-semibold text-gray-800">{t('catalog.emptyTitle')}</h2>
            <p className="mt-1 text-sm text-gray-500">{t('catalog.emptyDesc')}</p>
            {(q || category) && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 cursor-pointer rounded-md bg-brand-primary px-4 py-2 text-sm font-semibold text-white hover:bg-brand-secondary"
              >
                {t('catalog.clearFilters')}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            {pagination.totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-4">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => updateFilter({ page: String(pagination.page - 1) })}
                  className="cursor-pointer rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t('catalog.previous')}
                </button>
                <span className="text-sm text-gray-600">
                  {t('catalog.pageOf', {
                    page: pagination.page,
                    total: pagination.totalPages,
                  })}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => updateFilter({ page: String(pagination.page + 1) })}
                  className="cursor-pointer rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t('catalog.next')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}