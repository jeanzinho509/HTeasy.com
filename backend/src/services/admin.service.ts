import type { OrderStatus, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { sellerService } from './seller.service';
import { recordAuditEvent, type AuditRequestContext } from './audit.service';

export const adminService = {
  async getOverview() {
    const [
      totalUsers,
      totalSellers,
      totalProducts,
      totalCategories,
      totalOrders,
      revenueAgg,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'SELLER' } }),
      prisma.product.count(),
      prisma.category.count(),
      prisma.order.count(),
      prisma.order.aggregate({
        where: { status: { not: 'CANCELLED' } },
        _sum: { totalCents: true, platformFeeCents: true }
      }),
    ]);

    return {
      totalUsers,
      totalSellers,
      totalProducts,
      totalCategories,
      totalOrders,
      totalRevenueCents: revenueAgg._sum.totalCents ?? 0,
      totalPlatformFeesCents: revenueAgg._sum.platformFeeCents ?? 0,
    };
  },

  async listUsers() {
    return prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        _count: {
          select: {
            products: true,
            orders: true,
          },
        },
      },
    });
  },

  async updateUserRole(
    targetUserId: string,
    actorId: string,
    role: Role,
    auditCtx?: AuditRequestContext
  ) {
    if (targetUserId === actorId && role !== 'ADMIN') {
      throw new AppError(
        'CANNOT_DEMOTE_SELF',
        'Ou pa ka retire wòl administratè sou pwòp kont ou.',
        400
      );
    }

    const existing = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!existing) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: { role },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    await recordAuditEvent({
      actorId,
      actorRole: 'ADMIN',
      action: 'USER_ROLE_CHANGED',
      targetType: 'User',
      targetId: targetUserId,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        previousRole: existing.role,
        nextRole: role,
      },
    });

    return updated;
  },

  async listOrders() {
    return prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        buyer: {
          select: { id: true, name: true, email: true },
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                title: true,
                slug: true,
                payment: true,
                shipment: true,
                seller: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
  },

  async updateOrderStatus(orderId: string, actorId: string, status: OrderStatus) {
    return sellerService.updateOrderStatus(
      orderId,
      { id: actorId, role: 'ADMIN' },
      status
    );
  },
};