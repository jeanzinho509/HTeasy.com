import { Router } from 'express';
import { requireAuth } from '../middlewares/auth';
import { unsubscribeLimiter } from '../middlewares/rateLimiter';
import { notificationController } from '../controllers/notification.controller';

export const notificationRoutes = Router();

// Rotas públicas de descadastro (sem exigir login, protegidas por rate limit e token único)
notificationRoutes.get(
  '/unsubscribe/verify',
  unsubscribeLimiter,
  notificationController.verifyUnsubscribe
);
notificationRoutes.post(
  '/unsubscribe',
  unsubscribeLimiter,
  notificationController.unsubscribe
);

notificationRoutes.use(requireAuth);

notificationRoutes.get('/', notificationController.list);
notificationRoutes.patch('/read-all', notificationController.markAllRead);
notificationRoutes.patch('/:id/read', notificationController.markRead);
notificationRoutes.post('/push-token', notificationController.registerPushToken);