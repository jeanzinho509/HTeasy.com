import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type { EscrowStatus } from '@prisma/client';
import { sellerService } from '../services/seller.service';
import { escrowService } from '../services/escrow.service';
import { withdrawalService } from '../services/withdrawal.service';
import { extractAuditContext } from '../services/audit.service';
import {
  extractIdempotencyKey,
  runWithIdempotency,
} from '../lib/idempotency';

const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});

const updateShipmentSchema = z.object({
  carrier: z.string().trim().max(80).optional(),
  trackingCode: z.string().trim().max(100).optional(),
  status: z.enum([
    'PREPARING',
    'IN_TRANSIT',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'RETURNED',
  ]),
  estimatedDelivery: z.string().datetime().optional(),
});

const verifyPickupSchema = z.object({
  pickupCode: z
    .string()
    .trim()
    .min(4, 'Antre kòd retrè a.')
    .max(20, 'Kòd retrè a pa valid.'),
});

const createPayoutAccountSchema = z.object({
  channel: z.enum(['MONCASH', 'NATCASH', 'BANK_ACCOUNT']),
  accountHolderName: z.string().trim().min(2).max(120),
  accountLabel: z.string().trim().max(80).optional(),
  walletPhone: z.string().trim().max(40).optional(),
  bankName: z.string().trim().max(80).optional(),
  accountNumber: z.string().trim().max(60).optional(),
  routingNumber: z.string().trim().max(40).optional(),
  isDefault: z.boolean().optional(),
  currentPassword: z.string().min(1, 'Konfime ak modpas aktyèl ou a.').max(128),
});

const requestWithdrawalSchema = z.object({
  payoutAccountId: z.string().uuid('Kont retrè a pa valid.'),
  amountCents: z.number().int().positive(),
  currentPassword: z.string().min(1, 'Konfime ak modpas aktyèl ou a.').max(128),
});

const VALID_ESCROW_STATUSES = new Set<EscrowStatus>([
  'HELD',
  'DISPUTED',
  'RELEASED',
  'REFUNDED',
]);

export const sellerController = {
  async stats(req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await sellerService.getStats(req.user!.id);
      return res.json({ stats });
    } catch (err) {
      return next(err);
    }
  },

  async wallet(req: Request, res: Response, next: NextFunction) {
    try {
      const summary = await withdrawalService.getSellerWalletSummary(
        req.user!.id,
        { userId: req.user!.id, role: req.user!.role }
      );
      return res.json(summary);
    } catch (err) {
      return next(err);
    }
  },

  async listEscrow(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 20);
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus && VALID_ESCROW_STATUSES.has(rawStatus as EscrowStatus)
          ? (rawStatus as EscrowStatus)
          : undefined;

      const result = await escrowService.listSellerEntries(
        req.user!.id,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(limit) ? limit : 20,
        status,
        { userId: req.user!.id, role: req.user!.role }
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async createPayoutAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const data = createPayoutAccountSchema.parse(req.body);
      const result = await withdrawalService.createPayoutAccount(
        req.user!.id,
        data,
        { userId: req.user!.id, role: req.user!.role }
      );
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async listWithdrawals(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 20);
      const result = await withdrawalService.listSellerWithdrawals(
        req.user!.id,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(limit) ? limit : 20,
        { userId: req.user!.id, role: req.user!.role }
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async requestWithdrawal(req: Request, res: Response, next: NextFunction) {
    try {
      const data = requestWithdrawalSchema.parse(req.body);
      const idempotencyKey = extractIdempotencyKey(
        req.headers['idempotency-key']
      );

      // Nunca inclui currentPassword no hash de idempotência armazenado no banco
      const auditCtx = extractAuditContext(req);
      const { status, body, replayed } = await runWithIdempotency({
        userId: req.user!.id,
        scope: 'POST:/api/seller/withdrawals',
        key: idempotencyKey,
        payload: {
          payoutAccountId: data.payoutAccountId,
          amountCents: data.amountCents,
        },
        successStatus: 201,
        execute: () =>
          withdrawalService.requestWithdrawal(req.user!.id, data, auditCtx),
      });

      if (replayed) {
        res.setHeader('Idempotency-Replayed', 'true');
      }
      return res.status(status).json(body);
    } catch (err) {
      return next(err);
    }
  },

  async listProducts(req: Request, res: Response, next: NextFunction) {
    try {
      const products = await sellerService.listProducts(req.user!.id);
      return res.json({ products });
    } catch (err) {
      return next(err);
    }
  },

  async listOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await sellerService.listOrders(req.user!.id);
      return res.json({ orders });
    } catch (err) {
      return next(err);
    }
  },

  async updateOrderStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { status } = updateOrderStatusSchema.parse(req.body);
      const order = await sellerService.updateOrderStatus(id, req.user!, status);
      return res.json({ order });
    } catch (err) {
      return next(err);
    }
  },

  async verifyPickup(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { pickupCode } = verifyPickupSchema.parse(req.body);
      const result = await sellerService.verifyPickup(id, req.user!, pickupCode);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async updateShipment(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const data = updateShipmentSchema.parse(req.body);
      const shipment = await sellerService.updateShipment(id, req.user!, data);
      return res.json({ shipment });
    } catch (err) {
      return next(err);
    }
  },
};