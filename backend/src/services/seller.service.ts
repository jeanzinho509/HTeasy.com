import type { OrderStatus, Role, ShipmentStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { getPlatformFeePercent } from '../lib/pricing';
import { notificationService } from './notification.service';

interface UpdateShipmentInput {
  carrier?: string;
  trackingCode?: string;
  status: ShipmentStatus;
  estimatedDelivery?: string;
}

export const sellerService = {
  async getStats(sellerId: string) {
    const [
      totalProducts,
      activeProducts,
      lowStockProducts,
      totalOrders,
      validOrderItems,
    ] = await Promise.all([
      prisma.product.count({ where: { sellerId } }),
      prisma.product.count({ where: { sellerId, active: true } }),
      prisma.product.count({ where: { sellerId, stock: { lte: 5 } } }),
      prisma.order.count({
        where: { items: { some: { product: { sellerId } } } },
      }),
      prisma.orderItem.findMany({
        where: {
          product: { sellerId },
          order: { status: { not: 'CANCELLED' } },
        },
        select: {
          quantity: true,
          unitPriceCents: true,
        },
      }),
    ]);

    const revenueCents = validOrderItems.reduce(
      (sum, item) => sum + item.unitPriceCents * item.quantity,
      0
    );

    const feePercent = getPlatformFeePercent();
    const platformFeeCents = Math.round((revenueCents * feePercent) / 100);
    const netPayoutCents = Math.max(0, revenueCents - platformFeeCents);

    const unitsSold = validOrderItems.reduce(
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
      include: {
        buyer: {
          select: { id: true, name: true, email: true },
        },
        payment: true,
        shipment: true,
        items: {
          where: { product: { sellerId } },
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

      return {
        ...order,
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

      if (existing.status !== 'CANCELLED' && status === 'CANCELLED') {
        for (const item of existing.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      return tx.order.update({
        where: { id: orderId },
        data: { status },
        select: {
          id: true,
          status: true,
          totalCents: true,
          updatedAt: true,
        },
      });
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

      if (existing.status !== 'CANCELLED') {
        if (input.status === 'DELIVERED') {
          await tx.order.update({
            where: { id: orderId },
            data: { status: 'DELIVERED' },
          });
        } else if (
          input.status === 'IN_TRANSIT' ||
          input.status === 'OUT_FOR_DELIVERY'
        ) {
          await tx.order.update({
            where: { id: orderId },
            data: { status: 'SHIPPED' },
          });
        }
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
        return prisma.$transaction(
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

            const normalizedInput = pickupCode.trim().toUpperCase();
            const expectedCode = (existing.pickupCode || '').trim().toUpperCase();

            if (!expectedCode || normalizedInput !== expectedCode) {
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

            return { order: updatedOrder, shipment: updatedShipment };
          },
          { maxWait: 10000, timeout: 20000 }
        );
      },
};