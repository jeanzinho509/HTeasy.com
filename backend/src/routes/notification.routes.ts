import { Router } from 'express';
import { requireAuth } from '../middlewares/auth';
import { notificationController } from '../controllers/notification.controller';

export const notificationRoutes = Router();

notificationRoutes.use(requireAuth);

notificationRoutes.get('/', notificationController.list);
notificationRoutes.patch('/read-all', notificationController.markAllRead);
notificationRoutes.patch('/:id/read', notificationController.markRead);
notificationRoutes.post('/push-token', notificationController.registerPushToken);