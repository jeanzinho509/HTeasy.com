"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sellerController = void 0;
const zod_1 = require("zod");
const seller_service_1 = require("../services/seller.service");
const updateOrderStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});
const updateShipmentSchema = zod_1.z.object({
    carrier: zod_1.z.string().trim().max(80).optional(),
    trackingCode: zod_1.z.string().trim().max(100).optional(),
    status: zod_1.z.enum([
        'PREPARING',
        'IN_TRANSIT',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'RETURNED',
    ]),
    estimatedDelivery: zod_1.z.string().datetime().optional(),
});
const verifyPickupSchema = zod_1.z.object({
    pickupCode: zod_1.z
        .string()
        .trim()
        .min(4, 'Antre kòd retrè a.')
        .max(20, 'Kòd retrè a pa valid.'),
});
exports.sellerController = {
    async stats(req, res, next) {
        try {
            const stats = await seller_service_1.sellerService.getStats(req.user.id);
            return res.json({ stats });
        }
        catch (err) {
            return next(err);
        }
    },
    async listProducts(req, res, next) {
        try {
            const products = await seller_service_1.sellerService.listProducts(req.user.id);
            return res.json({ products });
        }
        catch (err) {
            return next(err);
        }
    },
    async listOrders(req, res, next) {
        try {
            const orders = await seller_service_1.sellerService.listOrders(req.user.id);
            return res.json({ orders });
        }
        catch (err) {
            return next(err);
        }
    },
    async updateOrderStatus(req, res, next) {
        try {
            const id = String(req.params.id);
            const { status } = updateOrderStatusSchema.parse(req.body);
            const order = await seller_service_1.sellerService.updateOrderStatus(id, req.user, status);
            return res.json({ order });
        }
        catch (err) {
            return next(err);
        }
    },
    async verifyPickup(req, res, next) {
        try {
            const id = String(req.params.id);
            const { pickupCode } = verifyPickupSchema.parse(req.body);
            const result = await seller_service_1.sellerService.verifyPickup(id, req.user, pickupCode);
            return res.json(result);
        }
        catch (err) {
            return next(err);
        }
    },
    async updateShipment(req, res, next) {
        try {
            const id = String(req.params.id);
            const data = updateShipmentSchema.parse(req.body);
            const shipment = await seller_service_1.sellerService.updateShipment(id, req.user, data);
            return res.json({ shipment });
        }
        catch (err) {
            return next(err);
        }
    },
};
