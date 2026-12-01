import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/appError';
import { paymentService } from '../services/payment.service';

const simulateSchema = z.object({
  event: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  provider: z.enum(['STRIPE', 'PAYPAL', 'CASHAPP']).optional(),
  failureReason: z.string().trim().max(200).optional(),
});

const webhookSchema = z.object({
  externalId: z.string().min(3),
  event: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  failureReason: z.string().trim().max(200).optional(),
});

export const paymentController = {
  async simulate(req: Request, res: Response, next: NextFunction) {
    try {
      const orderId = String(req.params.orderId);
      const { event, provider, failureReason } = simulateSchema.parse(req.body);
      const result = await paymentService.simulateAction(
        orderId,
        req.user!,
        event,
        provider,
        failureReason
      );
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