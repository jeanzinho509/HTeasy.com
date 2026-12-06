"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderService = void 0;
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const pricing_1 = require("../lib/pricing");
const payments_1 = require("../lib/payments");
const orderInclude = {
    items: {
        include: {
            product: {
                select: {
                    id: true,
                    title: true,
                    slug: true,
                    seller: {
                        select: {
                            id: true,
                            name: true,
                            phone: true,
                        },
                    },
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
        return prisma_1.prisma.$transaction(async (tx) => {
            const [buyer, cart, previousOrderCount] = await Promise.all([
                tx.user.findUnique({
                    where: { id: buyerId },
                    select: {
                        name: true,
                        phone: true,
                        preferredPaymentProvider: true,
                    },
                }),
                tx.cart.findUnique({
                    where: { userId: buyerId },
                    include: {
                        items: {
                            include: {
                                product: {
                                    include: {
                                        seller: {
                                            select: {
                                                id: true,
                                                name: true,
                                                phone: true,
                                                addresses: {
                                                    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
                                                    take: 1,
                                                },
                                            },
                                        },
                                    },
                                },
                            },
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
            const fulfillmentType = input.fulfillmentType || 'DELIVERY';
            const isGiftForOther = Boolean(input.isGiftForOther);
            let resolvedAddressId = null;
            let resolvedShippingAddress = input.shippingAddress?.trim() || '';
            let resolvedRecipientName = input.recipientName?.trim() || '';
            let resolvedRecipientPhone = input.recipientPhone?.trim() || '';
            const resolvedRecipientNote = input.recipientNote?.trim() || null;
            if (fulfillmentType === 'PICKUP') {
                if (!resolvedRecipientName) {
                    resolvedRecipientName = buyer?.name || '';
                }
                if (!resolvedRecipientPhone) {
                    resolvedRecipientPhone = buyer?.phone || '';
                }
                if (isGiftForOther && (!input.recipientName?.trim() || !input.recipientPhone?.trim())) {
                    throw new appError_1.AppError('RECIPIENT_REQUIRED', 'Antre non ak nimewo telefòn moun an Ayiti ki pral pran kòmand la.', 400);
                }
                if (!resolvedRecipientName || !resolvedRecipientPhone) {
                    throw new appError_1.AppError('RECIPIENT_REQUIRED', 'Antre non ak nimewo telefòn moun ki pral fè retrè a kay vandè a.', 400);
                }
                // Monta resumo do(s) ponto(s) de retirada a partir dos endereços dos vendedores
                const sellerLocations = new Map();
                for (const item of cart.items) {
                    const seller = item.product.seller;
                    if (!sellerLocations.has(seller.id)) {
                        const sellerAddr = seller.addresses[0];
                        if (sellerAddr) {
                            sellerLocations.set(seller.id, `${seller.name}: ${formatSavedAddress(sellerAddr)}`);
                        }
                        else {
                            const phoneSuffix = seller.phone ? ` (${seller.phone})` : '';
                            sellerLocations.set(seller.id, `${seller.name}${phoneSuffix}`);
                        }
                    }
                }
                resolvedShippingAddress = `Retrè dirèk kay vandè a — ${Array.from(sellerLocations.values()).join(' | ')}`;
            }
            else {
                if (input.addressId) {
                    const saved = await tx.address.findFirst({
                        where: { id: input.addressId, userId: buyerId },
                    });
                    if (!saved) {
                        throw new appError_1.AppError('ADDRESS_NOT_FOUND', 'Adrès livrezon an pa jwenn.', 404);
                    }
                    resolvedAddressId = saved.id;
                    resolvedShippingAddress = formatSavedAddress(saved);
                    if (!resolvedRecipientName)
                        resolvedRecipientName = saved.recipientName;
                    if (!resolvedRecipientPhone)
                        resolvedRecipientPhone = saved.phone || '';
                }
                else if (!resolvedShippingAddress) {
                    const defaultAddress = await tx.address.findFirst({
                        where: { userId: buyerId },
                        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
                    });
                    if (!defaultAddress) {
                        throw new appError_1.AppError('ADDRESS_REQUIRED', 'Tanpri chwazi oswa antre yon adrès livrezon an Ayiti.', 400);
                    }
                    resolvedAddressId = defaultAddress.id;
                    resolvedShippingAddress = formatSavedAddress(defaultAddress);
                    if (!resolvedRecipientName)
                        resolvedRecipientName = defaultAddress.recipientName;
                    if (!resolvedRecipientPhone)
                        resolvedRecipientPhone = defaultAddress.phone || '';
                }
                if (isGiftForOther && (!resolvedRecipientName || !resolvedRecipientPhone)) {
                    throw new appError_1.AppError('RECIPIENT_REQUIRED', 'Antre non ak telefòn moun an Ayiti ki pral resevwa livrezon an.', 400);
                }
                if (!resolvedRecipientName)
                    resolvedRecipientName = buyer?.name || '';
                if (!resolvedRecipientPhone)
                    resolvedRecipientPhone = buyer?.phone || '';
            }
            const paymentProvider = input.paymentProvider || buyer?.preferredPaymentProvider || 'STRIPE';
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
            const financials = (0, pricing_1.calculateOrderFinancials)(subtotalCents, previousOrderCount === 0, fulfillmentType);
            const charge = (0, payments_1.resolvePaymentCharge)(financials.totalCents, paymentProvider, input.paymentCurrency);
            const mode = process.env.PAYMENT_MODE || 'sandbox';
            const externalId = (0, payments_1.generateExternalPaymentId)(paymentProvider);
            const pickupCode = fulfillmentType === 'PICKUP' ? (0, payments_1.generatePickupCode)() : null;
            const order = await tx.order.create({
                data: {
                    buyerId,
                    addressId: resolvedAddressId,
                    fulfillmentType,
                    isGiftForOther,
                    recipientName: resolvedRecipientName || null,
                    recipientPhone: resolvedRecipientPhone || null,
                    recipientNote: resolvedRecipientNote,
                    pickupCode,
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
                            currency: charge.currency,
                            chargedAmountCents: charge.chargedAmountCents,
                            exchangeRate: charge.exchangeRate,
                            payerPhone: input.payerPhone?.trim() || null,
                            platformFeeCents: financials.platformFeeCents,
                            sellerPayoutCents: financials.sellerPayoutCents,
                            externalId,
                        },
                    },
                    shipment: {
                        create: {
                            carrier: fulfillmentType === 'PICKUP' ? 'Retrè kay vandè a' : null,
                            status: 'PREPARING',
                        },
                    },
                },
                include: orderInclude,
            });
            await tx.cartItem.deleteMany({
                where: { cartId: cart.id },
            });
            return order;
        }, { maxWait: 10000, timeout: 20000 });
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
