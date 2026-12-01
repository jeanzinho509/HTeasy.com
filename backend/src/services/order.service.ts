import crypto from 'node:crypto';
import type { PaymentProvider, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { calculateOrderFinancials } from '../lib/pricing';

const orderInclude = {
  items: {
    include: {
      product: {
        select: {
          id: true,
          title: true,
          slug: true,
          images: {
            orderBy: { position: 'asc' as const },
            take: 1,
          },
        },
      },
    },
  },
  payment: true,
  shipment: true,
};

export const orderService = {
  async createFromCart(
    buyerId: string,
    shippingAddress: string,
    paymentProvider: PaymentProvider = 'STRIPE'
  ) {
    return prisma.$transaction(async (tx) => {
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
        throw new AppError(
          'EMPTY_CART',
          'Panye ou an vid. Ajoute pwodwi anvan ou pase kòmand.',
          400
        );
      }

      let subtotalCents = 0;

      for (const item of cart.items) {
        if (!item.product.active) {
          throw new AppError(
            'PRODUCT_UNAVAILABLE',
            `Pwodwi "${item.product.title}" pa disponib ankò.`,
            400
          );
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
          throw new AppError(
            'INSUFFICIENT_STOCK',
            `Pa gen ase stòk pou "${item.product.title}".`,
            400
          );
        }

        subtotalCents += item.product.priceCents * item.quantity;
      }

      const financials = calculateOrderFinancials(
        subtotalCents,
        previousOrderCount === 0
      );

      const mode = process.env.PAYMENT_MODE || 'sandbox';
      const externalId = `sim_${paymentProvider.toLowerCase()}_${crypto.randomBytes(6).toString('hex')}`;

      const order = await tx.order.create({
        data: {
          buyerId,
          subtotalCents: financials.subtotalCents,
          shippingCents: financials.shippingCents,
          platformFeeCents: financials.platformFeeCents,
          sellerPayoutCents: financials.sellerPayoutCents,
          totalCents: financials.totalCents,
          shippingAddress: shippingAddress.trim(),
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
        include: orderInclude,
      });

      await tx.cartItem.deleteMany({
        where: { cartId: cart.id },
      });

      return order;
    });
  },

  async listByBuyer(buyerId: string) {
    return prisma.order.findMany({
      where: { buyerId },
      orderBy: { createdAt: 'desc' },
      include: orderInclude,
    });
  },

  async findById(orderId: string, actor: { id: string; role: Role }) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });

    if (!order) {
      throw new AppError('ORDER_NOT_FOUND', 'Kòmand la pa jwenn.', 404);
    }

    if (order.buyerId !== actor.id && actor.role !== 'ADMIN') {
      throw new AppError(
        'FORBIDDEN',
        'Ou pa gen pèmisyon pou wè kòmand sa a.',
        403
      );
    }

    return order;
  },
};