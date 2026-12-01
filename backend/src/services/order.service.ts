import crypto from 'node:crypto';
import type { Address, PaymentProvider, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { calculateOrderFinancials } from '../lib/pricing';

interface CreateOrderInput {
  addressId?: string;
  shippingAddress?: string;
  paymentProvider?: PaymentProvider;
}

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
  address: true,
};

function formatSavedAddress(address: Address): string {
  const parts = [
    `${address.label} (${address.recipientName})`,
    address.street,
    [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
    address.country,
  ].filter(Boolean);

  if (address.businessHours) {
    parts.push(`Orè: ${address.businessHours}`);
  }
  if (address.notes) {
    parts.push(`Nòt: ${address.notes}`);
  }

  return parts.join(' — ');
}

export const orderService = {
  async createFromCart(buyerId: string, input: CreateOrderInput) {
    // Leituras prévias fora da transação para reduzir tempo de lock no Neon
    const [buyer, savedAddress] = await Promise.all([
      prisma.user.findUnique({
        where: { id: buyerId },
        select: { preferredPaymentProvider: true },
      }),
      input.addressId
        ? prisma.address.findFirst({
            where: { id: input.addressId, userId: buyerId },
          })
        : !input.shippingAddress?.trim()
          ? prisma.address.findFirst({
              where: { userId: buyerId },
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
            })
          : Promise.resolve(null),
    ]);

    let resolvedAddressId: string | null = null;
    let resolvedShippingAddress = input.shippingAddress?.trim() || '';

    if (input.addressId) {
      if (!savedAddress) {
        throw new AppError('ADDRESS_NOT_FOUND', 'Adrès livrezon an pa jwenn.', 404);
      }
      resolvedAddressId = savedAddress.id;
      resolvedShippingAddress = formatSavedAddress(savedAddress);
    } else if (!resolvedShippingAddress) {
      if (!savedAddress) {
        throw new AppError(
          'ADDRESS_REQUIRED',
          'Tanpri chwazi oswa antre yon adrès livrezon.',
          400
        );
      }
      resolvedAddressId = savedAddress.id;
      resolvedShippingAddress = formatSavedAddress(savedAddress);
    }

    const paymentProvider: PaymentProvider =
      input.paymentProvider || buyer?.preferredPaymentProvider || 'STRIPE';

    const createdOrderId = await prisma.$transaction(
      async (tx) => {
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
            addressId: resolvedAddressId,
            subtotalCents: financials.subtotalCents,
            shippingCents: financials.shippingCents,
            platformFeeCents: financials.platformFeeCents,
            sellerPayoutCents: financials.sellerPayoutCents,
            totalCents: financials.totalCents,
            shippingAddress: resolvedShippingAddress,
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
          select: { id: true },
        });

        await tx.cartItem.deleteMany({
          where: { cartId: cart.id },
        });

        return order.id;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    return prisma.order.findUniqueOrThrow({
      where: { id: createdOrderId },
      include: orderInclude,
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