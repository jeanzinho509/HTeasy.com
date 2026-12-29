import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import {
  requireAuth,
  requireMfaForPrivileged,
  requireRole,
  requireVerifiedEmail,
} from '../middlewares/auth';
import { accountActionLimiter } from '../middlewares/rateLimiter';

export const adminRoutes = Router();

adminRoutes.use(
  requireAuth,
  requireRole('ADMIN'),
  requireVerifiedEmail,
  requireMfaForPrivileged
);

adminRoutes.get('/overview', adminController.overview);
adminRoutes.get('/users', adminController.listUsers);
adminRoutes.patch('/users/:id/role', adminController.updateUserRole);
adminRoutes.get('/orders', adminController.listOrders);
adminRoutes.patch('/orders/:id/status', adminController.updateOrderStatus);
adminRoutes.get('/refunds', adminController.listRefunds);
adminRoutes.patch('/refunds/:id/review', adminController.reviewRefund);
adminRoutes.get('/withdrawals', adminController.listWithdrawals);
adminRoutes.patch('/withdrawals/:id/review', adminController.reviewWithdrawal);
adminRoutes.get('/email-usage', adminController.emailUsage);

// Bloco 6: Trilha de Auditoria e Exportação Segura
adminRoutes.get('/audit-logs', adminController.listAuditLogs);
adminRoutes.get('/exports', accountActionLimiter, adminController.listExports);
adminRoutes.post('/exports', accountActionLimiter, adminController.createExport);
adminRoutes.get(
  '/exports/:id/download',
  accountActionLimiter,
  adminController.downloadExport
);