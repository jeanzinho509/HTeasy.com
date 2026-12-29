import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Package, Star } from 'lucide-react';
import type { Product } from '../../types';
import { translateCategory } from '../../lib/translateCategory';
import { PriceDisplay } from '../common/PriceDisplay';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../../lib/mediaVariants';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { t } = useTranslation();
  const coverImage = product.images[0]?.url;
  const listImageUrl = getMediaVariantUrl(coverImage, 'list');

  return (
    <Link
      to={`/product/${product.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm transition hover:border-brand-primary hover:shadow-md"
    >
      <div className="flex aspect-square items-center justify-center overflow-hidden bg-gray-100">
        {coverImage ? (
          <img
            src={listImageUrl}
            alt={product.title}
            loading="lazy"
            decoding="async"
            onError={(e) => applyMediaVariantFallback(e, coverImage)}
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 text-gray-400">
            <Package size={32} />
            <span className="text-xs">{t('product.noImage')}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <span className="text-xs font-medium text-brand-primary">
          {translateCategory(product.category, t)}
        </span>

        <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-gray-800 group-hover:text-brand-primary">
          {product.title}
        </h3>

        {(product.reviewCount ?? 0) > 0 && (
          <div className="mt-1.5 flex items-center gap-1 text-xs text-gray-600">
            <Star size={13} className="fill-amber-400 text-amber-400" />
            <span className="font-bold text-gray-800">
              {(product.ratingAverage ?? 0).toFixed(1)}
            </span>
            <span className="text-gray-400">({product.reviewCount})</span>
          </div>
        )}

        <div className="mt-auto pt-3">
          <PriceDisplay priceCents={product.priceCents} size="md" />
          <p
            className={`mt-1 text-xs font-medium ${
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