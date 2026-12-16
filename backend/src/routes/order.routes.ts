import { Router } from 'express';
import { orderController } from '../controllers/order.controller';
import { requireAuth } from '../middlewares/auth';

export const orderRoutes = Router();

orderRoutes.use(requireAuth);

orderRoutes.get('/', orderController.list);
orderRoutes.get('/:id', orderController.show);
orderRoutes.post('/', orderController.create);
orderRoutes.post('/:id/confirm-receipt', orderController.confirmReceipt);