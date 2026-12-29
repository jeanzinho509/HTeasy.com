import type { Prisma } from '@prisma/client';
import { getPlatformFeePercent } from '../lib/pricing';
import { withRlsContext, type RlsActor } from '../lib/rls';

export const ESCROW_CONTEST_WINDOW_DAYS = 7;
export const ESCROW_AUTO_RELEASE_DAYS = 8;

const DAY_MS = 24 * 60 * 60 * 1000;

export type EscrowReleaseReason =
  | 'BUYER_CONFIRMED_RECEIPT'
  | 'PICKUP_CODE_VERIFIED'
  | 'ADMIN_MARKED_DELIVERED'
  | 'AUTO_RELEASE_8_DAYS'
  | 'DISPUTE_REJECTED_MATURED';

export function computeAutoReleaseDate(fromDate: Date): Date {
  return new Date(fromDate.getTime() + ESCROW_AUTO_RELEASE_DAYS * DAY_MS);
}

async function ensureSellerWallet(
  tx: Prisma.TransactionClient,
  sellerId: string
) {
  return tx.sellerWallet.upsert({
    where: { userId: sellerId },
    create: {
      userId: sellerId,
      currency: 'USD',
      heldCents: 0,
      availableCents: 0,
      totalWithdrawnCents: 0,
    },
    update: {},
  });
}

