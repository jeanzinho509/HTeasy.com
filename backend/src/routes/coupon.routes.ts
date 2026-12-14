import { Router } from 'express';
import { couponController } from '../controllers/coupon.controller';
import { requireAuth, requireRole } from '../middlewares/auth';

export const couponRoutes = Router();

couponRoutes.get('/active', couponController.listActive);
couponRoutes.post('/validate', requireAuth, couponController.validate);

couponRoutes.get(
  '/admin',
  requireAuth,
  requireRole('ADMIN'),
  couponController.listAdmin
);
couponRoutes.post(
  '/admin',
  requireAuth,
  requireRole('ADMIN'),
  couponController.create
);
couponRoutes.patch(
  '/admin/:id/toggle',
  requireAuth,
  requireRole('ADMIN'),
  couponController.toggle
);
couponRoutes.post(
  '/admin/broadcast',
  requireAuth,
  requireRole('ADMIN'),
  couponController.broadcast
);