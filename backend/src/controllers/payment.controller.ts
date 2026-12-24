import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/appError';
import { paymentService } from '../services/payment.service';
import { ALL_PAYMENT_PROVIDERS } from '../lib/payments';
import {
  extractIdempotencyKey,
  runWithIdempotency,
} from '../lib/idempotency';
import { verifyWebhookSignature } from '../lib/webhookSignature';

const simulateSchema = z.object({
  event: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  provider: z.enum(ALL_PAYMENT_PROVIDERS).optional(),
  currency: z.enum(['USD', 'HTG']).optional(),
  payerPhone: z.string().trim().max(40).optional(),
  failureReason: z.string().trim().max(200).optional(),
});

const webhookSchema = z.object({
  eventId: z.string().trim().min(3).max(120).optional(),
  externalId: z.string().trim().min(3).max(120),
  event: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  failureReason: z.string().trim().max(200).optional(),
});

export const paymentController = {
  methods(_req: Request, res: Response) {
    return res.json(paymentService.getMethods());
  },

  async status(req: Request, res: Response, next: NextFunction) {
    try {
      const orderId = String(req.params.orderId);
      const result = await paymentService.getPaymentStatus(orderId, req.user!);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async simulate(req: Request, res: Response, next: NextFunction) {
    try {
      const orderId = String(req.params.orderId);
      const parsed = simulateSchema.parse(req.body);
      const idempotencyKey = extractIdempotencyKey(
        req.headers['idempotency-key']
      );

      const { status, body, replayed } = await runWithIdempotency({
        userId: req.user!.id,
        scope: `POST:/api/payments/${orderId}/simulate`,
        key: idempotencyKey,
        payload: { orderId, ...parsed },
        successStatus: 200,
        execute: () =>
          paymentService.simulateAction(orderId, req.user!, parsed.event, {
            provider: parsed.provider,
            currency: parsed.currency,
            payerPhone: parsed.payerPhone,
            failureReason: parsed.failureReason,
          }),
      });

      if (replayed) {
        res.setHeader('Idempotency-Replayed', 'true');
      }
      return res.status(status).json(body);
    } catch (err) {
      return next(err);
    }
  },

  async simulatedWebhook(req: Request, res: Response, next: NextFunction) {
    try {
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
      const isValid = verifyWebhookSignature({
        rawBody,
        signatureHeader: req.headers['x-webhook-signature'],
        timestampHeader: req.headers['x-webhook-timestamp'],
        secret: process.env.PAYMENT_WEBHOOK_SECRET,
      });

      if (!isValid) {
        throw new AppError(
          'INVALID_WEBHOOK_SIGNATURE',
          'Siyati webhook la pa valid.',
          401
        );
      }

      const { eventId, externalId, event, failureReason } = webhookSchema.parse(
        req.body
      );

      const result = await paymentService.handleWebhook({
        provider: 'simulated',
        eventId: eventId || `${externalId}:${event}`,
        externalId,
        event,
        failureReason,
      });

      return res.status(200).json({ received: true, ...result });
    } catch (err) {
      return next(err);
    }
  },
};