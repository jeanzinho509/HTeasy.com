import { Router } from 'express';
import { sellerApplicationController } from '../controllers/sellerApplication.controller';
import {
  requireAuth,
  requireMfaForPrivileged,
  requireRole,
  requireVerifiedEmail,
} from '../middlewares/auth';

export const sellerApplicationRoutes = Router();

sellerApplicationRoutes.get('/me', requireAuth, sellerApplicationController.me);
sellerApplicationRoutes.post(
  '/',
  requireAuth,
  requireVerifiedEmail,
  sellerApplicationController.submit
);

sellerApplicationRoutes.get(
  '/admin',
  requireAuth,
  requireRole('ADMIN'),
  requireVerifiedEmail,
  requireMfaForPrivileged,
  sellerApplicationController.listAdmin
);

sellerApplicationRoutes.patch(
  '/admin/:id/review',
  requireAuth,
  requireRole('ADMIN'),
  requireVerifiedEmail,
  requireMfaForPrivileged,
  sellerApplicationController.review
);