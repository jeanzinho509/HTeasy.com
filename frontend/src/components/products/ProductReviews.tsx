import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  BadgeCheck,
  CheckCircle2,
  Star,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../../lib/mediaVariants';
import { useAuth } from '../../contexts/AuthContext';
import type {
  ProductReview,
  ReviewsResponse,
  ReviewsSummary,
} from '../../types';

interface ProductReviewsProps {
  productId: string;
  sellerId: string;
  onSummaryChange?: (summary: ReviewsSummary) => void;
}

const EMPTY_SUMMARY: ReviewsSummary = {
  averageRating: 0,
  reviewCount: 0,
  distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
};

function StarRow({ rating, size = 16 }: { rating: number; size?: number }) {
  return (
    <div className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          className={
            star <= Math.round(rating)
              ? 'fill-amber-400 text-amber-400'
              : 'text-gray-300'
          }
        />
      ))}
    </div>
  );
}

export function ProductReviews({
  productId,
  sellerId,
  onSummaryChange,
}: ProductReviewsProps) {
  const { t } = useTranslation();
  const { user } = useAuth();

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [summary, setSummary] = useState<ReviewsSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);

  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<ReviewsResponse>(
        `/products/${productId}/reviews`
      );
      setReviews(data.reviews);
      setSummary(data.summary);
      onSummaryChange?.(data.summary);

      if (user) {
        const own = data.reviews.find((r) => r.userId === user.id);
        if (own) {
          setRating(own.rating);
          setComment(own.comment || '');
        }
      }
    } catch {
      setReviews([]);
      setSummary(EMPTY_SUMMARY);
    } finally {
      setLoading(false);
    }
  }, [productId, user, onSummaryChange]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const isOwnProduct = Boolean(user && user.id === sellerId);
  const existingUserReview = user
    ? reviews.find((r) => r.userId === user.id)
    : undefined;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      await api.post(`/products/${productId}/reviews`, {
        rating,
        comment: comment.trim() || undefined,
      });
      setNotice(t('reviews.savedNotice'));
      await loadReviews();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setError(
          code
            ? t(`reviews.errors.${code}`, t('reviews.errors.GENERIC'))
            : t('reviews.errors.GENERIC')
        );
      } else {
        setError(t('reviews.errors.GENERIC'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(reviewId: string) {
    if (!window.confirm(t('reviews.confirmDelete'))) return;
    setError(null);
    setNotice(null);
    setDeletingId(reviewId);

    try {
      await api.delete(`/products/${productId}/reviews/${reviewId}`);
      setNotice(t('reviews.deletedNotice'));
      setRating(5);
      setComment('');
      await loadReviews();
    } catch {
      setError(t('reviews.errors.GENERIC'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      id="reviews"
      className="mt-8 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6 lg:p-8"
    >
      <div className="border-b border-gray-100 pb-4">
        <h2 className="text-xl font-bold text-gray-900">
          {t('reviews.title')}
        </h2>
        <p className="mt-1 text-sm text-gray-500">{t('reviews.subtitle')}</p>
      </div>

      {/* Resumo + Distribuição */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-gray-100 bg-gray-50 p-5 lg:col-span-4">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-black text-gray-900">
              {summary.reviewCount > 0 ? summary.averageRating.toFixed(1) : '-'}
            </span>
            {summary.reviewCount > 0 && (
              <span className="text-sm text-gray-500">
                {t('reviews.averageOutOf', {
                  rating: summary.averageRating.toFixed(1),
                })}
              </span>
            )}
          </div>

          <div className="mt-2">
            <StarRow rating={summary.averageRating} size={20} />
          </div>

          <p className="mt-1.5 text-xs font-medium text-gray-500">
            {t('reviews.count', { count: summary.reviewCount })}
          </p>

          <div className="mt-4 space-y-1.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = summary.distribution[star] ?? 0;
              const pct =
                summary.reviewCount > 0
                  ? Math.round((count / summary.reviewCount) * 100)
                  : 0;

              return (
                <div key={star} className="flex items-center gap-2 text-xs">
                  <span className="inline-flex w-9 items-center gap-1 font-semibold text-gray-700">
                    <span>{star}</span>
                    <Star
                      size={11}
                      className="fill-amber-400 text-amber-400"
                      aria-hidden="true"
                    />
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-sm bg-gray-200">
                    <div
                      className="h-full rounded-sm bg-amber-400 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-7 text-right text-gray-500">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Formulário de avaliação */}
        <div className="lg:col-span-8">
          {notice && (
            <div className="mb-4 flex items-center gap-2 rounded-lg bg-green-50 p-3.5 text-sm font-medium text-green-800">
              <CheckCircle2 size={17} className="shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg bg-red-50 p-3.5 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {!user ? (
            <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50/70 p-6 text-center">
              <p className="text-sm text-gray-600">
                {t('reviews.loginToReview')}
              </p>
              <Link
                to="/login"
                className="mt-3 inline-block rounded-lg bg-brand-primary px-5 py-2 text-xs font-bold text-white transition hover:bg-brand-secondary"
              >
                {t('header.signIn')}
              </Link>
            </div>
          ) : isOwnProduct ? (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-5 text-sm text-gray-600">
              {t('reviews.ownProductNotice')}
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="rounded-lg border border-gray-200 bg-white p-5"
            >
              <h3 className="text-base font-bold text-gray-900">
                {existingUserReview
                  ? t('reviews.editTitle')
                  : t('reviews.writeTitle')}
              </h3>

              <div className="mt-3">
                <span className="block text-xs font-semibold text-gray-700">
                  {t('reviews.ratingLabel')}
                </span>
                <div className="mt-1.5 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const filled = star <= (hoverRating || rating);
                    return (
                      <button
                        key={star}
                        type="button"
                        aria-label={t('reviews.starAria', { count: star })}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setRating(star)}
                        className="cursor-pointer rounded-md p-0.5 transition hover:bg-gray-100"
                      >
                        <Star
                          size={24}
                          className={
                            filled
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-gray-300'
                          }
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4">
                <label
                  htmlFor="review-comment"
                  className="block text-xs font-semibold text-gray-700"
                >
                  {t('reviews.commentLabel')}
                </label>
                <textarea
                  id="review-comment"
                  rows={3}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t('reviews.commentPlaceholder')}
                  className="mt-1.5 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="cursor-pointer rounded-lg bg-brand-primary px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:opacity-60"
                >
                  {submitting
                    ? t('reviews.submitting')
                    : existingUserReview
                      ? t('reviews.updateButton')
                      : t('reviews.submitButton')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Lista de avaliações */}
      <div className="mt-8 border-t border-gray-100 pt-6">
        {loading ? (
          <p className="text-center text-sm text-gray-500">
            {t('product.loading')}
          </p>
        ) : reviews.length === 0 ? (
          <div className="rounded-lg bg-gray-50 p-6 text-center">
            <p className="text-sm font-semibold text-gray-700">
              {t('reviews.noReviewsYet')}
            </p>
            <p className="mt-1 text-xs text-gray-500">{t('reviews.beFirst')}</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {reviews.map((review) => {
              const authorName = review.user.preferredName || review.user.name;
              const canDelete =
                user && (user.id === review.userId || user.role === 'ADMIN');

              return (
                <article key={review.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-light text-brand-primary">
                        {review.user.avatarUrl ? (
                          <img
                            src={getMediaVariantUrl(review.user.avatarUrl, 'thumb')}
                            alt={authorName}
                            loading="lazy"
                            decoding="async"
                            onError={(e) =>
                              applyMediaVariantFallback(e, review.user.avatarUrl)
                            }
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <UserIcon size={18} />
                        )}
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-gray-900">
                            {authorName}
                          </span>
                          {review.verifiedPurchase && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                              <BadgeCheck size={12} />
                              {t('reviews.verifiedPurchase')}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2">
                          <StarRow rating={review.rating} size={14} />
                          <span className="text-xs text-gray-400">
                            {new Date(review.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === review.id}
                        onClick={() => handleDelete(review.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={13} />
                        {t('reviews.deleteButton')}
                      </button>
                    )}
                  </div>

                  {review.comment && (
                    <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-gray-700">
                      {review.comment}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}