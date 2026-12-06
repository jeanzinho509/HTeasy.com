"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderController = void 0;
const zod_1 = require("zod");
const order_service_1 = require("../services/order.service");
const payments_1 = require("../lib/payments");
const createOrderSchema = zod_1.z.object({
    fulfillmentType: zod_1.z.enum(['DELIVERY', 'PICKUP']).default('DELIVERY'),
    isGiftForOther: zod_1.z.boolean().default(false),
    recipientName: zod_1.z.string().trim().max(120).optional(),
    recipientPhone: zod_1.z.string().trim().max(40).optional(),
    recipientNote: zod_1.z.string().trim().max(300).optional(),
    addressId: zod_1.z.string().uuid('Adrès la pa valid.').optional(),
    shippingAddress: zod_1.z
        .string()
        .trim()
        .min(5, 'Antre yon adrès livrezon ki valid (omwen 5 karaktè).')
        .max(300, 'Adrès livrezon an twò long.')
        .optional(),
    paymentProvider: zod_1.z.enum(payments_1.ALL_PAYMENT_PROVIDERS).optional(),
    paymentCurrency: zod_1.z.enum(['USD', 'HTG']).optional(),
    payerPhone: zod_1.z.string().trim().max(40).optional(),
});
exports.orderController = {
    async create(req, res, next) {
        try {
            const data = createOrderSchema.parse(req.body);
            const order = await order_service_1.orderService.createFromCart(req.user.id, data);
            return res.status(201).json({ order });
        }
        catch (err) {
            return next(err);
        }
    },
    async list(req, res, next) {
        try {
            const orders = await order_service_1.orderService.listByBuyer(req.user.id);
            return res.json({ orders });
        }
        catch (err) {
            return next(err);
        }
    },
    async show(req, res, next) {
        try {
            const id = String(req.params.id);
            const order = await order_service_1.orderService.findById(id, req.user);
            return res.json({ order });
        }
        catch (err) {
            return next(err);
        }
    },
};
