"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cartController = void 0;
const zod_1 = require("zod");
const cart_service_1 = require("../services/cart.service");
const addItemSchema = zod_1.z.object({
    productId: zod_1.z.string().uuid('Pwodwi a pa valid.'),
    quantity: zod_1.z.number().int().min(1, 'Kantite a dwe omwen 1.').default(1),
});
const updateItemSchema = zod_1.z.object({
    quantity: zod_1.z.number().int().min(1, 'Kantite a dwe omwen 1.'),
});
exports.cartController = {
    async show(req, res, next) {
        try {
            const cart = await cart_service_1.cartService.getCart(req.user.id);
            return res.json(cart);
        }
        catch (err) {
            return next(err);
        }
    },
    async addItem(req, res, next) {
        try {
            const { productId, quantity } = addItemSchema.parse(req.body);
            const cart = await cart_service_1.cartService.addItem(req.user.id, productId, quantity);
            return res.status(201).json(cart);
        }
        catch (err) {
            return next(err);
        }
    },
    async updateItem(req, res, next) {
        try {
            const itemId = String(req.params.itemId);
            const { quantity } = updateItemSchema.parse(req.body);
            const cart = await cart_service_1.cartService.updateItem(req.user.id, itemId, quantity);
            return res.json(cart);
        }
        catch (err) {
            return next(err);
        }
    },
    async removeItem(req, res, next) {
        try {
            const itemId = String(req.params.itemId);
            const cart = await cart_service_1.cartService.removeItem(req.user.id, itemId);
            return res.json(cart);
        }
        catch (err) {
            return next(err);
        }
    },
    async clear(req, res, next) {
        try {
            const cart = await cart_service_1.cartService.clearCart(req.user.id);
            return res.json(cart);
        }
        catch (err) {
            return next(err);
        }
    },
};
