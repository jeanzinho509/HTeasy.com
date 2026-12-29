import { Prisma, type RefundRequestStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { withRlsContext, type RlsActor } from '../lib/rls';
import { escrowService } from './escrow.service';
import { isOrderAlreadyShippedOrDelivered } from './payment.service';
import { notificationService } from './notification.service';
import { recordAuditEvent, type AuditRequestContext } from './audit.service';

export interface CreateRefundRequestInput {
  orderId: string;
  reason: string;
}

export interface ReviewRefundRequestInput {
  decision: 'APPROVED' | 'REJECTED';
  reviewNote?: string;
}

const refundPublicInclude = {
  order: {
    select: {
      id: true,
      status: true,
      fulfillmentType: true,
      totalCents: true,
      createdAt: true,
    },
  },
  payment: {
    select: {
      id: true,
      provider: true,
      status: true,
      currency: true,
      amountCents: true,
      chargedAmountCents: true,
      paidAt: true,
      refundedAt: true,
    },
  },
  requestedBy: {
    select: { id: true, name: true, email: true },
  },
  reviewedBy: {
    select: { id: true, name: true, email: true },
  },
};

export const refundService = {
  /**
   * Comprador solicita reembolso:
   * - Antes do envio (PAID + PREPARING ou PICKUP não retirado): reembolso automático imediato.
   * - Após envio ou entrega: cria solicitação PENDING_ADMIN, congela Escrow (DISPUTED) e aguarda ADMIN.
   */
  async requestRefund(
    buyerId: string,
    input: CreateRefundRequestInput,
    auditCtx?: AuditRequestContext
  ) {
    const cleanReason = input.reason.trim();
    if (cleanReason.length < 5 || cleanReason.length > 500) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Eksplike rezon ranbousman an (5 a 500 karaktè).',
        400
      );
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: input.orderId },
          include: {
            payment: true,
            shipment: true,
            items: true,
            refundRequest: true,
          },
        });

        if (!order || !order.payment) {
          throw new AppError('ORDER_NOT_FOUND', 'Kòmand la pa jwenn.', 404);
        }

        if (order.buyerId !== buyerId) {
          throw new AppError(
            'FORBIDDEN',
            'Ou pa gen pèmisyon pou mande ranbousman pou kòmand sa a.',
            403
          );
        }

        if (order.refundRequest) {
          throw new AppError(
            'REFUND_ALREADY_REQUESTED',
            'Gen yon demann ranbousman ki deja egziste pou kòmand sa a.',
            409
          );
        }

        if (
          order.payment.status !== 'SUCCEEDED' ||
          order.status === 'CANCELLED'
        ) {
          throw new AppError(
            'INVALID_PAYMENT_STATE',
            'Se sèlman kòmand ki gen peman konfime ki ka mande ranbousman.',
            400
          );
        }

        const alreadyShipped = isOrderAlreadyShippedOrDelivered(order);
        const now = new Date();

        if (!alreadyShipped) {
          // Cancelamento antes do envio -> reembolso automático atômico
          const refundPayment = await tx.payment.updateMany({
            where: {
              id: order.payment.id,
              status: 'SUCCEEDED',
            },
            data: {
              status: 'REFUNDED',
              refundedAt: now,
            },
          });

          if (refundPayment.count === 0) {
            throw new AppError(
              'INVALID_PAYMENT_STATE',
              'Peman sa a deja ranbouse oswa li pa ka ranbouse ankò.',
              400
            );
          }

          let createdRequest;
          try {
            createdRequest = await tx.refundRequest.create({
              data: {
                orderId: order.id,
                paymentId: order.payment.id,
                requestedById: buyerId,
                reason: cleanReason,
                amountCents: order.payment.amountCents,
                status: 'AUTO_APPROVED',
                autoApproved: true,
                reviewedAt: now,
                refundedAt: now,
              },
              include: refundPublicInclude,
            });
          } catch (err) {
            if (
              err instanceof Prisma.PrismaClientKnownRequestError &&
              err.code === 'P2002'
            ) {
              throw new AppError(
                'REFUND_ALREADY_REQUESTED',
                'Gen yon demann ranbousman ki deja egziste pou kòmand sa a.',
                409
              );
            }
            throw err;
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

          return {
            refundRequest: createdRequest,
            autoRefunded: true,
          };
        }

        // Pedido já enviado ou entregue -> exige avaliação de ADMIN e congela o Escrow
        let createdRequest;
        try {
          createdRequest = await tx.refundRequest.create({
            data: {
              orderId: order.id,
              paymentId: order.payment.id,
              requestedById: buyerId,
              reason: cleanReason,
              amountCents: order.payment.amountCents,
              status: 'PENDING_ADMIN',
              autoApproved: false,
            },
            include: refundPublicInclude,
          });
        } catch (err) {
          if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002'
          ) {
            throw new AppError(
              'REFUND_ALREADY_REQUESTED',
              'Gen yon demann ranbousman ki deja egziste pou kòmand sa a.',
              409
            );
          }
          throw err;
        }

        await escrowService.markOrderEscrowDisputed(tx, order.id);

        return {
          refundRequest: createdRequest,
          autoRefunded: false,
        };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditEvent({
      actorId: buyerId,
      actorRole: 'BUYER',
      action: 'REFUND_REQUESTED',
      targetType: 'RefundRequest',
      targetId: result.refundRequest.id,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        orderId: input.orderId,
        autoRefunded: result.autoRefunded,
        amountCents: result.refundRequest.amountCents,
        status: result.refundRequest.status,
      },
    });

    const shortId = input.orderId.slice(0, 8).toUpperCase();
    notificationService
      .createAndDispatch({
        userId: buyerId,
        type: 'ORDER_STATUS_UPDATED',
        title: result.autoRefunded
          ? `Ranbousman otomatik konfime (#${shortId})`
          : `Demann ranbousman an anba evalyasyon (#${shortId})`,
        body: result.autoRefunded
          ? `Kòmand #${shortId} te anile anvan livrezon epi ranbousman an te trete otomatikman sou metòd peman orijinal la.`
          : `Demann ranbousman pou kòmand #${shortId} anrejistre. Ekip administrasyon HTEasy ap evalye dosye a.`,
        data: {
          orderId: input.orderId,
          refundRequestId: result.refundRequest.id,
          route: '/orders',
        },
        sendEmail: true,
        emailSubject: `HTEasy | Ranbousman #${shortId}`,
      })
      .catch(() => {});

    return result;
  },

  async reviewRefund(
    refundRequestId: string,
    adminId: string,
    input: ReviewRefundRequestInput,
    auditCtx?: AuditRequestContext
  ) {
    if (
      input.decision === 'REJECTED' &&
      (!input.reviewNote || input.reviewNote.trim().length < 5)
    ) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Ekri rezon refi a (omwen 5 karaktè).',
        400
      );
    }

    const reviewed = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.refundRequest.findUnique({
          where: { id: refundRequestId },
          include: {
            order: {
              include: {
                items: true,
                payment: true,
              },
            },
          },
        });

        if (!existing) {
          throw new AppError(
            'REFUND_REQUEST_NOT_FOUND',
            'Demann ranbousman an pa jwenn.',
            404
          );
        }

        // Regra dos 4 olhos: solicitante não pode aprovar o próprio reembolso
        if (existing.requestedById === adminId) {
          throw new AppError(
            'SELF_APPROVAL_FORBIDDEN',
            'Ou pa ka apwouve pwòp demann ranbousman ou.',
            403
          );
        }

        if (existing.status !== 'PENDING_ADMIN') {
          throw new AppError(
            'REFUND_ALREADY_REVIEWED',
            'Demann ranbousman sa a deja trete.',
            400
          );
        }

        const now = new Date();
        const transition = await tx.refundRequest.updateMany({
          where: {
            id: refundRequestId,
            status: 'PENDING_ADMIN',
          },
          data: {
            status: input.decision,
            reviewedById: adminId,
            reviewedAt: now,
            reviewNote: input.reviewNote?.trim() || null,
            refundedAt: input.decision === 'APPROVED' ? now : null,
          },
        });

        if (transition.count === 0) {
          throw new AppError(
            'REFUND_ALREADY_REVIEWED',
            'Demann ranbousman sa a deja trete.',
            400
          );
        }

        if (input.decision === 'APPROVED') {
          if (existing.order.payment) {
            const paidUpdate = await tx.payment.updateMany({
              where: {
                id: existing.order.payment.id,
                status: 'SUCCEEDED',
              },
              data: {
                status: 'REFUNDED',
                refundedAt: now,
              },
            });

            if (paidUpdate.count === 0) {
              throw new AppError(
                'INVALID_PAYMENT_STATE',
                'Peman sa a deja ranbouse oswa li pa nan eta valab.',
                400
              );
            }
          }

          const cancelledOrder = await tx.order.updateMany({
            where: {
              id: existing.orderId,
              status: { not: 'CANCELLED' },
            },
            data: { status: 'CANCELLED' },
          });

          if (cancelledOrder.count === 1) {
            for (const item of existing.order.items) {
              await tx.product.update({
                where: { id: item.productId },
                data: { stock: { increment: item.quantity } },
              });
            }
          }

          await escrowService.reverseOrderEscrowForRefund(tx, existing.orderId);
        } else {
          // Reembolso rejeitado -> descongela o Escrow (libera na hora se já entregue ou vencido)
          await escrowService.restoreDisputedEscrow(
            tx,
            existing.orderId,
            existing.order.status === 'DELIVERED'
          );
        }

        return tx.refundRequest.findUniqueOrThrow({
          where: { id: refundRequestId },
          include: refundPublicInclude,
        });
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditEvent({
      actorId: adminId,
      actorRole: 'ADMIN',
      action: 'REFUND_REVIEWED',
      targetType: 'RefundRequest',
      targetId: refundRequestId,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        decision: input.decision,
        orderId: reviewed.orderId,
        amountCents: reviewed.amountCents,
      },
    });

    const shortId = reviewed.orderId.slice(0, 8).toUpperCase();
    notificationService
      .createAndDispatch({
        userId: reviewed.requestedById,
        type: 'ORDER_STATUS_UPDATED',
        title:
          input.decision === 'APPROVED'
            ? `Ranbousman apwouve (#${shortId})`
            : `Demann ranbousman refize (#${shortId})`,
        body:
          input.decision === 'APPROVED'
            ? `Ekip HTEasy apwouve ranbousman kòmand #${shortId}. Lajan an retounen sou metòd peman orijinal ou.`
            : `Demann ranbousman pou kòmand #${shortId} pa t aksepte${reviewed.reviewNote ? `: ${reviewed.reviewNote}` : '.'}`,
        data: {
          orderId: reviewed.orderId,
          refundRequestId: reviewed.id,
          route: '/orders',
        },
        sendEmail: true,
        emailSubject: `HTEasy | Desizyon ranbousman #${shortId}`,
      })
      .catch(() => {});

    return reviewed;
  },

  async listBuyerRefunds(buyerId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));

    const [refunds, total] = await Promise.all([
      prisma.refundRequest.findMany({
        where: { requestedById: buyerId },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        include: refundPublicInclude,
      }),
      prisma.refundRequest.count({ where: { requestedById: buyerId } }),
    ]);

    return {
      refunds,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async listAdminRefunds(
    status?: RefundRequestStatus,
    page = 1,
    limit = 20,
    actor?: RlsActor
  ) {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
    const where: Prisma.RefundRequestWhereInput = status ? { status } : {};

    return withRlsContext(
      actor ?? { userId: '', role: 'ADMIN' },
      async (tx) => {
        const [refunds, total] = await Promise.all([
          tx.refundRequest.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (safePage - 1) * safeLimit,
            take: safeLimit,
            include: refundPublicInclude,
          }),
          tx.refundRequest.count({ where }),
        ]);

        return {
          refunds,
          pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.max(1, Math.ceil(total / safeLimit)),
          },
        };
      }
    );
  },
};
