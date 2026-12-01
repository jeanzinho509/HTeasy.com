import { Router } from 'express';
import { categoryController } from '../controllers/category.controller';
import { requireAuth, requireRole } from '../middlewares/auth';

export const categoryRoutes = Router();

categoryRoutes.get('/', categoryController.list);
categoryRoutes.post('/', requireAuth, requireRole('ADMIN'), categoryController.create);