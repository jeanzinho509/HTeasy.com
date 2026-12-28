import type { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import {
  sendNotificationEmail,
  type EmailCategory,
} from '../lib/mailer';
import { redactForLog } from '../lib/logRedactor';
import {
  buildUnsubscribeUrlForUser,
  consumeUnsubscribeToken,
  verifyUnsubscribeToken,
} from '../lib/unsubscribeToken';

interface DispatchNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Prisma.InputJsonValue;
  sendEmail?: boolean;
  emailSubject?: string;
  emailCategory?: EmailCategory;
  ctaLabel?: string;
  ctaUrl?: string;
}

async function sendExpoPushMessage(
  expoPushToken: string,
  title: string,
  body: string,
  data?: Prisma.InputJsonValue
) {
  if (
    !expoPushToken.startsWith('ExponentPushToken[') &&
    !expoPushToken.startsWith('ExpoPushToken[')
  ) {
    return;
  }

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: expoPushToken,
        sound: 'default',
        title,
        body,
        data: data ?? {},
      }),
    });
  } catch (err) {
    console.error('[HTEasy Push] Error sending Expo push:', redactForLog(err));
  }
}

function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function resolveNotificationEmailCategory(
  type: NotificationType,
  explicit?: EmailCategory
): EmailCategory {
  if (explicit) return explicit;
  if (type === 'PROMOTION') return 'MARKETING';
  if (type === 'SYSTEM') return 'TRANSACTIONAL_CRITICAL';
  return 'TRANSACTIONAL';
}

