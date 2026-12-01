import type { PaymentProvider, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';

export type PaymentEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payment.refunded';

function ensureSandboxEnabled() {
  if ((process.env.PAYMENT_MODE || 'sandbox') !== 'sandbox') {
    throw new AppError(
      'SANDBOX_DISABLED',
      'Mòd tès peman an dezaktive nan anviwònman sa a.',
      403
    );
  }
}

export const paymentService = {
  async applyEventByOrderId(
    orderId: string,
    event: PaymentEventType,
    failureReason?: string
  ) {
    return prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          payment: true,
          items: true,
        },
      });

      if (!order || !order.payment) {
        throw new AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
      }

      if (event === 'payment.succeeded') {
        if (order.payment.status === 'SUCCEEDED') {
          return { order, payment: order.payment };
        }
        if (order.status === 'CANCELLED' || order.payment.status === 'REFUNDED') {
          throw new AppError(
            'INVALID_PAYMENT_STATE',
            'Kòmand sa a anile epi li pa ka peye ankò.',
            400
          );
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
          throw new AppError(
            'PAYMENT_ALREADY_PAID',
            'Peman sa a deja konfime.',
            400
          );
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
        throw new AppError(
          'INVALID_PAYMENT_STATE',
          'Se sèlman peman ki konfime ki ka ranbouse.',
          400
        );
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

  async simulateAction(
    orderId: string,
    actor: { id: string; role: Role },
    event: PaymentEventType,
    provider?: PaymentProvider,
    failureReason?: string
  ) {
    ensureSandboxEnabled();

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { payment: true },
    });

    if (!order || !order.payment) {
      throw new AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
    }

    const isBuyer = order.buyerId === actor.id;
    const isAdmin = actor.role === 'ADMIN';

    if (!isBuyer && !isAdmin) {
      throw new AppError(
        'FORBIDDEN',
        'Ou pa gen pèmisyon pou aksyon sa a.',
        403
      );
    }

    // Permite trocar o provedor (Stripe / PayPal / Cash App) antes de concluir o pagamento
    if (provider && order.payment.status !== 'SUCCEEDED' && order.payment.status !== 'REFUNDED') {
      await prisma.payment.update({
        where: { id: order.payment.id },
        data: { provider },
      });
    }

    return this.applyEventByOrderId(orderId, event, failureReason);
  },

  async handleWebhook(externalId: string, event: PaymentEventType, failureReason?: string) {
    const payment = await prisma.payment.findUnique({
      where: { externalId },
    });

    if (!payment) {
      throw new AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
    }

    return this.applyEventByOrderId(payment.orderId, event, failureReason);
  },
};