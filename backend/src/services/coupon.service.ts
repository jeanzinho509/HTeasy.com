import type { DiscountType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { notificationService } from './notification.service';
import { redactForLog } from '../lib/logRedactor';

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface CreateCouponInput {
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  minOrderCents?: number;
  maxUses?: number | null;
  firstOrderOnly?: boolean;
  expiresAt?: string | null;
}

export interface BroadcastPromotionInput {
  title: string;
  body: string;
  couponCode?: string;
  route?: string;
  sendEmail?: boolean;
  onlyMarketingOptIn?: boolean;
}

export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

export async function evaluateCoupon(
  db: DbClient,
  rawCode: string,
  userId: string,
  subtotalCents: number
) {
  const code = normalizeCouponCode(rawCode);
  if (!code) {
    throw new AppError('INVALID_COUPON', 'Antre yon kòd koupon ki valid.', 400);
  }

  const coupon = await db.coupon.findUnique({ where: { code } });

  if (!coupon || !coupon.active) {
    throw new AppError(
      'COUPON_NOT_FOUND',
      'Koupon sa a pa egziste oswa li pa aktif.',
      404
    );
  }

  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    throw new AppError('COUPON_EXPIRED', 'Koupon sa a ekspire.', 400);
  }

  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    throw new AppError(
      'COUPON_USAGE_LIMIT',
      'Koupon sa a rive nan limit itilizasyon li.',
      400
    );
  }

  const alreadyRedeemed = await db.couponRedemption.findUnique({
    where: {
      couponId_userId: {
        couponId: coupon.id,
        userId,
      },
    },
    select: { id: true },
  });

  if (alreadyRedeemed) {
    throw new AppError(
      'COUPON_ALREADY_USED',
      'Ou deja itilize koupon sa a.',
      400
    );
  }

  if (subtotalCents < coupon.minOrderCents) {
    const minFormatted = `$${(coupon.minOrderCents / 100).toFixed(2)}`;
    throw new AppError(
      'COUPON_MIN_ORDER',
      `Koupon sa a mande yon kòmand omwen ${minFormatted}.`,
      400
    );
  }

  if (coupon.firstOrderOnly) {
    const previousOrders = await db.order.count({
      where: { buyerId: userId, status: { not: 'CANCELLED' } },
    });

    if (previousOrders > 0) {
      throw new AppError(
        'COUPON_FIRST_ORDER_ONLY',
        'Koupon sa a valab sèlman pou premye kòmand ou.',
        400
      );
    }
  }

  const rawDiscount =
    coupon.discountType === 'PERCENTAGE'
      ? Math.round((subtotalCents * coupon.discountValue) / 100)
      : coupon.discountValue;

  const discountCents = Math.max(0, Math.min(rawDiscount, subtotalCents));

  return {
    coupon,
    discountCents,
  };
}

export const couponService = {
  async listPublicActive() {
    const now = new Date();
    const coupons = await prisma.coupon.findMany({
      where: {
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
    });

    return coupons.filter(
      (c) => c.maxUses === null || c.usedCount < c.maxUses
    );
  },

  async validateForUser(userId: string, rawCode: string) {
    const cart = await prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          include: { product: { select: { priceCents: true, active: true } } },
        },
      },
    });

    const resolvedSubtotal = (cart?.items ?? [])
      .filter((item) => item.product.active)
      .reduce((sum, item) => sum + item.product.priceCents * item.quantity, 0);

    const { coupon, discountCents } = await evaluateCoupon(
      prisma,
      rawCode,
      userId,
      resolvedSubtotal
    );

    return {
      valid: true,
      coupon: {
        id: coupon.id,
        code: coupon.code,
        description: coupon.description,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minOrderCents: coupon.minOrderCents,
        firstOrderOnly: coupon.firstOrderOnly,
        expiresAt: coupon.expiresAt,
      },
      subtotalCents: resolvedSubtotal,
      discountCents,
    };
  },

  async listAllAdmin() {
    return prisma.coupon.findMany({
      orderBy: { createdAt: 'desc' },
    });
  },

  async create(input: CreateCouponInput) {
    const code = normalizeCouponCode(input.code);

    const existing = await prisma.coupon.findUnique({ where: { code } });
    if (existing) {
      throw new AppError(
        'COUPON_ALREADY_EXISTS',
        'Gen yon koupon ki deja egziste ak kòd sa a.',
        409
      );
    }

    if (
      input.discountType === 'PERCENTAGE' &&
      (input.discountValue < 1 || input.discountValue > 90)
    ) {
      throw new AppError(
        'INVALID_DISCOUNT_VALUE',
        'Pousantaj rabè a dwe ant 1% ak 90%.',
        400
      );
    }

    if (input.discountType === 'FIXED_CENTS' && input.discountValue < 50) {
      throw new AppError(
        'INVALID_DISCOUNT_VALUE',
        'Rabè fiks la dwe omwen $0.50.',
        400
      );
    }

    return prisma.coupon.create({
      data: {
        code,
        description: input.description.trim(),
        discountType: input.discountType,
        discountValue: input.discountValue,
        minOrderCents: input.minOrderCents ?? 0,
        maxUses: input.maxUses ?? null,
        firstOrderOnly: Boolean(input.firstOrderOnly),
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      },
    });
  },

  async toggleActive(couponId: string) {
    const existing = await prisma.coupon.findUnique({
      where: { id: couponId },
    });

    if (!existing) {
      throw new AppError('COUPON_NOT_FOUND', 'Koupon an pa jwenn.', 404);
    }

    return prisma.coupon.update({
      where: { id: couponId },
      data: { active: !existing.active },
    });
  },

  async broadcastPromotion(input: BroadcastPromotionInput) {
    const onlyMarketingOptIn = input.onlyMarketingOptIn ?? true;
    const sendEmail = input.sendEmail ?? true;
    const couponCode = input.couponCode
      ? normalizeCouponCode(input.couponCode)
      : undefined;
    const rawRoute = input.route?.trim() || '/catalog';
    const route =
      rawRoute.startsWith('/') && !rawRoute.startsWith('//')
        ? rawRoute
        : '/catalog';

    // Regra de segurança (Bloco 4): promoções só atingem contas ativas, com e-mail verificado
    // e preferência de e-mails promocionais habilitada.
    const recipients = await prisma.user.findMany({
      where: {
        isActive: true,
        emailVerified: true,
        marketingEmailsEnabled: true,
      },
      select: { id: true },
    });

    const frontendBase = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    const ctaUrl = `${frontendBase}${route}`;

    const fullBody = couponCode
      ? `${input.body.trim()} (Kòd koupon: ${couponCode})`
      : input.body.trim();

    let sentCount = 0;
    for (const recipient of recipients) {
      try {
        await notificationService.createAndDispatch({
          userId: recipient.id,
          type: 'PROMOTION',
          title: input.title.trim(),
          body: fullBody,
          data: {
            route,
            ...(couponCode ? { couponCode } : {}),
          },
          sendEmail,
          emailCategory: 'MARKETING',
          emailSubject: `HTEasy | ${input.title.trim()}`,
          ctaLabel: 'Wè òf la sou HTEasy',
          ctaUrl,
        });
        sentCount += 1;
      } catch (err) {
        console.error(
          `[HTEasy Coupon] Error sending promotion to user ${recipient.id}:`,
          redactForLog(err)
        );
      }
    }

    return {
      targetedUsers: recipients.length,
      sentCount,
      onlyMarketingOptIn,
      sendEmail,
    };
  },
};