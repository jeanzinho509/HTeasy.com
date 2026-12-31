import type { OrderStatus, Role } from '@prisma/client';
import { AppError } from '../lib/appError';
import { withRlsContext, type RlsActor } from '../lib/rls';
import { sellerService } from './seller.service';
import { recordAuditEvent, type AuditRequestContext } from './audit.service';

export const adminService = {
  async getOverview(actor: RlsActor) {
    return withRlsContext(actor, async (tx) => {
      const [
        totalUsers,
        totalSellers,
        totalProducts,
        totalCategories,
        totalOrders,
        revenueAgg,
      ] = await Promise.all([
        tx.user.count(),
        tx.user.count({ where: { role: 'SELLER' } }),
        tx.product.count(),
        tx.category.count(),
        tx.order.count(),
        tx.order.aggregate({
          where: { status: { not: 'CANCELLED' } },
          _sum: { totalCents: true, platformFeeCents: true },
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
    });
  },

  async listUsers(actor: RlsActor) {
    return withRlsContext(actor, async (tx) => {
      return tx.user.findMany({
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

    const { existing, updated } = await withRlsContext(
      { userId: actorId, role: 'ADMIN' },
      async (tx) => {
        const found = await tx.user.findUnique({
          where: { id: targetUserId },
        });

        if (!found) {
          throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
        }

        const nextUser = await tx.user.update({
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

        return { existing: found, updated: nextUser };
      }
    );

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

  async listOrders(actor: RlsActor) {
    return withRlsContext(actor, async (tx) => {
      return tx.order.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          buyer: {
            select: { id: true, name: true, email: true },
          },
          payment: true,
          shipment: true,
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  seller: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      });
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