export const notificationService = {
  async createAndDispatch({
    userId,
    type,
    title,
    body,
    data,
    sendEmail = false,
    emailSubject,
    emailCategory,
    ctaLabel,
    ctaUrl,
  }: DispatchNotificationInput) {
    const notification = await prisma.notification.create({
      data: {
        userId,
        type,
        title,
        body,
        ...(data !== undefined ? { data } : {}),
      },
    });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        expoPushToken: true,
        isActive: true,
        emailVerified: true,
        marketingEmailsEnabled: true,
      },
    });

    if (!user || !user.isActive) {
      return notification;
    }

    if (user.expoPushToken) {
      await sendExpoPushMessage(user.expoPushToken, title, body, data);
    }

    // Regra de segurança (Bloco 4): nunca enviar e-mail (exceto código de verificação)
    // para conta com e-mail não verificado, nem e-mail promocional para quem descadastrou.
    const canSendEmail =
      sendEmail &&
      user.emailVerified === true &&
      (type !== 'PROMOTION' || user.marketingEmailsEnabled === true);

    if (canSendEmail) {
      try {
        const category = resolveNotificationEmailCategory(type, emailCategory);
        const unsubscribeUrl =
          type === 'PROMOTION'
            ? await buildUnsubscribeUrlForUser(userId)
            : undefined;

        await sendNotificationEmail({
          to: user.email,
          userName: user.name,
          subject: emailSubject || `HTEasy | ${title}`,
          title,
          body,
          ctaLabel,
          ctaUrl,
          category,
          unsubscribeUrl,
        });
      } catch (err) {
        console.error(
          '[HTEasy Notification] Error sending notification email:',
          redactForLog(err)
        );
      }
    }

    return notification;
  },

  async verifyUnsubscribe(token: string) {
    return verifyUnsubscribeToken(token);
  },

  async unsubscribe(token: string) {
    return consumeUnsubscribeToken(token);
  },

  async listForUser(userId: string, limit = 30) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      }),
      prisma.notification.count({
        where: { userId, readAt: null },
      }),
    ]);

    return { notifications, unreadCount };
  },

  async markAsRead(userId: string, notificationId: string) {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });

    if (!existing) {
      throw new AppError(
        'NOTIFICATION_NOT_FOUND',
        'Notifikasyon an pa jwenn.',
        404
      );
    }

    if (existing.readAt) {
      return existing;
    }

    return prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: new Date() },
    });
  },

  async markAllAsRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });

    return { updatedCount: result.count };
  },

  async registerPushToken(userId: string, expoPushToken: string | null) {
    await prisma.user.update({
      where: { id: userId },
      data: { expoPushToken },
    });

    return { saved: true };
  },

  async notifyOrderPaid(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        buyer: { select: { id: true, name: true } },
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

    if (!order) return;

    const frontendBase = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    const shortId = order.id.slice(0, 8).toUpperCase();

    const pickupSuffix =
      order.fulfillmentType === 'PICKUP' && order.pickupCode
        ? ` Kòd retrè ou a se ${order.pickupCode}.`
        : '';

    await this.createAndDispatch({
      userId: order.buyerId,
      type: 'ORDER_CONFIRMED',
      title: `Kòmand #${shortId} konfime`,
      body: `Peman ${formatUsd(order.totalCents)} pou kòmand #${shortId} la konfime. Vandè a ap prepare pwodwi ou yo.${pickupSuffix}`,
      data: {
        orderId: order.id,
        route: '/orders',
        pickupCode: order.pickupCode ?? null,
      },
      sendEmail: true,
      emailSubject: `HTEasy | Konfimasyon kòmand #${shortId}`,
      ctaLabel: 'Swiv kòmand mwen an',
      ctaUrl: `${frontendBase}/orders`,
    });

    const itemsBySeller = new Map<
      string,
      Array<{ title: string; quantity: number; subtotalCents: number }>
    >();

    for (const item of order.items) {
      const sellerId = item.product.sellerId;
      const list = itemsBySeller.get(sellerId) ?? [];
      list.push({
        title: item.product.title,
        quantity: item.quantity,
        subtotalCents: item.unitPriceCents * item.quantity,
      });
      itemsBySeller.set(sellerId, list);
    }

    for (const [sellerId, sellerItems] of itemsBySeller.entries()) {
      const sellerTotal = sellerItems.reduce(
        (acc, it) => acc + it.subtotalCents,
        0
      );
      const summaryText = sellerItems
        .map((it) => `${it.quantity}x ${it.title}`)
        .join(', ');

      const deliveryModeText =
        order.fulfillmentType === 'PICKUP'
          ? 'Retrè kay vandè a'
          : 'Livrezon nan adrès an Ayiti';

      await this.createAndDispatch({
        userId: sellerId,
        type: 'NEW_SALE',
        title: `Nouvo vant! Kòmand #${shortId}`,
        body: `Ou fè yon vant (${formatUsd(sellerTotal)}): ${summaryText}. Mòd: ${deliveryModeText}. Kontinye preparasyon an nan espas vandè a.`,
        data: {
          orderId: order.id,
          route: '/seller',
        },
        sendEmail: true,
        emailSubject: `HTEasy | Nouvo vant sou kont ou (#${shortId})`,
        ctaLabel: 'Jere kòmand la',
        ctaUrl: `${frontendBase}/seller`,
      });
    }
  },

  async notifyOrderProgress(params: {
    orderId: string;
    orderStatus?: string;
    shipmentStatus?: string;
    trackingCode?: string | null;
  }) {
    const order = await prisma.order.findUnique({
      where: { id: params.orderId },
      select: {
        id: true,
        buyerId: true,
        pickupCode: true,
      },
    });

    if (!order) return;

    const frontendBase = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    const shortId = order.id.slice(0, 8).toUpperCase();
    const stage = params.shipmentStatus || params.orderStatus || '';

    const stageMap: Record<string, { title: string; body: string }> = {
      PREPARING: {
        title: `Kòmand #${shortId} nan preparasyon`,
        body: `Vandè a kòmanse prepare pakè ou a pou kòmand #${shortId}.`,
      },
      SHIPPED: {
        title: `Kòmand #${shortId} voye!`,
        body: `Pakè ou a deja sou wout${params.trackingCode ? ` (Kòd swivi: ${params.trackingCode})` : ''}.`,
      },
      IN_TRANSIT: {
        title: `Pakè #${shortId} an transpò`,
        body: `Pakè ou a ap avanse nan transpò pou rive nan destinasyon li.`,
      },
      OUT_FOR_DELIVERY: {
        title: `Pakè #${shortId} soti pou livrezon jodi a`,
        body: `Livrezon an ap fèt byento. Kenbe telefòn ou pre pou resevwa pakè a.`,
      },
      DELIVERED: {
        title: `Kòmand #${shortId} livre avèk siksè`,
        body: `Pakè kòmand #${shortId} la konfime kòm livre. Mèsi paske ou achte sou HTEasy!`,
      },
      CANCELLED: {
        title: `Kòmand #${shortId} anile`,
        body: `Kòmand #${shortId} la anile. Verifye detay yo nan lis kòmand ou yo.`,
      },
    };

    const message = stageMap[stage];
    if (!message) return;

    await this.createAndDispatch({
      userId: order.buyerId,
      type: 'ORDER_STATUS_UPDATED',
      title: message.title,
      body: message.body,
      data: {
        orderId: order.id,
        stage,
        route: '/orders',
      },
      sendEmail: true,
      emailSubject: `HTEasy | ${message.title}`,
      ctaLabel: 'Wè detay kòmand la',
      ctaUrl: `${frontendBase}/orders`,
    });
  },
};