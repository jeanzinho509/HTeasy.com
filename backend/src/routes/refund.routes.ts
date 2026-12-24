import { Router } from 'express';
import { refundController } from '../controllers/refund.controller';
import { requireAuth } from '../middlewares/auth';

export const refundRoutes = Router();

refundRoutes.use(requireAuth);

refundRoutes.post('/', refundController.request);
refundRoutes.get('/mine', refundController.listMine);
