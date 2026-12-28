import { Router } from 'express';
import { productController } from '../controllers/product.controller';
import { reviewController } from '../controllers/review.controller';
import {
  requireAuth,
  requireMfaForPrivileged,
  requireRole,
  requireVerifiedEmail,
} from '../middlewares/auth';
import { catalogAntiScrapingLimiter } from '../middlewares/rateLimiter';

export const productRoutes = Router();

productRoutes.get('/', catalogAntiScrapingLimiter, productController.list);
productRoutes.get('/:productId/reviews', reviewController.list);
productRoutes.post('/:productId/reviews', requireAuth, reviewController.upsert);
productRoutes.delete(
  '/:productId/reviews/:reviewId',
  requireAuth,
  reviewController.remove
);
productRoutes.get('/:idOrSlug', productController.show);
productRoutes.post(
  '/',
  requireAuth,
  requireRole('SELLER', 'ADMIN'),
  requireVerifiedEmail,
  requireMfaForPrivileged,
  productController.create
);
productRoutes.patch(
  '/:id',
  requireAuth,
  requireRole('SELLER', 'ADMIN'),
  requireVerifiedEmail,
  requireMfaForPrivileged,
  productController.update
);
productRoutes.delete(
  '/:id',
  requireAuth,
  requireRole('SELLER', 'ADMIN'),
  requireVerifiedEmail,
  requireMfaForPrivileged,
  productController.remove
);