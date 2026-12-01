import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { requireAuth, requireRole } from '../middlewares/auth';

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireRole('ADMIN'));

adminRoutes.get('/overview', adminController.overview);
adminRoutes.get('/users', adminController.listUsers);
adminRoutes.patch('/users/:id/role', adminController.updateUserRole);
adminRoutes.get('/orders', adminController.listOrders);
adminRoutes.patch('/orders/:id/status', adminController.updateOrderStatus);