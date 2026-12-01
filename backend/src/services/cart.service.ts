import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { calculateOrderFinancials } from '../lib/pricing';

const cartInclude = {
  items: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      product: {
        select: {
          id: true,
          title: true,
          slug: true,
          priceCents: true,
          stock: true,
          active: true,
          images: {
            orderBy: { position: 'asc' as const },
            take: 1,
          },
        },
      },
    },
  },
};

export const cartService = {
  async getCart(userId: string) {
    const [cart, previousOrderCount] = await Promise.all([
      prisma.cart.findUnique({
        where: { userId },
        include: cartInclude,
      }),
      prisma.order.count({
        where: { buyerId: userId, status: { not: 'CANCELLED' } },
      }),
    ]);

    const items = cart?.items ?? [];
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotalCents = items.reduce(
      (sum, item) => sum + item.product.priceCents * item.quantity,
      0
    );

    const financials = calculateOrderFinancials(
      subtotalCents,
      previousOrderCount === 0
    );

    return {
      items,
      itemCount,
      subtotalCents: financials.subtotalCents,
      shippingCents: financials.shippingCents,
      freeShipping: financials.freeShipping,
      freeShippingReason: financials.freeShippingReason,
      totalCents: financials.totalCents,
    };
  },

  async addItem(userId: string, productId: string, quantity: number) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      throw new AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
    }

    if (!product.active) {
      throw new AppError(
        'PRODUCT_UNAVAILABLE',
        'Pwodwi sa a pa disponib ankò.',
        400
      );
    }

    const cart = await prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });

    const existingItem = await prisma.cartItem.findUnique({
      where: {
        cartId_productId: {
          cartId: cart.id,
          productId,
        },
      },
    });

    const nextQuantity = (existingItem?.quantity ?? 0) + quantity;
    if (nextQuantity > product.stock) {
      throw new AppError(
        'INSUFFICIENT_STOCK',
        'Pa gen ase pwodwi nan stòk pou kantite sa a.',
        400
      );
    }

    await prisma.cartItem.upsert({
      where: {
        cartId_productId: {
          cartId: cart.id,
          productId,
        },
      },
      update: { quantity: nextQuantity },
      create: {
        cartId: cart.id,
        productId,
        quantity,
      },
    });

    return this.getCart(userId);
  },

  async updateItem(userId: string, itemId: string, quantity: number) {
    const item = await prisma.cartItem.findUnique({
      where: { id: itemId },
      include: {
        cart: { select: { userId: true } },
        product: { select: { stock: true, active: true } },
      },
    });

    if (!item || item.cart.userId !== userId) {
      throw new AppError(
        'CART_ITEM_NOT_FOUND',
        'Atik sa a pa jwenn nan panye ou.',
        404
      );
    }

    if (!item.product.active) {
      throw new AppError(
        'PRODUCT_UNAVAILABLE',
        'Pwodwi sa a pa disponib ankò.',
        400
      );
    }

    if (quantity > item.product.stock) {
      throw new AppError(
        'INSUFFICIENT_STOCK',
        'Pa gen ase pwodwi nan stòk pou kantite sa a.',
        400
      );
    }

    await prisma.cartItem.update({
      where: { id: itemId },
      data: { quantity },
    });

    return this.getCart(userId);
  },

  async removeItem(userId: string, itemId: string) {
    const item = await prisma.cartItem.findUnique({
      where: { id: itemId },
      include: { cart: { select: { userId: true } } },
    });

    if (!item || item.cart.userId !== userId) {
      throw new AppError(
        'CART_ITEM_NOT_FOUND',
        'Atik sa a pa jwenn nan panye ou.',
        404
      );
    }

    await prisma.cartItem.delete({ where: { id: itemId } });
    return this.getCart(userId);
  },

  async clearCart(userId: string) {
    const cart = await prisma.cart.findUnique({ where: { userId } });
    if (cart) {
      await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    }
    return this.getCart(userId);
  },
};