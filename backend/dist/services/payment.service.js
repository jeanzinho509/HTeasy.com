"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentService = void 0;
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const payments_1 = require("../lib/payments");
function ensureSandboxEnabled() {
    if ((process.env.PAYMENT_MODE || 'sandbox') !== 'sandbox') {
        throw new appError_1.AppError('SANDBOX_DISABLED', 'Mòd tès peman an dezaktive nan anviwònman sa a.', 403);
    }
}
exports.paymentService = {
    getMethods() {
        return {
            mode: process.env.PAYMENT_MODE || 'sandbox',
            baseCurrency: 'USD',
            htgExchangeRate: (0, payments_1.getHtgExchangeRate)(),
            methods: payments_1.PAYMENT_METHODS_CATALOG,
        };
    },
    async applyEventByOrderId(orderId, event, failureReason) {
        return prisma_1.prisma.$transaction(async (tx) => {
            const order = await tx.order.findUnique({
                where: { id: orderId },
                include: {
                    payment: true,
                    items: true,
                },
            });
            if (!order || !order.payment) {
                throw new appError_1.AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
            }
            if (event === 'payment.succeeded') {
                if (order.payment.status === 'SUCCEEDED') {
                    return { order, payment: order.payment };
                }
                if (order.status === 'CANCELLED' || order.payment.status === 'REFUNDED') {
                    throw new appError_1.AppError('INVALID_PAYMENT_STATE', 'Kòmand sa a anile epi li pa ka peye ankò.', 400);
                }
                const [updatedPayment, updatedOrder] = await Promise.all([
                    tx.payment.update({
                        where: { id: order.payment.id },
                        data: {
                            status: 'SUCCEEDED',
                            failureReason: null,
                            paidAt: new Date(),
                        },
                    }),
                    tx.order.update({
                        where: { id: order.id },
                        data: { status: 'PAID' },
                    }),
                ]);
                return { order: updatedOrder, payment: updatedPayment };
            }
            if (event === 'payment.failed') {
                if (order.payment.status === 'SUCCEEDED') {
                    throw new appError_1.AppError('PAYMENT_ALREADY_PAID', 'Peman sa a deja konfime.', 400);
                }
                const updatedPayment = await tx.payment.update({
                    where: { id: order.payment.id },
                    data: {
                        status: 'FAILED',
                        failureReason: failureReason || 'Peman an refize nan mòd tès la.',
                    },
                });
                return { order, payment: updatedPayment };
            }
            // payment.refunded
            if (order.payment.status === 'REFUNDED') {
                return { order, payment: order.payment };
            }
            if (order.payment.status !== 'SUCCEEDED') {
                throw new appError_1.AppError('INVALID_PAYMENT_STATE', 'Se sèlman peman ki konfime ki ka ranbouse.', 400);
            }
            if (order.status !== 'CANCELLED') {
                for (const item of order.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { stock: { increment: item.quantity } },
                    });
                }
            }
            const [updatedPayment, updatedOrder] = await Promise.all([
                tx.payment.update({
                    where: { id: order.payment.id },
                    data: {
                        status: 'REFUNDED',
                        refundedAt: new Date(),
                    },
                }),
                tx.order.update({
                    where: { id: order.id },
                    data: { status: 'CANCELLED' },
                }),
            ]);
            return { order: updatedOrder, payment: updatedPayment };
        }, { maxWait: 10000, timeout: 20000 });
    },
    async simulateAction(orderId, actor, event, options = {}) {
        ensureSandboxEnabled();
        const order = await prisma_1.prisma.order.findUnique({
            where: { id: orderId },
            include: { payment: true },
        });
        if (!order || !order.payment) {
            throw new appError_1.AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
        }
        const isBuyer = order.buyerId === actor.id;
        const isAdmin = actor.role === 'ADMIN';
        if (!isBuyer && !isAdmin) {
            throw new appError_1.AppError('FORBIDDEN', 'Ou pa gen pèmisyon pou aksyon sa a.', 403);
        }
        const nextProvider = options.provider ?? order.payment.provider;
        const canModifyMethod = order.payment.status !== 'SUCCEEDED' && order.payment.status !== 'REFUNDED';
        if (canModifyMethod &&
            (options.provider || options.currency || options.payerPhone !== undefined)) {
            const charge = (0, payments_1.resolvePaymentCharge)(order.payment.amountCents, nextProvider, options.currency);
            await prisma_1.prisma.payment.update({
                where: { id: order.payment.id },
                data: {
                    provider: nextProvider,
                    currency: charge.currency,
                    chargedAmountCents: charge.chargedAmountCents,
                    exchangeRate: charge.exchangeRate,
                    payerPhone: options.payerPhone !== undefined
                        ? options.payerPhone.trim() || null
                        : order.payment.payerPhone,
                },
            });
        }
        return this.applyEventByOrderId(orderId, event, options.failureReason);
    },
    async handleWebhook(externalId, event, failureReason) {
        const payment = await prisma_1.prisma.payment.findUnique({
            where: { externalId },
        });
        if (!payment) {
            throw new appError_1.AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
        }
        return this.applyEventByOrderId(payment.orderId, event, failureReason);
    },
};
