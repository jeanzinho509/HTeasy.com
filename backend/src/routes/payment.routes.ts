import { Router } from 'express';
import { paymentController } from '../controllers/payment.controller';
import { requireAuth } from '../middlewares/auth';

export const paymentRoutes = Router();

paymentRoutes.post('/webhook/simulated', paymentController.simulatedWebhook);
paymentRoutes.post('/:orderId/simulate', requireAuth, paymentController.simulate);