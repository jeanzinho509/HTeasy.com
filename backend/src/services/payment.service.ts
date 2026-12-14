import type { Currency, PaymentProvider, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import {
  getHtgExchangeRate,
  PAYMENT_METHODS_CATALOG,
  resolvePaymentCharge,
} from '../lib/payments';
import { notificationService } from './notification.service';

export type PaymentEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payment.refunded';

interface SimulateOptions {
  provider?: PaymentProvider;
  currency?: Currency;
  payerPhone?: string;
  failureReason?: string;
}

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
  getMethods() {
    return {
      mode: process.env.PAYMENT_MODE || 'sandbox',
      baseCurrency: 'USD' as const,
      htgExchangeRate: getHtgExchangeRate(),
      methods: PAYMENT_METHODS_CATALOG,
    };
  },

  async applyEventByOrderId(
    orderId: string,
    event: PaymentEventType,
    failureReason?: string
  ) {
    const result = await prisma.$transaction(
      async (tx) => {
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
            return {
              order,
              payment: order.payment,
              newlySucceeded: false,
            };
          }
          if (
            order.status === 'CANCELLED' ||
            order.payment.status === 'REFUNDED'
          ) {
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

          return {
            order: updatedOrder,
            payment: updatedPayment,
            newlySucceeded: true,
          };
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

          return { order, payment: updatedPayment, newlySucceeded: false };
        }

        // payment.refunded
        if (order.payment.status === 'REFUNDED') {
          return { order, payment: order.payment, newlySucceeded: false };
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

        return {
          order: updatedOrder,
          payment: updatedPayment,
          newlySucceeded: false,
        };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    if (event === 'payment.succeeded' && result.newlySucceeded) {
      notificationService.notifyOrderPaid(orderId).catch((err) => {
        console.error('Erro ao notificar pagamento do pedido:', err);
      });
    }

    return { order: result.order, payment: result.payment };
  },

  async simulateAction(
    orderId: string,
    actor: { id: string; role: Role },
    event: PaymentEventType,
    options: SimulateOptions = {}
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

    const nextProvider = options.provider ?? order.payment.provider;
    const canModifyMethod =
      order.payment.status !== 'SUCCEEDED' &&
      order.payment.status !== 'REFUNDED';

    if (
      canModifyMethod &&
      (options.provider || options.currency || options.payerPhone !== undefined)
    ) {
      const charge = resolvePaymentCharge(
        order.payment.amountCents,
        nextProvider,
        options.currency
      );

      await prisma.payment.update({
        where: { id: order.payment.id },
        data: {
          provider: nextProvider,
          currency: charge.currency,
          chargedAmountCents: charge.chargedAmountCents,
          exchangeRate: charge.exchangeRate,
          payerPhone:
            options.payerPhone !== undefined
              ? options.payerPhone.trim() || null
              : order.payment.payerPhone,
        },
      });
    }

    return this.applyEventByOrderId(orderId, event, options.failureReason);
  },

  async handleWebhook(
    externalId: string,
    event: PaymentEventType,
    failureReason?: string
  ) {
    const payment = await prisma.payment.findUnique({
      where: { externalId },
    });

    if (!payment) {
      throw new AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
    }

    return this.applyEventByOrderId(payment.orderId, event, failureReason);
  },
};