"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentController = void 0;
const zod_1 = require("zod");
const appError_1 = require("../lib/appError");
const payment_service_1 = require("../services/payment.service");
const payments_1 = require("../lib/payments");
const simulateSchema = zod_1.z.object({
    event: zod_1.z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
    provider: zod_1.z.enum(payments_1.ALL_PAYMENT_PROVIDERS).optional(),
    currency: zod_1.z.enum(['USD', 'HTG']).optional(),
    payerPhone: zod_1.z.string().trim().max(40).optional(),
    failureReason: zod_1.z.string().trim().max(200).optional(),
    preferredPaymentProvider: zod_1.z.enum(payments_1.ALL_PAYMENT_PROVIDERS).nullable().optional(),
});
const webhookSchema = zod_1.z.object({
    externalId: zod_1.z.string().min(3),
    event: zod_1.z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
    failureReason: zod_1.z.string().trim().max(200).optional(),
});
exports.paymentController = {
    methods(_req, res) {
        return res.json(payment_service_1.paymentService.getMethods());
    },
    async simulate(req, res, next) {
        try {
            const orderId = String(req.params.orderId);
            const { event, provider, currency, payerPhone, failureReason } = simulateSchema.parse(req.body);
            const result = await payment_service_1.paymentService.simulateAction(orderId, req.user, event, {
                provider,
                currency,
                payerPhone,
                failureReason,
            });
            return res.json(result);
        }
        catch (err) {
            return next(err);
        }
    },
    async simulatedWebhook(req, res, next) {
        try {
            const expectedSecret = process.env.PAYMENT_WEBHOOK_SECRET;
            const receivedSecret = req.headers['x-webhook-secret'];
            if (!expectedSecret || receivedSecret !== expectedSecret) {
                throw new appError_1.AppError('INVALID_WEBHOOK_SIGNATURE', 'Siyati webhook la pa valid.', 401);
            }
            const { externalId, event, failureReason } = webhookSchema.parse(req.body);
            const result = await payment_service_1.paymentService.handleWebhook(externalId, event, failureReason);
            return res.json({ received: true, ...result });
        }
        catch (err) {
            return next(err);
        }
    },
};
