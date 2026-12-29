import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  ArrowLeft,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Product, ReviewsSummary } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { translateCategory } from '../lib/translateCategory';
import { PriceDisplay } from '../components/common/PriceDisplay';
import {Star} from "lucide-react";
import { ProductReviews } from '../components/products/ProductReviews';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../lib/mediaVariants';


export function ProductDetailPage() {
  const { t } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { addItem } = useCart();
  const navigate = useNavigate();

  const [product, setProduct] = useState<Product | null>(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    setSelectedImage(0);
    setQuantity(1);
    setAddedSuccess(false);
    setCartError(null);

    api
      .get<{ product: Product }>(`/products/${slug}`)
      .then((res) => {
        if (!cancelled) setProduct(res.data.product);
      })
      .catch(() => {
        if (!cancelled) setProduct(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  async function handleAddToCart() {
    if (!product) return;

    if (!user) {
      navigate('/login');
      return;
    }

    setAdding(true);
    setCartError(null);
    setAddedSuccess(false);

    try {
      await addItem(product.id, quantity);
      setAddedSuccess(true);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setCartError(
          code ? t(`cart.errors.${code}`, t('cart.errors.GENERIC')) : t('cart.errors.GENERIC')
        );
      } else {
        setCartError(t('cart.errors.GENERIC'));
      }
    } finally {
      setAdding(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-gray-500">
        {t('product.loading')}
      </div>
    );
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center">
        <p className="text-lg font-semibold text-gray-800">{t('product.notFound')}</p>
        <Link
          to="/catalog"
          className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-primary hover:underline"
        >
          <ArrowLeft size={16} />
          {t('product.backToCatalog')}
        </Link>
      </div>
    );
  }

  const activeImageUrl = product.images[selectedImage]?.url;
  const maxQuantity = Math.max(1, product.stock);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <nav className="mb-4 flex flex-wrap items-center gap-2 text-xs text-gray-500 sm:text-sm">
        <Link to="/" className="hover:text-brand-primary">
          {t('product.home')}
        </Link>
        <span>/</span>
        <Link to="/catalog" className="hover:text-brand-primary">
          {t('header.catalog')}
        </Link>
        <span>/</span>
        <Link
          to={`/catalog?category=${product.category.slug}`}
          className="hover:text-brand-primary"
        >
          {translateCategory(product.category, t)}
        </Link>
        <span>/</span>
        <span className="truncate font-medium text-gray-800">{product.title}</span>
      </nav>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-12 lg:gap-8 lg:p-8">
          {/* Galeria */}
          <div className="flex flex-col-reverse gap-3 md:flex-row lg:col-span-7">
            {product.images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1 md:w-20 md:flex-col md:overflow-visible md:pb-0">
                {product.images.map((image, index) => (
                  <button
                    key={image.id}
                    type="button"
                    onClick={() => setSelectedImage(index)}
                    className={`flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border-2 bg-white p-1 transition ${
                      selectedImage === index
                        ? 'border-brand-primary'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <img
                      src={getMediaVariantUrl(image.url, 'thumb')}
                      alt={`${product.title} ${index + 1}`}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => applyMediaVariantFallback(e, image.url)}
                      className="max-h-full max-w-full object-contain"
                    />
                  </button>
                ))}
              </div>
            )}

            <div className="flex h-72 flex-1 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-gray-50 p-4 sm:h-96 lg:h-105">
              {activeImageUrl ? (
                <img
                  src={getMediaVariantUrl(activeImageUrl, 'detail')}
                  alt={product.title}
                  decoding="async"
                  onError={(e) => applyMediaVariantFallback(e, activeImageUrl)}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-gray-400">
                  <Package size={48} />
                  <span className="text-sm">{t('product.noImage')}</span>
                </div>
              )}
            </div>
          </div>

          {/* Caixa de compra */}
          <div className="flex flex-col justify-between rounded-lg border border-gray-200 bg-white p-5 lg:col-span-5">
            <div>
              <Link
                to={`/catalog?category=${product.category.slug}`}
                className="inline-block rounded-md bg-brand-light px-3 py-1 text-xs font-semibold text-brand-primary hover:bg-blue-100"
              >
                {product.category.name}
              </Link>

              <h1 className="mt-3 text-xl font-bold leading-snug text-gray-900 sm:text-2xl">
                {product.title}
              </h1>

              {(product.reviewCount ?? 0) > 0 && (
                <a
                  href="#reviews"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 hover:text-brand-primary"
                >
                  <Star size={15} className="fill-amber-400 text-amber-400" />
                  <span>{(product.ratingAverage ?? 0).toFixed(1)}</span>
                  <span className="text-gray-400">
                    ({t('reviews.count', { count: product.reviewCount })})
                  </span>
                </a>
              )}

              <PriceDisplay priceCents={product.priceCents} size="lg" />

              <p
                className={`mt-2 text-sm font-semibold ${
                  product.stock > 0 ? 'text-green-600' : 'text-red-600'
                }`}
              >
                {product.stock > 0
                  ? t('product.inStock', { count: product.stock })
                  : t('product.outOfStock')}
              </p>

              {product.stock > 0 && (
                <div className="mt-5 flex items-center gap-3">
                  <span className="text-sm font-medium text-gray-700">
                    {t('product.quantity')}:
                  </span>
                  <div className="inline-flex items-center rounded-md border border-gray-300">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      className="cursor-pointer px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="min-w-10 text-center text-sm font-semibold text-gray-900">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                      disabled={quantity >= maxQuantity}
                      className="cursor-pointer px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-6">
                <button
                  type="button"
                  disabled={product.stock === 0 || adding}
                  onClick={handleAddToCart}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-primary px-6 py-3 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-50 sm:text-base"
                >
                  <ShoppingCart size={20} />
                  {adding ? t('product.addingToCart') : t('product.addToCart')}
                </button>

                {addedSuccess && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-md bg-green-50 p-3 text-xs font-medium text-green-800 sm:text-sm">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 size={16} className="shrink-0" />
                      {t('product.addedToCart')}
                    </span>
                    <Link
                      to="/cart"
                      className="shrink-0 font-bold text-brand-primary underline"
                    >
                      {t('product.viewCart')}
                    </Link>
                  </div>
                )}

                {cartError && (
                  <p className="mt-3 rounded-md bg-red-50 p-3 text-xs font-medium text-red-700 sm:text-sm">
                    {cartError}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 space-y-2.5 border-t border-gray-100 pt-5 text-xs text-gray-600 sm:text-sm">
              <div className="flex items-center gap-2">
                <Store size={16} className="shrink-0 text-brand-primary" />
                <span>
                  {t('product.soldBy')}:{' '}
                  <strong className="text-gray-800">{product.seller.name}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Truck size={16} className="shrink-0 text-brand-primary" />
                <span>{t('product.shippingPerk')}</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="shrink-0 text-brand-primary" />
                <span>{t('product.guaranteePerk')}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Descrição completa */}
        <div className="border-t border-gray-200 bg-gray-50/50 p-4 sm:p-6 lg:p-8">
          <h2 className="text-lg font-bold text-gray-900">{t('product.description')}</h2>
          <p className="mt-3 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-gray-700 sm:text-base">
            {product.description}
          </p>
        </div>
      </div>
      <ProductReviews
        productId={product.id}
        sellerId={product.seller.id}
        onSummaryChange={(summary: ReviewsSummary) =>
          setProduct((prev) =>
            prev
              ? {
                  ...prev,
                  ratingAverage: summary.averageRating,
                  reviewCount: summary.reviewCount,
                }
              : prev
          )
        }
      />
    </div>
  );
}