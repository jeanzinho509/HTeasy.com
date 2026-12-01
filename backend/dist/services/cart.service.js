"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cartService = void 0;
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const pricing_1 = require("../lib/pricing");
const cartInclude = {
    items: {
        orderBy: { createdAt: 'asc' },
        include: {
            product: {
                select: {
                    id: true,
                    title: true,
                    slug: true,
                    priceCents: true,
                    stock: true,
                    active: true,
                    images: {
                        orderBy: { position: 'asc' },
                        take: 1,
                    },
                },
            },
        },
    },
};
exports.cartService = {
    async getCart(userId) {
        const [cart, previousOrderCount] = await Promise.all([
            prisma_1.prisma.cart.findUnique({
                where: { userId },
                include: cartInclude,
            }),
            prisma_1.prisma.order.count({
                where: { buyerId: userId, status: { not: 'CANCELLED' } },
            }),
        ]);
        const items = cart?.items ?? [];
        const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
        const subtotalCents = items.reduce((sum, item) => sum + item.product.priceCents * item.quantity, 0);
        const financials = (0, pricing_1.calculateOrderFinancials)(subtotalCents, previousOrderCount === 0);
        return {
            items,
            itemCount,
            subtotalCents: financials.subtotalCents,
            shippingCents: financials.shippingCents,
            freeShipping: financials.freeShipping,
            freeShippingReason: financials.freeShippingReason,
            totalCents: financials.totalCents,
        };
    },
    async addItem(userId, productId, quantity) {
        const product = await prisma_1.prisma.product.findUnique({
            where: { id: productId },
        });
        if (!product) {
            throw new appError_1.AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
        }
        if (!product.active) {
            throw new appError_1.AppError('PRODUCT_UNAVAILABLE', 'Pwodwi sa a pa disponib ankò.', 400);
        }
        const cart = await prisma_1.prisma.cart.upsert({
            where: { userId },
            update: {},
            create: { userId },
        });
        const existingItem = await prisma_1.prisma.cartItem.findUnique({
            where: {
                cartId_productId: {
                    cartId: cart.id,
                    productId,
                },
            },
        });
        const nextQuantity = (existingItem?.quantity ?? 0) + quantity;
        if (nextQuantity > product.stock) {
            throw new appError_1.AppError('INSUFFICIENT_STOCK', 'Pa gen ase pwodwi nan stòk pou kantite sa a.', 400);
        }
        await prisma_1.prisma.cartItem.upsert({
            where: {
                cartId_productId: {
                    cartId: cart.id,
                    productId,
                },
            },
            update: { quantity: nextQuantity },
            create: {
                cartId: cart.id,
                productId,
                quantity,
            },
        });
        return this.getCart(userId);
    },
    async updateItem(userId, itemId, quantity) {
        const item = await prisma_1.prisma.cartItem.findUnique({
            where: { id: itemId },
            include: {
                cart: { select: { userId: true } },
                product: { select: { stock: true, active: true } },
            },
        });
        if (!item || item.cart.userId !== userId) {
            throw new appError_1.AppError('CART_ITEM_NOT_FOUND', 'Atik sa a pa jwenn nan panye ou.', 404);
        }
        if (!item.product.active) {
            throw new appError_1.AppError('PRODUCT_UNAVAILABLE', 'Pwodwi sa a pa disponib ankò.', 400);
        }
        if (quantity > item.product.stock) {
            throw new appError_1.AppError('INSUFFICIENT_STOCK', 'Pa gen ase pwodwi nan stòk pou kantite sa a.', 400);
        }
        await prisma_1.prisma.cartItem.update({
            where: { id: itemId },
            data: { quantity },
        });
        return this.getCart(userId);
    },
    async removeItem(userId, itemId) {
        const item = await prisma_1.prisma.cartItem.findUnique({
            where: { id: itemId },
            include: { cart: { select: { userId: true } } },
        });
        if (!item || item.cart.userId !== userId) {
            throw new appError_1.AppError('CART_ITEM_NOT_FOUND', 'Atik sa a pa jwenn nan panye ou.', 404);
        }
        await prisma_1.prisma.cartItem.delete({ where: { id: itemId } });
        return this.getCart(userId);
    },
    async clearCart(userId) {
        const cart = await prisma_1.prisma.cart.findUnique({ where: { userId } });
        if (cart) {
            await prisma_1.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
        }
        return this.getCart(userId);
    },
};