export const escrowService = {
  /**
   * Cria lançamentos de Escrow retidos (HELD) agrupados por vendedor quando o pedido é pago.
   * Idempotente por (orderId, sellerId).
   */
  async createEntriesForPaidOrder(
    tx: Prisma.TransactionClient,
    orderId: string
  ) {
    const items = await tx.orderItem.findMany({
      where: { orderId },
      select: {
        quantity: true,
        unitPriceCents: true,
        product: { select: { sellerId: true } },
      },
    });

    if (items.length === 0) return [];

    const grossBySeller = new Map<string, number>();
    for (const item of items) {
      const sellerId = item.product.sellerId;
      const lineTotal = item.unitPriceCents * item.quantity;
      grossBySeller.set(sellerId, (grossBySeller.get(sellerId) ?? 0) + lineTotal);
    }

    const feePercent = getPlatformFeePercent();
    const createdEntries = [];

    for (const [sellerId, grossCents] of grossBySeller.entries()) {
      const existing = await tx.escrowEntry.findUnique({
        where: { orderId_sellerId: { orderId, sellerId } },
      });
      if (existing) {
        createdEntries.push(existing);
        continue;
      }

      const platformFeeCents = Math.round((grossCents * feePercent) / 100);
      const netCents = Math.max(0, grossCents - platformFeeCents);

      await ensureSellerWallet(tx, sellerId);

      const entry = await tx.escrowEntry.create({
        data: {
          orderId,
          sellerId,
          grossCents,
          platformFeeCents,
          netCents,
          status: 'HELD',
          releaseAt: null,
        },
      });

      await tx.sellerWallet.update({
        where: { userId: sellerId },
        data: {
          heldCents: { increment: netCents },
        },
      });

      createdEntries.push(entry);
    }

    return createdEntries;
  },

  /**
   * Agenda a liberação automática para 8 dias após o envio (7 dias de contestação + 1).
   */
  async scheduleAutoReleaseOnShipment(
    tx: Prisma.TransactionClient,
    orderId: string,
    shippedAt: Date
  ) {
    const releaseAt = computeAutoReleaseDate(shippedAt);

    await tx.escrowEntry.updateMany({
      where: {
        orderId,
        status: 'HELD',
        releaseAt: null,
      },
      data: { releaseAt },
    });
  },

  /**
   * Libera imediatamente o saldo retido (HELD -> RELEASED) após prova de entrega/retirada.
   * Nunca libera entradas em disputa (DISPUTED) ou já reembolsadas/liberadas.
   */
  async releaseOrderEscrow(
    tx: Prisma.TransactionClient,
    orderId: string,
    reason: EscrowReleaseReason
  ) {
    const entries = await tx.escrowEntry.findMany({
      where: {
        orderId,
        status: 'HELD',
      },
    });

    if (entries.length === 0) return 0;

    const now = new Date();
    let releasedCount = 0;

    for (const entry of entries) {
      const updated = await tx.escrowEntry.updateMany({
        where: {
          id: entry.id,
          status: 'HELD',
        },
        data: {
          status: 'RELEASED',
          releasedAt: now,
          releaseReason: reason,
        },
      });

      if (updated.count === 1) {
        const wallet = await ensureSellerWallet(tx, entry.sellerId);
        const nextHeld = Math.max(0, wallet.heldCents - entry.netCents);
        await tx.sellerWallet.update({
          where: { userId: entry.sellerId },
          data: {
            heldCents: nextHeld,
            availableCents: { increment: entry.netCents },
          },
        });
        releasedCount += 1;
      }
    }

    return releasedCount;
  },

  /**
   * Reconcilia no servidor qualquer lançamento HELD cuja janela de 8 dias já venceu
   * (sem disputa/reembolso pendente) movendo heldCents -> availableCents atomicamente.
   */
  async reconcileMaturedEntriesForSeller(
    sellerId: string,
    actor?: RlsActor
  ) {
    const now = new Date();

    return withRlsContext(
      actor ?? { userId: sellerId, role: 'SELLER' },
      async (tx) => {
        const matured = await tx.escrowEntry.findMany({
          where: {
            sellerId,
            status: 'HELD',
            releaseAt: { lte: now },
            order: {
              status: { not: 'CANCELLED' },
              OR: [
                { refundRequest: null },
                {
                  refundRequest: {
                    status: { notIn: ['PENDING_ADMIN', 'AUTO_APPROVED', 'APPROVED'] },
                  },
                },
              ],
            },
          },
        });

        if (matured.length === 0) return 0;

        await ensureSellerWallet(tx, sellerId);

        let releasedCents = 0;
        let releasedCount = 0;

        for (const entry of matured) {
          const updated = await tx.escrowEntry.updateMany({
            where: {
              id: entry.id,
              status: 'HELD',
            },
            data: {
              status: 'RELEASED',
              releasedAt: now,
              releaseReason: 'AUTO_RELEASE_8_DAYS',
            },
          });

          if (updated.count === 1) {
            releasedCents += entry.netCents;
            releasedCount += 1;
          }
        }

        if (releasedCents > 0) {
          const wallet = await tx.sellerWallet.findUniqueOrThrow({
            where: { userId: sellerId },
          });
          await tx.sellerWallet.update({
            where: { userId: sellerId },
            data: {
              heldCents: Math.max(0, wallet.heldCents - releasedCents),
              availableCents: { increment: releasedCents },
            },
          });
        }

        return releasedCount;
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },

  /**
   * Congela entradas HELD quando o comprador abre solicitação de reembolso (impede liberação automática).
   */
  async markOrderEscrowDisputed(
    tx: Prisma.TransactionClient,
    orderId: string
  ) {
    await tx.escrowEntry.updateMany({
      where: {
        orderId,
        status: 'HELD',
      },
      data: {
        status: 'DISPUTED',
      },
    });
  },

  /**
   * Restaura entradas DISPUTED quando o admin rejeita o reembolso.
   * Se o pedido já foi confirmado entregue ou já passou dos 8 dias, libera imediatamente.
   */
  async restoreDisputedEscrow(
    tx: Prisma.TransactionClient,
    orderId: string,
    shouldReleaseImmediately: boolean
  ) {
    const now = new Date();
    const disputed = await tx.escrowEntry.findMany({
      where: {
        orderId,
        status: 'DISPUTED',
      },
    });

    for (const entry of disputed) {
      const matured =
        shouldReleaseImmediately ||
        (entry.releaseAt !== null && entry.releaseAt <= now);

      if (matured) {
        const updated = await tx.escrowEntry.updateMany({
          where: { id: entry.id, status: 'DISPUTED' },
          data: {
            status: 'RELEASED',
            releasedAt: now,
            releaseReason: 'DISPUTE_REJECTED_MATURED',
          },
        });

        if (updated.count === 1) {
          const wallet = await ensureSellerWallet(tx, entry.sellerId);
          await tx.sellerWallet.update({
            where: { userId: entry.sellerId },
            data: {
              heldCents: Math.max(0, wallet.heldCents - entry.netCents),
              availableCents: { increment: entry.netCents },
            },
          });
        }
      } else {
        await tx.escrowEntry.updateMany({
          where: { id: entry.id, status: 'DISPUTED' },
          data: { status: 'HELD' },
        });
      }
    }
  },

  /**
   * Estorna lançamentos de escrow quando um pedido é reembolsado.
   * Idempotente: entradas já REFUNDED são ignoradas.
   */
  async reverseOrderEscrowForRefund(
    tx: Prisma.TransactionClient,
    orderId: string
  ) {
    const entries = await tx.escrowEntry.findMany({
      where: {
        orderId,
        status: { in: ['HELD', 'DISPUTED', 'RELEASED'] },
      },
    });

    if (entries.length === 0) return;

    const now = new Date();

    for (const entry of entries) {
      const updated = await tx.escrowEntry.updateMany({
        where: {
          id: entry.id,
          status: entry.status,
        },
        data: {
          status: 'REFUNDED',
          refundedAt: now,
        },
      });

      if (updated.count === 1) {
        const wallet = await ensureSellerWallet(tx, entry.sellerId);
        if (entry.status === 'HELD' || entry.status === 'DISPUTED') {
          await tx.sellerWallet.update({
            where: { userId: entry.sellerId },
            data: {
              heldCents: Math.max(0, wallet.heldCents - entry.netCents),
            },
          });
        } else if (entry.status === 'RELEASED') {
          await tx.sellerWallet.update({
            where: { userId: entry.sellerId },
            data: {
              availableCents: Math.max(0, wallet.availableCents - entry.netCents),
            },
          });
        }
      }
    }
  },

  async listSellerEntries(
    sellerId: string,
    page = 1,
    limit = 20,
    status?: 'HELD' | 'DISPUTED' | 'RELEASED' | 'REFUNDED',
    actor?: RlsActor
  ) {
    const resolvedActor: RlsActor = actor ?? { userId: sellerId, role: 'SELLER' };
    await this.reconcileMaturedEntriesForSeller(sellerId, resolvedActor);

    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
    const where: Prisma.EscrowEntryWhereInput = {
      sellerId,
      ...(status ? { status } : {}),
    };

    return withRlsContext(resolvedActor, async (tx) => {
      const [entries, total] = await Promise.all([
        tx.escrowEntry.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (safePage - 1) * safeLimit,
          take: safeLimit,
          select: {
            id: true,
            orderId: true,
            grossCents: true,
            platformFeeCents: true,
            netCents: true,
            status: true,
            releaseAt: true,
            releasedAt: true,
            releaseReason: true,
            refundedAt: true,
            createdAt: true,
            order: {
              select: {
                id: true,
                status: true,
                fulfillmentType: true,
                createdAt: true,
              },
            },
          },
        }),
        tx.escrowEntry.count({ where }),
      ]);

      return {
        entries,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total,
          totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        },
      };
    });
  },
};
