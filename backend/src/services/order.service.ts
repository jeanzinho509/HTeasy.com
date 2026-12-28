import {
  Prisma,
  type Address,
  type Currency,
  type FulfillmentType,
  type PaymentProvider,
  type Role,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { calculateOrderFinancials } from '../lib/pricing';
import {
  generateExternalPaymentId,
  generatePickupCode,
  resolvePaymentCharge,
} from '../lib/payments';
import { evaluateCoupon } from './coupon.service';
import { notificationService } from './notification.service';
import { escrowService } from './escrow.service';

export interface CreateOrderInput {
  fulfillmentType?: FulfillmentType;
  isGiftForOther?: boolean;
  recipientName?: string;
  recipientPhone?: string;
  recipientNote?: string;
  addressId?: string;
  shippingAddress?: string;
  paymentProvider?: PaymentProvider;
  paymentCurrency?: Currency;
  payerPhone?: string;
  couponCode?: string;
}

const orderInclude = {
  items: {
    include: {
      product: {
        select: {
          id: true,
          title: true,
          slug: true,
          seller: {
            select: {
              id: true,
              name: true,
              phone: true,
            },
          },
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
  refundRequest: {
    select: {
      id: true,
      status: true,
      reason: true,
      amountCents: true,
      autoApproved: true,
      reviewNote: true,
      createdAt: true,
      reviewedAt: true,
      refundedAt: true,
    },
  },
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

  return parts.join(' · ');
}

export const orderService = {
  async createFromCart(buyerId: string, input: CreateOrderInput) {
    return prisma.$transaction(
      async (tx) => {
        const [buyer, cart, previousOrderCount] = await Promise.all([
          tx.user.findUnique({
            where: { id: buyerId },
            select: {
              name: true,
              phone: true,
              preferredPaymentProvider: true,
            },
          }),
          tx.cart.findUnique({
            where: { userId: buyerId },
            include: {
              items: {
                include: {
                  product: {
                    include: {
                      seller: {
                        select: {
                          id: true,
                          name: true,
                          phone: true,
                          addresses: {
                            orderBy: [
                              { isDefault: 'desc' },
                              { createdAt: 'desc' },
                            ],
                            take: 1,
                          },
                        },
                      },
                    },
                  },
                },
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

        const fulfillmentType: FulfillmentType =
          input.fulfillmentType || 'DELIVERY';
        const isGiftForOther = Boolean(input.isGiftForOther);

        let resolvedAddressId: string | null = null;
        let resolvedShippingAddress = input.shippingAddress?.trim() || '';
        let resolvedRecipientName = input.recipientName?.trim() || '';
        let resolvedRecipientPhone = input.recipientPhone?.trim() || '';
        const resolvedRecipientNote = input.recipientNote?.trim() || null;

        if (fulfillmentType === 'PICKUP') {
          if (!resolvedRecipientName) {
            resolvedRecipientName = buyer?.name || '';
          }
          if (!resolvedRecipientPhone) {
            resolvedRecipientPhone = buyer?.phone || '';
          }

          if (
            isGiftForOther &&
            (!input.recipientName?.trim() || !input.recipientPhone?.trim())
          ) {
            throw new AppError(
              'RECIPIENT_REQUIRED',
              'Antre non ak nimewo telefòn moun an Ayiti ki pral pran kòmand la.',
              400
            );
          }

          if (!resolvedRecipientName || !resolvedRecipientPhone) {
            throw new AppError(
              'RECIPIENT_REQUIRED',
              'Antre non ak nimewo telefòn moun ki pral fè retrè a kay vandè a.',
              400
            );
          }

          const sellerLocations = new Map<string, string>();
          for (const item of cart.items) {
            const seller = item.product.seller;
            if (!sellerLocations.has(seller.id)) {
              const sellerAddr = seller.addresses[0];
              if (sellerAddr) {
                sellerLocations.set(
                  seller.id,
                  `${seller.name}: ${formatSavedAddress(sellerAddr)}`
                );
              } else {
                const phoneSuffix = seller.phone ? ` (${seller.phone})` : '';
                sellerLocations.set(seller.id, `${seller.name}${phoneSuffix}`);
              }
            }
          }

          resolvedShippingAddress = `Retrè dirèk kay vandè a - ${Array.from(
            sellerLocations.values()
          ).join(' | ')}`;
        } else {
          if (input.addressId) {
            const saved = await tx.address.findFirst({
              where: { id: input.addressId, userId: buyerId },
            });
            if (!saved) {
              throw new AppError(
                'ADDRESS_NOT_FOUND',
                'Adrès livrezon an pa jwenn.',
                404
              );
            }
            resolvedAddressId = saved.id;
            resolvedShippingAddress = formatSavedAddress(saved);
            if (!resolvedRecipientName)
              resolvedRecipientName = saved.recipientName;
            if (!resolvedRecipientPhone)
              resolvedRecipientPhone = saved.phone || '';
          } else if (!resolvedShippingAddress) {
            const defaultAddress = await tx.address.findFirst({
              where: { userId: buyerId },
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
            });
            if (!defaultAddress) {
              throw new AppError(
                'ADDRESS_REQUIRED',
                'Tanpri chwazi oswa antre yon adrès livrezon an Ayiti.',
                400
              );
            }
            resolvedAddressId = defaultAddress.id;
            resolvedShippingAddress = formatSavedAddress(defaultAddress);
            if (!resolvedRecipientName) {
              resolvedRecipientName = defaultAddress.recipientName;
            }
            if (!resolvedRecipientPhone) {
              resolvedRecipientPhone = defaultAddress.phone || '';
            }
          }

          if (
            isGiftForOther &&
            (!resolvedRecipientName || !resolvedRecipientPhone)
          ) {
            throw new AppError(
              'RECIPIENT_REQUIRED',
              'Antre non ak telefòn moun an Ayiti ki pral resevwa livrezon an.',
              400
            );
          }

          if (!resolvedRecipientName) resolvedRecipientName = buyer?.name || '';
          if (!resolvedRecipientPhone) {
            resolvedRecipientPhone = buyer?.phone || '';
          }
        }

        const paymentProvider: PaymentProvider =
          input.paymentProvider || buyer?.preferredPaymentProvider || 'STRIPE';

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

        let discountCents = 0;
        let appliedCouponId: string | null = null;
        let appliedCouponCode: string | null = null;

        if (input.couponCode && input.couponCode.trim().length > 0) {
          const evaluated = await evaluateCoupon(
            tx,
            input.couponCode,
            buyerId,
            subtotalCents
          );

          if (evaluated.coupon.maxUses !== null) {
            const incremented = await tx.coupon.updateMany({
              where: {
                id: evaluated.coupon.id,
                usedCount: { lt: evaluated.coupon.maxUses },
              },
              data: { usedCount: { increment: 1 } },
            });

            if (incremented.count === 0) {
              throw new AppError(
                'COUPON_USAGE_LIMIT',
                'Koupon sa a rive nan limit itilizasyon li.',
                400
              );
            }
          } else {
            await tx.coupon.update({
              where: { id: evaluated.coupon.id },
              data: { usedCount: { increment: 1 } },
            });
          }

          discountCents = evaluated.discountCents;
          appliedCouponId = evaluated.coupon.id;
          appliedCouponCode = evaluated.coupon.code;
        }

        const financials = calculateOrderFinancials(
          subtotalCents,
          previousOrderCount === 0,
          fulfillmentType
        );

        const finalTotalCents = Math.max(
          0,
          financials.totalCents - discountCents
        );

        const charge = resolvePaymentCharge(
          finalTotalCents,
          paymentProvider,
          input.paymentCurrency
        );

        const mode = process.env.PAYMENT_MODE || 'sandbox';
        const externalId = generateExternalPaymentId(paymentProvider);
        const pickupCode =
          fulfillmentType === 'PICKUP' ? generatePickupCode() : null;

        const order = await tx.order.create({
          data: {
            buyerId,
            addressId: resolvedAddressId,
            fulfillmentType,
            isGiftForOther,
            recipientName: resolvedRecipientName || null,
            recipientPhone: resolvedRecipientPhone || null,
            recipientNote: resolvedRecipientNote,
            pickupCode,
            subtotalCents: financials.subtotalCents,
            discountCents,
            couponId: appliedCouponId,
            couponCode: appliedCouponCode,
            shippingCents: financials.shippingCents,
            platformFeeCents: financials.platformFeeCents,
            sellerPayoutCents: financials.sellerPayoutCents,
            totalCents: finalTotalCents,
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
                amountCents: finalTotalCents,
                currency: charge.currency,
                chargedAmountCents: charge.chargedAmountCents,
                exchangeRate: charge.exchangeRate,
                payerPhone: input.payerPhone?.trim() || null,
                platformFeeCents: financials.platformFeeCents,
                sellerPayoutCents: financials.sellerPayoutCents,
                externalId,
              },
            },
            shipment: {
              create: {
                carrier:
                  fulfillmentType === 'PICKUP' ? 'Retrè kay vandè a' : null,
                status: 'PREPARING',
              },
            },
          },
          include: orderInclude,
        });

        if (appliedCouponId) {
       try {
         await tx.couponRedemption.create({
           data: {
             couponId: appliedCouponId,
             userId: buyerId,
             orderId: order.id,
           },
         });
       } catch (err) {
         if (
           err instanceof Prisma.PrismaClientKnownRequestError &&
           err.code === 'P2002'
         ) {
           throw new AppError(
             'COUPON_ALREADY_USED',
             'Ou deja itilize koupon sa a.',
             400
           );
         }
         throw err;
       }
     }

        await tx.cartItem.deleteMany({
          where: { cartId: cart.id },
        });

        return order;
      },
      { maxWait: 10000, timeout: 20000 }
    );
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

  async confirmReceipt(orderId: string, buyerId: string) {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payment: true,
        shipment: true,
        items: {
          include: {
            product: {
              select: {
                id: true,
                title: true,
                sellerId: true,
              },
            },
          },
        },
      },
    });

    if (!existing) {
      throw new AppError('ORDER_NOT_FOUND', 'Kòmand la pa jwenn.', 404);
    }

    if (existing.buyerId !== buyerId) {
      throw new AppError(
        'FORBIDDEN',
        'Ou pa gen pèmisyon pou konfime kòmand sa a.',
        403
      );
    }

    if (existing.status === 'CANCELLED') {
      throw new AppError(
        'ORDER_CANCELLED',
        'Kòmand sa a anile epi li pa ka konfime.',
        400
      );
    }

    if (
      existing.status === 'PENDING' &&
      existing.payment?.status !== 'SUCCEEDED'
    ) {
      throw new AppError(
        'ORDER_NOT_PAID',
        'Peman kòmand sa a poko konfime.',
        400
      );
    }

    if (existing.status === 'DELIVERED') {
      return prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude,
      });
    }

    const now = new Date();

    await prisma.$transaction(async (tx) => {
     await tx.$queryRaw`SELECT id FROM users WHERE id = ${buyerId} FOR UPDATE`;
      await tx.order.update({
        where: { id: orderId },
        data: {
          status: 'DELIVERED',
          ...(existing.fulfillmentType === 'PICKUP' && !existing.pickedUpAt
            ? { pickedUpAt: now }
            : {}),
        },
      });

      await tx.shipment.upsert({
        where: { orderId },
        create: {
          orderId,
          carrier:
            existing.fulfillmentType === 'PICKUP'
              ? 'Retrè kay vandè a'
              : null,
          status: 'DELIVERED',
          shippedAt: now,
          deliveredAt: now,
        },
        update: {
          status: 'DELIVERED',
          shippedAt: existing.shipment?.shippedAt ?? now,
          deliveredAt: existing.shipment?.deliveredAt ?? now,
        },
      });

      // Opção 1: confirmação do comprador libera o saldo retido imediatamente para disponível
      await escrowService.releaseOrderEscrow(
        tx,
        orderId,
        'BUYER_CONFIRMED_RECEIPT'
      );
    });

    const sellerIds = Array.from(
      new Set(existing.items.map((item) => item.product.sellerId))
    );
    const shortId = existing.id.slice(0, 8).toUpperCase();
    const frontendBase = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');

    for (const sellerId of sellerIds) {
      notificationService
        .createAndDispatch({
          userId: sellerId,
          type: 'ORDER_STATUS_UPDATED',
          title: `Kliyan an konfime resepsyon #${shortId}`,
          body: `Achtè a konfime li resevwa pwodwi pou kòmand #${shortId}.`,
          data: {
            orderId: existing.id,
            stage: 'DELIVERED',
            route: '/seller',
          },
          sendEmail: true,
          emailSubject: `HTEasy | Resepsyon konfime (#${shortId})`,
          ctaLabel: 'Wè kòmand yo',
          ctaUrl: `${frontendBase}/seller`,
        })
        .catch((err) => {
          console.error('Erro ao notificar confirmação de recebimento:', err);
        });
    }

    return prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: orderInclude,
    });
  },
};