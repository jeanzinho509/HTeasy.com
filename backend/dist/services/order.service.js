"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderService = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const pricing_1 = require("../lib/pricing");
const orderInclude = {
    items: {
        include: {
            product: {
                select: {
                    id: true,
                    title: true,
                    slug: true,
                    images: {
                        orderBy: { position: 'asc' },
                        take: 1,
                    },
                },
            },
        },
    },
    payment: true,
    shipment: true,
    address: true,
};
function formatSavedAddress(address) {
    const parts = [
        `${address.label} (${address.recipientName})`,
        address.street,
        [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
        address.country,
    ].filter(Boolean);
    if (address.businessHours) {
        parts.push(`Orè: ${address.businessHours}`);
    }
    if (address.notes) {
        parts.push(`Nòt: ${address.notes}`);
    }
    return parts.join(' — ');
}
exports.orderService = {
    async createFromCart(buyerId, input) {
        // Leituras prévias fora da transação para reduzir tempo de lock no Neon
        const [buyer, savedAddress] = await Promise.all([
            prisma_1.prisma.user.findUnique({
                where: { id: buyerId },
                select: { preferredPaymentProvider: true },
            }),
            input.addressId
                ? prisma_1.prisma.address.findFirst({
                    where: { id: input.addressId, userId: buyerId },
                })
                : !input.shippingAddress?.trim()
                    ? prisma_1.prisma.address.findFirst({
                        where: { userId: buyerId },
                        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
                    })
                    : Promise.resolve(null),
        ]);
        let resolvedAddressId = null;
        let resolvedShippingAddress = input.shippingAddress?.trim() || '';
        if (input.addressId) {
            if (!savedAddress) {
                throw new appError_1.AppError('ADDRESS_NOT_FOUND', 'Adrès livrezon an pa jwenn.', 404);
            }
            resolvedAddressId = savedAddress.id;
            resolvedShippingAddress = formatSavedAddress(savedAddress);
        }
        else if (!resolvedShippingAddress) {
            if (!savedAddress) {
                throw new appError_1.AppError('ADDRESS_REQUIRED', 'Tanpri chwazi oswa antre yon adrès livrezon.', 400);
            }
            resolvedAddressId = savedAddress.id;
            resolvedShippingAddress = formatSavedAddress(savedAddress);
        }
        const paymentProvider = input.paymentProvider || buyer?.preferredPaymentProvider || 'STRIPE';
        const createdOrderId = await prisma_1.prisma.$transaction(async (tx) => {
            const [cart, previousOrderCount] = await Promise.all([
                tx.cart.findUnique({
                    where: { userId: buyerId },
                    include: {
                        items: {
                            include: { product: true },
                        },
                    },
                }),
                tx.order.count({
                    where: { buyerId, status: { not: 'CANCELLED' } },
                }),
            ]);
            if (!cart || cart.items.length === 0) {
                throw new appError_1.AppError('EMPTY_CART', 'Panye ou an vid. Ajoute pwodwi anvan ou pase kòmand.', 400);
            }
            let subtotalCents = 0;
            for (const item of cart.items) {
                if (!item.product.active) {
                    throw new appError_1.AppError('PRODUCT_UNAVAILABLE', `Pwodwi "${item.product.title}" pa disponib ankò.`, 400);
                }
                const updated = await tx.product.updateMany({
                    where: {
                        id: item.productId,
                        active: true,
                        stock: { gte: item.quantity },
                    },
                    data: {
                        stock: { decrement: item.quantity },
                    },
                });
                if (updated.count === 0) {
                    throw new appError_1.AppError('INSUFFICIENT_STOCK', `Pa gen ase stòk pou "${item.product.title}".`, 400);
                }
                subtotalCents += item.product.priceCents * item.quantity;
            }
            const financials = (0, pricing_1.calculateOrderFinancials)(subtotalCents, previousOrderCount === 0);
            const mode = process.env.PAYMENT_MODE || 'sandbox';
            const externalId = `sim_${paymentProvider.toLowerCase()}_${node_crypto_1.default.randomBytes(6).toString('hex')}`;
            const order = await tx.order.create({
                data: {
                    buyerId,
                    addressId: resolvedAddressId,
                    subtotalCents: financials.subtotalCents,
                    shippingCents: financials.shippingCents,
                    platformFeeCents: financials.platformFeeCents,
                    sellerPayoutCents: financials.sellerPayoutCents,
                    totalCents: financials.totalCents,
                    shippingAddress: resolvedShippingAddress,
                    items: {
                        create: cart.items.map((item) => ({
                            productId: item.productId,
                            quantity: item.quantity,
                            unitPriceCents: item.product.priceCents,
                        })),
                    },
                    payment: {
                        create: {
                            provider: paymentProvider,
                            mode,
                            status: 'PENDING',
                            amountCents: financials.totalCents,
                            platformFeeCents: financials.platformFeeCents,
                            sellerPayoutCents: financials.sellerPayoutCents,
                            externalId,
                        },
                    },
                    shipment: {
                        create: {
                            status: 'PREPARING',
                        },
                    },
                },
                select: { id: true },
            });
            await tx.cartItem.deleteMany({
                where: { cartId: cart.id },
            });
            return order.id;
        }, { maxWait: 10000, timeout: 20000 });
        return prisma_1.prisma.order.findUniqueOrThrow({
            where: { id: createdOrderId },
            include: orderInclude,
        });
    },
    async listByBuyer(buyerId) {
        return prisma_1.prisma.order.findMany({
            where: { buyerId },
            orderBy: { createdAt: 'desc' },
            include: orderInclude,
        });
    },
    async findById(orderId, actor) {
        const order = await prisma_1.prisma.order.findUnique({
            where: { id: orderId },
            include: orderInclude,
        });
        if (!order) {
            throw new appError_1.AppError('ORDER_NOT_FOUND', 'Kòmand la pa jwenn.', 404);
        }
        if (order.buyerId !== actor.id && actor.role !== 'ADMIN') {
            throw new appError_1.AppError('FORBIDDEN', 'Ou pa gen pèmisyon pou wè kòmand sa a.', 403);
        }
        return order;
    },
};
