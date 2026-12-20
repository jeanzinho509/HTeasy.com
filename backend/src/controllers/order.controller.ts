import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { orderService } from '../services/order.service';
import { ALL_PAYMENT_PROVIDERS } from '../lib/payments';
import {
  extractIdempotencyKey,
  runWithIdempotency,
} from '../lib/idempotency';

const createOrderSchema = z.object({
  fulfillmentType: z.enum(['DELIVERY', 'PICKUP']).default('DELIVERY'),
  isGiftForOther: z.boolean().default(false),
  recipientName: z.string().trim().max(120).optional(),
  recipientPhone: z.string().trim().max(40).optional(),
  recipientNote: z.string().trim().max(300).optional(),
  addressId: z.string().uuid('Adrès la pa valid.').optional(),
  shippingAddress: z
    .string()
    .trim()
    .min(5, 'Antre yon adrès livrezon ki valid (omwen 5 karaktè).')
    .max(300, 'Adrès livrezon an twò long.')
    .optional(),
  paymentProvider: z.enum(ALL_PAYMENT_PROVIDERS).optional(),
  paymentCurrency: z.enum(['USD', 'HTG']).optional(),
  payerPhone: z.string().trim().max(40).optional(),
  couponCode: z.string().trim().max(40).optional(),
});

export const orderController = {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const data = createOrderSchema.parse(req.body);
      const idempotencyKey = extractIdempotencyKey(
        req.headers['idempotency-key']
      );

      const { status, body, replayed } = await runWithIdempotency({
        userId: req.user!.id,
        scope: 'POST:/api/orders',
        key: idempotencyKey,
        payload: data,
        successStatus: 201,
        execute: async () => {
          const order = await orderService.createFromCart(req.user!.id, data);
          return { order };
        },
      });

      if (replayed) {
        res.setHeader('Idempotency-Replayed', 'true');
      }
      return res.status(status).json(body);
    } catch (err) {
      return next(err);
    }
  },

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await orderService.listByBuyer(req.user!.id);
      return res.json({ orders });
    } catch (err) {
      return next(err);
    }
  },

  async show(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const order = await orderService.findById(id, req.user!);
      return res.json({ order });
    } catch (err) {
      return next(err);
    }
  },

  async confirmReceipt(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const order = await orderService.confirmReceipt(id, req.user!.id);
      return res.json({ order });
    } catch (err) {
      return next(err);
    }
  },
};