import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { refundService } from '../services/refund.service';
import { extractAuditContext } from '../services/audit.service';
import {
  extractIdempotencyKey,
  runWithIdempotency,
} from '../lib/idempotency';

const createRefundSchema = z.object({
  orderId: z.string().uuid('Idantifyan kòmand la pa valid.'),
  reason: z
    .string()
    .trim()
    .min(5, 'Eksplike rezon ranbousman an (omwen 5 karaktè).')
    .max(500),
});

export const refundController = {
  async request(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createRefundSchema.parse(req.body);
      const idempotencyKey = extractIdempotencyKey(
        req.headers['idempotency-key']
      );
      const auditCtx = extractAuditContext(req);

      const { status, body, replayed } = await runWithIdempotency({
        userId: req.user!.id,
        scope: `POST:/api/refunds:${parsed.orderId}`,
        key: idempotencyKey,
        payload: parsed,
        successStatus: 201,
        execute: () =>
          refundService.requestRefund(req.user!.id, parsed, auditCtx),
      });

      if (replayed) {
        res.setHeader('Idempotency-Replayed', 'true');
      }

      return res.status(status).json(body);
    } catch (err) {
      return next(err);
    }
  },

  async listMine(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 20);
      const result = await refundService.listBuyerRefunds(
        req.user!.id,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(limit) ? limit : 20
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },
};
