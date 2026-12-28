import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type { RefundRequestStatus, WithdrawalStatus } from '@prisma/client';
import { adminService } from '../services/admin.service';
import { refundService } from '../services/refund.service';
import { withdrawalService } from '../services/withdrawal.service';
import { getEmailDailyUsageSummary } from '../lib/mailer';

const updateRoleSchema = z.object({
  role: z.enum(['BUYER', 'SELLER', 'ADMIN']),
});

const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});

const reviewRefundSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(500).optional(),
});

const reviewWithdrawalSchema = z.object({
  decision: z.enum(['PROCESSING', 'COMPLETED', 'REJECTED']),
  rejectionReason: z.string().trim().max(500).optional(),
});

const VALID_REFUND_STATUSES = new Set<RefundRequestStatus>([
  'PENDING_ADMIN',
  'AUTO_APPROVED',
  'APPROVED',
  'REJECTED',
]);

const VALID_WITHDRAWAL_STATUSES = new Set<WithdrawalStatus>([
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
]);

export const adminController = {
  async overview(_req: Request, res: Response, next: NextFunction) {
    try {
      const overview = await adminService.getOverview();
      return res.json({ overview });
    } catch (err) {
      return next(err);
    }
  },

  async listUsers(_req: Request, res: Response, next: NextFunction) {
    try {
      const users = await adminService.listUsers();
      return res.json({ users });
    } catch (err) {
      return next(err);
    }
  },

  async updateUserRole(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { role } = updateRoleSchema.parse(req.body);
      const user = await adminService.updateUserRole(id, req.user!.id, role);
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async listOrders(_req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await adminService.listOrders();
      return res.json({ orders });
    } catch (err) {
      return next(err);
    }
  },

  async updateOrderStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { status } = updateOrderStatusSchema.parse(req.body);
      const order = await adminService.updateOrderStatus(id, req.user!.id, status);
      return res.json({ order });
    } catch (err) {
      return next(err);
    }
  },

  async listRefunds(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 20);
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus && VALID_REFUND_STATUSES.has(rawStatus as RefundRequestStatus)
          ? (rawStatus as RefundRequestStatus)
          : undefined;

      const result = await refundService.listAdminRefunds(
        status,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(limit) ? limit : 20
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async reviewRefund(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const parsed = reviewRefundSchema.parse(req.body);
      const refundRequest = await refundService.reviewRefund(
        id,
        req.user!.id,
        parsed
      );
      return res.json({ refundRequest });
    } catch (err) {
      return next(err);
    }
  },

  async listWithdrawals(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 20);
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus &&
        VALID_WITHDRAWAL_STATUSES.has(rawStatus as WithdrawalStatus)
          ? (rawStatus as WithdrawalStatus)
          : undefined;

      const result = await withdrawalService.listAdminWithdrawals(
        status,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(limit) ? limit : 20
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async reviewWithdrawal(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const parsed = reviewWithdrawalSchema.parse(req.body);
      const withdrawal = await withdrawalService.reviewWithdrawal(
        id,
        req.user!.id,
        parsed
      );
      return res.json({ withdrawal });
    } catch (err) {
      return next(err);
    }
  },

  async emailUsage(_req: Request, res: Response, next: NextFunction) {
    try {
      const usage = await getEmailDailyUsageSummary();
      return res.json({ usage });
    } catch (err) {
      return next(err);
    }
  },
};