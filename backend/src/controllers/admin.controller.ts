import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  AuditAction,
  type RefundRequestStatus,
  type WithdrawalStatus,
} from '@prisma/client';
import { adminService } from '../services/admin.service';
import { refundService } from '../services/refund.service';
import { withdrawalService } from '../services/withdrawal.service';
import { auditService, extractAuditContext } from '../services/audit.service';
import { adminExportService } from '../services/adminExport.service';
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

const createAdminExportSchema = z.object({
  scope: z.enum(['ORDERS_SUMMARY', 'WITHDRAWALS_SUMMARY', 'AUDIT_LOGS']),
  format: z.enum(['JSON', 'CSV']).default('JSON'),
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

const VALID_AUDIT_ACTIONS = new Set<string>(Object.values(AuditAction));

function parseOptionalDate(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const parsed = new Date(raw.trim());
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export const adminController = {
  async overview(req: Request, res: Response, next: NextFunction) {
    try {
      const overview = await adminService.getOverview({
        userId: req.user!.id,
        role: req.user!.role,
      });
      return res.json({ overview });
    } catch (err) {
      return next(err);
    }
  },

  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const users = await adminService.listUsers({
        userId: req.user!.id,
        role: req.user!.role,
      });
      return res.json({ users });
    } catch (err) {
      return next(err);
    }
  },

  async updateUserRole(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { role } = updateRoleSchema.parse(req.body);
      const user = await adminService.updateUserRole(
        id,
        req.user!.id,
        role,
        extractAuditContext(req)
      );
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async listOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await adminService.listOrders({
        userId: req.user!.id,
        role: req.user!.role,
      });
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
        Number.isFinite(limit) ? limit : 20,
        { userId: req.user!.id, role: req.user!.role }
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
        parsed,
        extractAuditContext(req)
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
        Number.isFinite(limit) ? limit : 20,
        { userId: req.user!.id, role: req.user!.role }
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
        parsed,
        extractAuditContext(req)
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

  async listAuditLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 20);
      const rawAction =
        typeof req.query.action === 'string' ? req.query.action.trim() : '';
      const action =
        rawAction && VALID_AUDIT_ACTIONS.has(rawAction)
          ? (rawAction as AuditAction)
          : undefined;

      const actorId =
        typeof req.query.actorId === 'string' && req.query.actorId.trim()
          ? req.query.actorId.trim()
          : undefined;
      const targetType =
        typeof req.query.targetType === 'string' && req.query.targetType.trim()
          ? req.query.targetType.trim()
          : undefined;

      const result = await auditService.listAuditLogs(
        { userId: req.user!.id, role: req.user!.role },
        {
          action,
          actorId,
          targetType,
          from: parseOptionalDate(req.query.from),
          to: parseOptionalDate(req.query.to),
          page: Number.isFinite(page) ? page : 1,
          limit: Number.isFinite(limit) ? limit : 20,
        }
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async listExports(req: Request, res: Response, next: NextFunction) {
    try {
      const exports = await adminExportService.listRecentExports({
        userId: req.user!.id,
        role: req.user!.role,
      });
      return res.json({ exports });
    } catch (err) {
      return next(err);
    }
  },

  async createExport(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createAdminExportSchema.parse(req.body);
      const result = await adminExportService.createExport(
        { userId: req.user!.id, role: req.user!.role },
        parsed,
        extractAuditContext(req)
      );
      res.setHeader('Cache-Control', 'no-store');
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async downloadExport(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const rawToken =
        typeof req.query.token === 'string' ? req.query.token : '';
      const downloaded = await adminExportService.downloadExport(
        { userId: req.user!.id, role: req.user!.role },
        id,
        rawToken
      );

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${downloaded.filename}"`
      );
      res.setHeader('Content-Type', downloaded.contentType);
      return res.status(200).send(downloaded.payload);
    } catch (err) {
      return next(err);
    }
  },
};