import { Router } from 'express';
import { paymentController } from '../controllers/payment.controller';
import { requireAuth } from '../middlewares/auth';

export const paymentRoutes = Router();

paymentRoutes.get('/methods', paymentController.methods);
paymentRoutes.get('/:orderId/status', requireAuth, paymentController.status);
paymentRoutes.post('/webhook/simulated', paymentController.simulatedWebhook);
paymentRoutes.post('/:orderId/simulate', requireAuth, paymentController.simulate);