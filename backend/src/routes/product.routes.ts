import { Router } from 'express';
import { productController } from '../controllers/product.controller';
import { requireAuth, requireRole } from '../middlewares/auth';

export const productRoutes = Router();

productRoutes.get('/', productController.list);
productRoutes.get('/:idOrSlug', productController.show);
productRoutes.post('/', requireAuth, requireRole('SELLER', 'ADMIN'), productController.create);
productRoutes.patch('/:id', requireAuth, requireRole('SELLER', 'ADMIN'), productController.update);
productRoutes.delete('/:id', requireAuth, requireRole('SELLER', 'ADMIN'), productController.remove);