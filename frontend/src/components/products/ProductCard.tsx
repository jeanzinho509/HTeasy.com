import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Package } from 'lucide-react';
import type { Product } from '../../types';
import { formatPrice } from '../../lib/formatPrice';
import { translateCategory } from '../../lib/translateCategory';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { t } = useTranslation();
  const coverImage = product.images[0]?.url;

  return (
    <Link
      to={`/product/${product.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md"
    >
      <div className="flex h-40 w-full items-center justify-center border-b border-gray-100 bg-white p-3 sm:h-48 sm:p-4">
        {coverImage ? (
          <img
            src={coverImage}
            alt={product.title}
            className="max-h-full max-w-full object-contain transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 text-gray-400">
            <Package size={32} />
            <span className="text-xs">{t('product.noImage')}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <span className="text-[11px] font-medium text-brand-primary sm:text-xs">
          {translateCategory(product.category, t)}
        </span>

        <h3 className="mt-1 line-clamp-2 text-xs font-semibold text-gray-800 group-hover:text-brand-primary sm:text-sm">
          {product.title}
        </h3>

        <div className="mt-auto pt-2.5 sm:pt-3">
          <p className="text-base font-bold text-gray-900 sm:text-lg">
            {formatPrice(product.priceCents)}
          </p>
          <p
            className={`mt-1 text-[11px] font-medium sm:text-xs ${
              product.stock > 0 ? 'text-green-600' : 'text-red-600'
            }`}
          >
            {product.stock > 0
              ? t('product.inStock', { count: product.stock })
              : t('product.outOfStock')}
          </p>
        </div>
      </div>
    </Link>
  );
}