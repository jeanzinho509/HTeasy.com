import { Router } from 'express';
import { sellerController } from '../controllers/seller.controller';
import {
  requireAuth,
  requireMfaForPrivileged,
  requireRole,
  requireVerifiedEmail,
} from '../middlewares/auth';

export const sellerRoutes = Router();

sellerRoutes.use(
  requireAuth,
  requireRole('SELLER', 'ADMIN'),
  requireVerifiedEmail,
  requireMfaForPrivileged
);

sellerRoutes.get('/stats', sellerController.stats);
sellerRoutes.get('/wallet', sellerController.wallet);
sellerRoutes.get('/escrow', sellerController.listEscrow);
sellerRoutes.post('/payout-accounts', sellerController.createPayoutAccount);
sellerRoutes.get('/withdrawals', sellerController.listWithdrawals);
sellerRoutes.post('/withdrawals', sellerController.requestWithdrawal);
sellerRoutes.get('/products', sellerController.listProducts);
sellerRoutes.get('/orders', sellerController.listOrders);
sellerRoutes.patch('/orders/:id/status', sellerController.updateOrderStatus);
sellerRoutes.patch('/orders/:id/shipment', sellerController.updateShipment);
sellerRoutes.post('/orders/:id/verify-pickup', sellerController.verifyPickup);