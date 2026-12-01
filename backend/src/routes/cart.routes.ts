import { Router } from 'express';
import { cartController } from '../controllers/cart.controller';
import { requireAuth } from '../middlewares/auth';

export const cartRoutes = Router();

cartRoutes.use(requireAuth);

cartRoutes.get('/', cartController.show);
cartRoutes.post('/items', cartController.addItem);
cartRoutes.patch('/items/:itemId', cartController.updateItem);
cartRoutes.delete('/items/:itemId', cartController.removeItem);
cartRoutes.delete('/', cartController.clear);