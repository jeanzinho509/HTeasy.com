import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';

interface UpsertReviewInput {
  rating: number;
  comment?: string;
  media?: Array<{
    url: string;
    mediaType: 'IMAGE' | 'VIDEO';
  }>;
}

export const reviewService = {
  async listByProduct(productId: string) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
    }

    const reviews = await prisma.review.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            preferredName: true,
            avatarUrl: true,
          },
        },
        media: {
          orderBy: { position: 'asc' },
        },
      },
    });

    const userIds = reviews.map((r) => r.userId);
    const verifiedBuyerRows = userIds.length
      ? await prisma.order.findMany({
          where: {
            buyerId: { in: userIds },
            status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] },
            items: { some: { productId } },
          },
          select: { buyerId: true },
          distinct: ['buyerId'],
        })
      : [];

    const verifiedSet = new Set(verifiedBuyerRows.map((row) => row.buyerId));

    const distribution: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let ratingSum = 0;

   const enrichedReviews = reviews.map((review) => {
      ratingSum += review.rating;
      if (distribution[review.rating] !== undefined) {
        distribution[review.rating] += 1;
      }

      return {
        id: review.id,
        productId: review.productId,
        userId: review.userId,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
        updatedAt: review.updatedAt,
        verifiedPurchase: verifiedSet.has(review.userId),
        user: review.user,
        media: review.media,
      };
    });

    const reviewCount = enrichedReviews.length;
    const averageRating =
      reviewCount > 0 ? Number((ratingSum / reviewCount).toFixed(1)) : 0;

    return {
      reviews: enrichedReviews,
      summary: {
        averageRating,
        reviewCount,
        distribution,
      },
    };
  },

  async upsert(productId: string, userId: string, input: UpsertReviewInput) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, sellerId: true },
    });

    if (!product) {
      throw new AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
    }

    if (product.sellerId === userId) {
      throw new AppError(
        'CANNOT_REVIEW_OWN_PRODUCT',
        'Ou pa ka evalye pwòp pwodwi pa ou.',
        403
      );
    }

    const cleanComment = input.comment?.trim() || null;

    const review = await prisma.review.upsert({
      where: {
        productId_userId: { productId, userId },
      },
      create: {
        productId,
        userId,
        rating: input.rating,
        comment: cleanComment,
        media: input.media?.length
         ? {
          create: input.media.map((m, index) => ({
            url: m.url,
            mediaType: m.mediaType,
            position: index,
          })),
          }
         : undefined,
      },
      update: {
        rating: input.rating,
        comment: cleanComment,
        media: input.media
        ? {
            deleteMany: {},
            create: input.media.map((m, index) => ({
              url: m.url,
              mediaType: m.mediaType,
              position: index,
            })),
          }
        : undefined,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            preferredName: true,
            avatarUrl: true,
          },
          media: { orderBy: { position: 'asc' } }
        },
      },
    });

    const verified = await prisma.order.findFirst({
      where: {
        buyerId: userId,
        status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] },
        items: { some: { productId } },
      },
      select: { id: true },
    });

    return {
      ...review,
      verifiedPurchase: Boolean(verified),
    };
  },

  async remove(
    productId: string,
    reviewId: string,
    actor: { id: string; role: Role }
  ) {
    const existing = await prisma.review.findFirst({
      where: { id: reviewId, productId },
    });

    if (!existing) {
      throw new AppError('REVIEW_NOT_FOUND', 'Evalyasyon an pa jwenn.', 404);
    }

    if (existing.userId !== actor.id && actor.role !== 'ADMIN') {
      throw new AppError(
        'FORBIDDEN',
        'Ou pa gen pèmisyon pou efase evalyasyon sa a.',
        403
      );
    }

    await prisma.review.delete({ where: { id: reviewId } });
  },
};