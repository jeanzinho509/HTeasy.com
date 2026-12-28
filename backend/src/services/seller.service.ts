import crypto from 'node:crypto';
import type { OrderStatus, Role, ShipmentStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { getPlatformFeePercent } from '../lib/pricing';
import { notificationService } from './notification.service';
import { escrowService } from './escrow.service';

interface UpdateShipmentInput {
  carrier?: string;
  trackingCode?: string;
  status: ShipmentStatus;
  estimatedDelivery?: string;
}

function constantTimeCodeEquals(input: string, expected: string): boolean {
  const a = Buffer.from(input.trim().toUpperCase(), 'utf8');
  const b = Buffer.from(expected.trim().toUpperCase(), 'utf8');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export const sellerService = {
  async getStats(sellerId: string) {
    await escrowService.reconcileMaturedEntriesForSeller(sellerId);

    const [
      totalProducts,
      activeProducts,
      lowStockProducts,
      totalOrders,
      paidOrderItems,
      wallet,
    ] = await Promise.all([
      prisma.product.count({ where: { sellerId } }),
      prisma.product.count({ where: { sellerId, active: true } }),
      prisma.product.count({ where: { sellerId, stock: { lte: 5 } } }),
      prisma.order.count({
        where: { items: { some: { product: { sellerId } } } },
      }),
      // Soma apenas vendas com pagamento efetivamente confirmado
      prisma.orderItem.findMany({
        where: {
          product: { sellerId },
          order: {
            status: { not: 'CANCELLED' },
            payment: { status: 'SUCCEEDED' },
          },
        },
        select: {
          quantity: true,
          unitPriceCents: true,
        },
      }),
      prisma.sellerWallet.findUnique({
        where: { userId: sellerId },
        select: {
          heldCents: true,
          availableCents: true,
          totalWithdrawnCents: true,
        },
      }),
    ]);

    const revenueCents = paidOrderItems.reduce(
      (sum, item) => sum + item.unitPriceCents * item.quantity,
      0
    );

    const feePercent = getPlatformFeePercent();
    const platformFeeCents = Math.round((revenueCents * feePercent) / 100);
    const netPayoutCents = Math.max(0, revenueCents - platformFeeCents);

    const unitsSold = paidOrderItems.reduce(
      (sum, item) => sum + item.quantity,
      0
    );

    return {
      totalProducts,
      activeProducts,
      lowStockProducts,
      totalOrders,
      unitsSold,
      revenueCents,
      platformFeeCents,
      netPayoutCents,
      heldCents: wallet?.heldCents ?? 0,
      availableCents: wallet?.availableCents ?? 0,
      totalWithdrawnCents: wallet?.totalWithdrawnCents ?? 0,
    };
  },

  async listProducts(sellerId: string) {
    return prisma.product.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: { position: 'asc' } },
      },
    });
  },

  async listOrders(sellerId: string) {
    const orders = await prisma.order.findMany({
      where: {
        items: {
          some: { product: { sellerId } },
        },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        fulfillmentType: true,
        isGiftForOther: true,
        recipientName: true,
        recipientPhone: true,
        recipientNote: true,
        pickedUpAt: true,
        shippingAddress: true,
        subtotalCents: true,
        shippingCents: true,
        totalCents: true,
        createdAt: true,
        updatedAt: true,
        buyer: {
          // Minimização de dados: não expõe e-mail pessoal do comprador
          select: { id: true, name: true },
        },
        payment: {
          // Apenas metadados seguros (omite externalId, payerPhone e detalhes internos)
          select: {
            id: true,
            provider: true,
            status: true,
            currency: true,
            amountCents: true,
            chargedAmountCents: true,
            paidAt: true,
          },
        },
        shipment: {
          select: {
            id: true,
            carrier: true,
            trackingCode: true,
            status: true,
            estimatedDelivery: true,
            shippedAt: true,
            deliveredAt: true,
          },
        },
        items: {
          where: { product: { sellerId } },
          select: {
            id: true,
            quantity: true,
            unitPriceCents: true,
            product: {
              select: {
                id: true,
                title: true,
                slug: true,
                images: {
                  orderBy: { position: 'asc' },
                  take: 1,
                  select: { id: true, url: true, position: true },
                },
              },
            },
          },
        },
      },
    });

    const feePercent = getPlatformFeePercent();

    return orders.map((order) => {
      const sellerTotalCents = order.items.reduce(
        (sum, item) => sum + item.unitPriceCents * item.quantity,
        0
      );
      const sellerFeeCents = Math.round((sellerTotalCents * feePercent) / 100);
      const sellerNetCents = Math.max(0, sellerTotalCents - sellerFeeCents);

      // Regra de segurança: endereço e dados do destinatário só são liberados
      // ao vendedor após o pagamento confirmado (nunca expõe pickupCode).
      const isPaid = order.payment?.status === 'SUCCEEDED';

      return {
        id: order.id,
        status: order.status,
        fulfillmentType: order.fulfillmentType,
        isGiftForOther: order.isGiftForOther,
        pickedUpAt: order.pickedUpAt,
        shippingAddress: isPaid ? order.shippingAddress : null,
        recipientName: isPaid ? order.recipientName : null,
        recipientPhone: isPaid ? order.recipientPhone : null,
        recipientNote: isPaid ? order.recipientNote : null,
        subtotalCents: order.subtotalCents,
        shippingCents: order.shippingCents,
        totalCents: order.totalCents,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        buyer: order.buyer,
        payment: order.payment,
        shipment: order.shipment,
        items: order.items,
        sellerTotalCents,
        sellerFeeCents,
        sellerNetCents,
      };
    });
  },

  async updateOrderStatus(
    orderId: string,
    actor: { id: string; role: Role },
    status: OrderStatus
  ) {
    const updatedOrder = await prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          payment: true,
          items: {
            include: {
              product: { select: { sellerId: true } },
            },
          },
        },
      });

      if (!existing) {
        throw new AppError('ORDER_NOT_FOUND', 'Kòmand la pa jwenn.', 404);
      }

      const ownsItem = existing.items.some(
        (item) => item.product.sellerId === actor.id
      );

      if (!ownsItem && actor.role !== 'ADMIN') {
        throw new AppError(
          'FORBIDDEN',
          'Ou pa gen pèmisyon pou modifye kòmand sa a.',
          403
        );
      }

      if (existing.status === 'CANCELLED' && status !== 'CANCELLED') {
        throw new AppError(
          'ORDER_ALREADY_CANCELLED',
          'Kòmand sa a deja anile epi li pa ka chanje ankò.',
          400
        );
      }

      // Regras estritas para vendedores: não podem forjar PAID, DELIVERED
      // nem cancelar pedidos já pagos sem processo de reembolso.
      if (actor.role !== 'ADMIN') {
        if (status !== 'SHIPPED') {
          throw new AppError(
            'FORBIDDEN',
            'Vandè a ka sèlman make kòmand ki peye kòm voye (SHIPPED).',
            403
          );
        }

        if (existing.fulfillmentType !== 'DELIVERY') {
          throw new AppError(
            'INVALID_ORDER_TRANSITION',
            'Pou kòmand retrè kay vandè a, itilize verifikasyon kòd retrè a.',
            400
          );
        }

        if (
          existing.payment?.status !== 'SUCCEEDED' ||
          existing.status !== 'PAID'
        ) {
          throw new AppError(
            'PAYMENT_NOT_CONFIRMED',
            'Peman kòmand sa a poko konfime oswa kòmand la pa nan eta pou voye.',
            400
          );
        }
      }

      if (status === 'CANCELLED') {
        const cancelled = await tx.order.updateMany({
          where: { id: orderId, status: { not: 'CANCELLED' } },
          data: { status: 'CANCELLED' },
        });

        if (cancelled.count === 1) {
          for (const item of existing.items) {
            await tx.product.update({
              where: { id: item.productId },
              data: { stock: { increment: item.quantity } },
            });
          }
        }

        return tx.order.findUniqueOrThrow({
          where: { id: orderId },
          select: {
            id: true,
            status: true,
            totalCents: true,
            updatedAt: true,
          },
        });
      }

      const nextOrder = await tx.order.update({
        where: { id: orderId },
        data: { status },
        select: {
          id: true,
          status: true,
          totalCents: true,
          updatedAt: true,
        },
      });

      if (status === 'SHIPPED') {
        await escrowService.scheduleAutoReleaseOnShipment(
          tx,
          orderId,
          new Date()
        );
      } else if (status === 'DELIVERED' && actor.role === 'ADMIN') {
        await escrowService.releaseOrderEscrow(
          tx,
          orderId,
          'ADMIN_MARKED_DELIVERED'
        );
      }

      return nextOrder;
    });

    if (
      status === 'SHIPPED' ||
      status === 'DELIVERED' ||
      status === 'CANCELLED'
    ) {
      notificationService
        .notifyOrderProgress({
          orderId: updatedOrder.id,
          orderStatus: updatedOrder.status,
        })
        .catch((err) => {
          console.error('Erro ao notificar atualização do pedido:', err);
        });
    }

    return updatedOrder;
  },

  async updateShipment(
    orderId: string,
    actor: { id: string; role: Role },
    input: UpdateShipmentInput
  ) {
    const shipment = await prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          payment: true,
          shipment: true,
          items: {
            include: {
              product: { select: { sellerId: true } },
            },
          },
        },
      });

      if (!existing) {
        throw new AppError('ORDER_NOT_FOUND', 'Kòmand la pa jwenn.', 404);
      }

      const ownsItem = existing.items.some(
        (item) => item.product.sellerId === actor.id
      );

      if (!ownsItem && actor.role !== 'ADMIN') {
        throw new AppError(
          'FORBIDDEN',
          'Ou pa gen pèmisyon pou modifye livrezon kòmand sa a.',
          403
        );
      }

      if (existing.status === 'CANCELLED') {
        throw new AppError(
          'ORDER_ALREADY_CANCELLED',
          'Kòmand sa a deja anile.',
          400
        );
      }

      if (existing.payment?.status !== 'SUCCEEDED') {
        throw new AppError(
          'PAYMENT_NOT_CONFIRMED',
          'Peman kòmand sa a poko konfime. Ou pa ka mete livrezon an ajou anvan peman an.',
          400
        );
      }

      if (existing.fulfillmentType !== 'DELIVERY') {
        throw new AppError(
          'NOT_A_DELIVERY_ORDER',
          'Kòmand sa a se pou retrè kay vandè a. Itilize kòd retrè a.',
          400
        );
      }

      // Vendedor não pode auto-declarar DELIVERED/RETURNED sem confirmação do comprador ou admin
      if (
        actor.role !== 'ADMIN' &&
        (input.status === 'DELIVERED' || input.status === 'RETURNED')
      ) {
        throw new AppError(
          'FORBIDDEN',
          'Konfimasyon livrezon final la fèt pa achtè a oswa administrasyon HTEasy.',
          403
        );
      }

      const now = new Date();
      const shippedAt =
        input.status === 'IN_TRANSIT' || input.status === 'OUT_FOR_DELIVERY'
          ? existing.shipment?.shippedAt ?? now
          : existing.shipment?.shippedAt ?? null;
      const deliveredAt =
        input.status === 'DELIVERED'
          ? existing.shipment?.deliveredAt ?? now
          : existing.shipment?.deliveredAt ?? null;

      const updatedShipment = await tx.shipment.upsert({
        where: { orderId },
        create: {
          orderId,
          carrier: input.carrier?.trim() || null,
          trackingCode: input.trackingCode?.trim() || null,
          status: input.status,
          estimatedDelivery: input.estimatedDelivery
            ? new Date(input.estimatedDelivery)
            : null,
          shippedAt,
          deliveredAt,
        },
        update: {
          carrier:
            input.carrier !== undefined
              ? input.carrier.trim() || null
              : undefined,
          trackingCode:
            input.trackingCode !== undefined
              ? input.trackingCode.trim() || null
              : undefined,
          status: input.status,
          estimatedDelivery: input.estimatedDelivery
            ? new Date(input.estimatedDelivery)
            : undefined,
          shippedAt,
          deliveredAt,
        },
      });

      if (input.status === 'DELIVERED') {
        await tx.order.update({
          where: { id: orderId },
          data: { status: 'DELIVERED' },
        });
        await escrowService.releaseOrderEscrow(
          tx,
          orderId,
          'ADMIN_MARKED_DELIVERED'
        );
      } else if (
        input.status === 'IN_TRANSIT' ||
        input.status === 'OUT_FOR_DELIVERY'
      ) {
        await tx.order.update({
          where: { id: orderId },
          data: { status: 'SHIPPED' },
        });
        await escrowService.scheduleAutoReleaseOnShipment(
          tx,
          orderId,
          shippedAt ?? now
        );
      }

      return updatedShipment;
    });

    notificationService
      .notifyOrderProgress({
        orderId,
        shipmentStatus: shipment.status,
        trackingCode: shipment.trackingCode,
      })
      .catch((err) => {
        console.error('Erro ao notificar rastreamento da entrega:', err);
      });

    return shipment;
  },

  async verifyPickup(
    orderId: string,
    actor: { id: string; role: Role },
    pickupCode: string
  ) {
    const result = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.order.findUnique({
          where: { id: orderId },
          include: {
            payment: true,
            shipment: true,
            items: {
              include: {
                product: { select: { sellerId: true } },
              },
            },
          },
        });

        if (!existing) {
          throw new AppError('ORDER_NOT_FOUND', 'Kòmand la pa jwenn.', 404);
        }

        const ownsItem = existing.items.some(
          (item) => item.product.sellerId === actor.id
        );

        if (!ownsItem && actor.role !== 'ADMIN') {
          throw new AppError(
            'FORBIDDEN',
            'Ou pa gen pèmisyon pou konfime retrè kòmand sa a.',
            403
          );
        }

        if (existing.fulfillmentType !== 'PICKUP') {
          throw new AppError(
            'NOT_A_PICKUP_ORDER',
            'Kòmand sa a se pou livrezon, li pa pou retrè kay vandè a.',
            400
          );
        }

        if (existing.status === 'CANCELLED') {
          throw new AppError(
            'ORDER_ALREADY_CANCELLED',
            'Kòmand sa a anile.',
            400
          );
        }

        if (existing.payment?.status !== 'SUCCEEDED') {
          throw new AppError(
            'PAYMENT_NOT_CONFIRMED',
            'Peman kòmand sa a poko konfime. Pa remèt pwodwi a anvan peman an konfime.',
            400
          );
        }

        if (existing.pickedUpAt) {
          throw new AppError(
            'ALREADY_PICKED_UP',
            'Kòmand sa a deja retire.',
            400
          );
        }

        const expectedCode = existing.pickupCode || '';
        if (!constantTimeCodeEquals(pickupCode, expectedCode)) {
          throw new AppError(
            'INVALID_PICKUP_CODE',
            'Kòd retrè a pa kòrèk. Verifye kòd la ak moun ki vin pran kòmand la.',
            400
          );
        }

        const now = new Date();

        const [updatedOrder, updatedShipment] = await Promise.all([
          tx.order.update({
            where: { id: orderId },
            data: {
              status: 'DELIVERED',
              pickedUpAt: now,
            },
            select: {
              id: true,
              status: true,
              pickedUpAt: true,
              updatedAt: true,
            },
          }),
          tx.shipment.upsert({
            where: { orderId },
            create: {
              orderId,
              carrier: 'Retrè kay vandè a',
              status: 'DELIVERED',
              deliveredAt: now,
            },
            update: {
              status: 'DELIVERED',
              deliveredAt: now,
            },
          }),
        ]);

        // Opção 1: validação do código de retirada HTE-XXXXXX libera o escrow imediatamente
        await escrowService.releaseOrderEscrow(
          tx,
          orderId,
          'PICKUP_CODE_VERIFIED'
        );

        return { order: updatedOrder, shipment: updatedShipment };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    notificationService
      .notifyOrderProgress({
        orderId,
        orderStatus: 'DELIVERED',
        shipmentStatus: 'DELIVERED',
      })
      .catch((err) => {
        console.error('Erro ao notificar retirada confirmada:', err);
      });

    return result;
  },
};