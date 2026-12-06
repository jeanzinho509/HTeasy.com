import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/appError';
import { paymentService } from '../services/payment.service';
import { ALL_PAYMENT_PROVIDERS } from '../lib/payments';

const simulateSchema = z.object({
  event: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  provider: z.enum(ALL_PAYMENT_PROVIDERS).optional(),
  currency: z.enum(['USD', 'HTG']).optional(),
  payerPhone: z.string().trim().max(40).optional(),
  failureReason: z.string().trim().max(200).optional(),
  preferredPaymentProvider: z.enum(ALL_PAYMENT_PROVIDERS).nullable().optional(),
});

const webhookSchema = z.object({
  externalId: z.string().min(3),
  event: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  failureReason: z.string().trim().max(200).optional(),
});

export const paymentController = {
  methods(_req: Request, res: Response) {
    return res.json(paymentService.getMethods());
  },

  async simulate(req: Request, res: Response, next: NextFunction) {
    try {
      const orderId = String(req.params.orderId);
      const { event, provider, currency, payerPhone, failureReason } =
        simulateSchema.parse(req.body);

      const result = await paymentService.simulateAction(orderId, req.user!, event, {
        provider,
        currency,
        payerPhone,
        failureReason,
      });

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async simulatedWebhook(req: Request, res: Response, next: NextFunction) {
    try {
      const expectedSecret = process.env.PAYMENT_WEBHOOK_SECRET;
      const receivedSecret = req.headers['x-webhook-secret'];

      if (!expectedSecret || receivedSecret !== expectedSecret) {
        throw new AppError(
          'INVALID_WEBHOOK_SIGNATURE',
          'Siyati webhook la pa valid.',
          401
        );
      }

      const { externalId, event, failureReason } = webhookSchema.parse(req.body);
      const result = await paymentService.handleWebhook(
        externalId,
        event,
        failureReason
      );
      return res.json({ received: true, ...result });
    } catch (err) {
      return next(err);
    }
  },
};