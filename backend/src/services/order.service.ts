import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';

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
};

export const orderService = {
  async createFromCart(buyerId: string, shippingAddress: string) {
    return prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { userId: buyerId },
        include: {
          items: {
            include: { product: true },
          },
        },
      });

      if (!cart || cart.items.length === 0) {
        throw new AppError(
          'EMPTY_CART',
          'Panye ou an vid. Ajoute pwodwi anvan ou pase kòmand.',
          400
        );
      }

      let totalCents = 0;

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

        totalCents += item.product.priceCents * item.quantity;
      }

      const order = await tx.order.create({
        data: {
          buyerId,
          totalCents,
          shippingAddress: shippingAddress.trim(),
          items: {
            create: cart.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitPriceCents: item.product.priceCents,
            })),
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