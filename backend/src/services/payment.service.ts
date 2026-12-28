import {
  Prisma,
  type Currency,
  type PaymentProvider,
  type Role,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import {
  getHtgExchangeRate,
  PAYMENT_METHODS_CATALOG,
  resolvePaymentCharge,
} from '../lib/payments';
import { notificationService } from './notification.service';
import { escrowService } from './escrow.service';

export type PaymentEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payment.refunded';

export type InterruptedPaymentRecoveryState =
  | 'CONFIRMED'
  | 'CONFIRMING'
  | 'NOT_CHARGED'
  | 'REFUNDED';

interface SimulateOptions {
  provider?: PaymentProvider;
  currency?: Currency;
  payerPhone?: string;
  failureReason?: string;
}

interface HandleWebhookInput {
  provider: string;
  eventId: string;
  externalId: string;
  event: PaymentEventType;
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

export function isOrderAlreadyShippedOrDelivered(order: {
  status: string;
  pickedUpAt?: Date | null;
  shipment?: { status: string } | null;
}): boolean {
  if (order.status === 'SHIPPED' || order.status === 'DELIVERED') {
    return true;
  }
  if (order.pickedUpAt) {
    return true;
  }
  const shipStatus = order.shipment?.status;
  return (
    shipStatus === 'IN_TRANSIT' ||
    shipStatus === 'OUT_FOR_DELIVERY' ||
    shipStatus === 'DELIVERED'
  );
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

  /**
   * Consulta o estado real do pagamento no servidor para recuperação de pagamento interrompido
   * (queda de rede, troca de app ou fechamento inesperado). Nunca recobra automaticamente.
   */
  async getPaymentStatus(
    orderId: string,
    actor: { id: string; role: Role }
  ) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payment: true,
        refundRequest: {
          select: {
            id: true,
            status: true,
            reason: true,
            autoApproved: true,
            createdAt: true,
            reviewedAt: true,
          },
        },
      },
    });

    if (!order || !order.payment) {
      throw new AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
    }

    if (order.buyerId !== actor.id && actor.role !== 'ADMIN') {
      throw new AppError(
        'FORBIDDEN',
        'Ou pa gen pèmisyon pou wè peman sa a.',
        403
      );
    }

    let recoveryState: InterruptedPaymentRecoveryState;
    if (order.payment.status === 'SUCCEEDED') {
      recoveryState = 'CONFIRMED';
    } else if (order.payment.status === 'REFUNDED') {
      recoveryState = 'REFUNDED';
    } else if (order.payment.status === 'FAILED' || order.status === 'CANCELLED') {
      recoveryState = 'NOT_CHARGED';
    } else {
      // PENDING: verifica se já houve tentativa em processamento recente ou se ainda não foi cobrado
      const processingKey = await prisma.idempotencyKey.findFirst({
        where: {
          userId: order.buyerId,
          scope: `POST:/api/payments/${order.id}/simulate`,
          status: 'PROCESSING',
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      recoveryState = processingKey ? 'CONFIRMING' : 'NOT_CHARGED';
    }

    return {
      orderId: order.id,
      orderStatus: order.status,
      recoveryState,
      payment: {
        id: order.payment.id,
        provider: order.payment.provider,
        mode: order.payment.mode,
        status: order.payment.status,
        amountCents: order.payment.amountCents,
        currency: order.payment.currency,
        chargedAmountCents: order.payment.chargedAmountCents,
        exchangeRate: order.payment.exchangeRate,
        failureReason: order.payment.failureReason,
        paidAt: order.payment.paidAt,
        refundedAt: order.payment.refundedAt,
        updatedAt: order.payment.updatedAt,
      },
      refundRequest: order.refundRequest,
      checkedAt: new Date().toISOString(),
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

          // Transição atômica: impede disparo duplicado sob concorrência
          const paidUpdate = await tx.payment.updateMany({
            where: {
              id: order.payment.id,
              status: { in: ['PENDING', 'FAILED'] },
            },
            data: {
              status: 'SUCCEEDED',
              failureReason: null,
              paidAt: new Date(),
            },
          });

          if (paidUpdate.count === 0) {
            const freshOrder = await tx.order.findUniqueOrThrow({
              where: { id: orderId },
              include: { payment: true },
            });
            if (freshOrder.payment?.status === 'SUCCEEDED') {
              return {
                order: freshOrder,
                payment: freshOrder.payment,
                newlySucceeded: false,
              };
            }
            throw new AppError(
              'INVALID_PAYMENT_STATE',
              'Kòmand sa a pa ka peye nan eta aktyèl la.',
              400
            );
          }

          const updatedOrder = await tx.order.update({
            where: { id: order.id },
            data: { status: 'PAID' },
            include: { payment: true },
          });

          // Registra saldo retido em Escrow para cada vendedor do pedido
          await escrowService.createEntriesForPaidOrder(tx, order.id);

          return {
            order: updatedOrder,
            payment: updatedOrder.payment!,
            newlySucceeded: true,
          };
        }

        if (event === 'payment.failed') {
          const failedUpdate = await tx.payment.updateMany({
            where: {
              id: order.payment.id,
              status: { in: ['PENDING', 'FAILED'] },
            },
            data: {
              status: 'FAILED',
              failureReason:
                failureReason || 'Peman an refize nan mòd tès la.',
            },
          });

          if (failedUpdate.count === 0) {
            throw new AppError(
              'PAYMENT_ALREADY_PAID',
              'Peman sa a deja konfime oswa ranbouse.',
              400
            );
          }

          const updatedPayment = await tx.payment.findUniqueOrThrow({
            where: { id: order.payment.id },
          });

          return { order, payment: updatedPayment, newlySucceeded: false };
        }

        // payment.refunded — transição 100% atômica (nunca devolve estoque nem estorna escrow em dobro)
        const refundUpdate = await tx.payment.updateMany({
          where: {
            id: order.payment.id,
            status: 'SUCCEEDED',
          },
          data: {
            status: 'REFUNDED',
            refundedAt: new Date(),
          },
        });

        if (refundUpdate.count === 0) {
          const freshOrder = await tx.order.findUniqueOrThrow({
            where: { id: orderId },
            include: { payment: true },
          });

          if (freshOrder.payment?.status === 'REFUNDED') {
            return {
              order: freshOrder,
              payment: freshOrder.payment,
              newlySucceeded: false,
            };
          }

          throw new AppError(
            'INVALID_PAYMENT_STATE',
            'Se sèlman peman ki konfime ki ka ranbouse.',
            400
          );
        }

        const cancelledOrder = await tx.order.updateMany({
          where: {
            id: order.id,
            status: { not: 'CANCELLED' },
          },
          data: { status: 'CANCELLED' },
        });

        if (cancelledOrder.count === 1) {
          for (const item of order.items) {
            await tx.product.update({
              where: { id: item.productId },
              data: { stock: { increment: item.quantity } },
            });
          }
        }

        await escrowService.reverseOrderEscrowForRefund(tx, order.id);

        const updatedOrder = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
          include: { payment: true },
        });

        return {
          order: updatedOrder,
          payment: updatedOrder.payment!,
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
      include: { payment: true, shipment: true },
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

    // Regra de segurança (Etapa 3.2): comprador não pode se auto-reembolsar após envio/entrega
    if (
      event === 'payment.refunded' &&
      !isAdmin &&
      isOrderAlreadyShippedOrDelivered(order)
    ) {
      throw new AppError(
        'REFUND_REQUIRES_ADMIN_APPROVAL',
        'Apre kòmand la voye oswa livre, se sèlman yon administratè ki ka apwouve ranbousman an.',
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

  async handleWebhook(input: HandleWebhookInput) {
    const payment = await prisma.payment.findUnique({
      where: { externalId: input.externalId },
    });

    if (!payment) {
      throw new AppError('PAYMENT_NOT_FOUND', 'Peman an pa jwenn.', 404);
    }

    let webhookRecordId: string;

    try {
      const created = await prisma.webhookEvent.create({
        data: {
          provider: input.provider,
          eventId: input.eventId,
          eventType: input.event,
          externalPaymentId: input.externalId,
        },
        select: { id: true },
      });
      webhookRecordId = created.id;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existingOrder = await prisma.order.findUniqueOrThrow({
          where: { id: payment.orderId },
          include: { payment: true },
        });
        return {
          duplicate: true,
          order: existingOrder,
          payment: existingOrder.payment,
        };
      }
      throw err;
    }

    try {
      const result = await this.applyEventByOrderId(
        payment.orderId,
        input.event,
        input.failureReason
      );
      return { duplicate: false, ...result };
    } catch (err) {
      await prisma.webhookEvent
        .delete({ where: { id: webhookRecordId } })
        .catch(() => {});
      throw err;
    }
  },
};