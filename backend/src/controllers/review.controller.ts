import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { reviewService } from '../services/review.service';

const reviewMediaItemSchema = z.object({
  url: z.string().url('URL medya a pa valid.'),
  mediaType: z.enum(['IMAGE', 'VIDEO']).default('IMAGE'),
});

const upsertReviewSchema = z.object({
  rating: z
    .number()
    .int('Nòt la dwe yon chif ant 1 ak 5.')
    .min(1, 'Nòt la dwe omwen 1 etwal.')
    .max(5, 'Nòt la pa ka depase 5 etwal.'),
  comment: z
    .string()
    .trim()
    .max(1000, 'Kòmantè a twò long (maks 1000 karaktè).')
    .optional(),
  media: z.array(reviewMediaItemSchema).max(4).optional(),
});

export const reviewController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const productId = String(req.params.productId);
      const data = await reviewService.listByProduct(productId);
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  },

  async upsert(req: Request, res: Response, next: NextFunction) {
    try {
      const productId = String(req.params.productId);
      const input = upsertReviewSchema.parse(req.body);
      const review = await reviewService.upsert(productId, req.user!.id, input);
      return res.status(201).json({ review });
    } catch (err) {
      return next(err);
    }
  },

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const productId = String(req.params.productId);
      const reviewId = String(req.params.reviewId);
      await reviewService.remove(productId, reviewId, req.user!);
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  },
};