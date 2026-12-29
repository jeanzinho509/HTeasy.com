import crypto from 'node:crypto';
import type { AdminExportFormat, AdminExportScope } from '@prisma/client';
import { AppError } from '../lib/appError';
import { withRlsContext, type RlsActor } from '../lib/rls';
import {
  recordAuditEvent,
  type AuditRequestContext,
} from './audit.service';

export const ADMIN_EXPORT_TTL_SECONDS = 300; // 5 minutos
const MAX_EXPORT_RECORDS = 500;
const CSV_FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeHexEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Neutraliza CSV Injection (Excel/Sheets formula injection) escapando valores
 * que iniciam com '=', '+', '-', '@', TAB ou CR com aspa simples antes da serialização RFC 4180.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  let str =
    value instanceof Date
      ? value.toISOString()
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);

  if (CSV_FORMULA_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export function serializeRowsToCsv(
  headers: string[],
  rows: Array<Record<string, unknown>>
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h])).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export const adminExportService = {
  async listRecentExports(actor: RlsActor) {
    return withRlsContext(actor, async (tx) => {
      const exports = await tx.adminDataExport.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          scope: true,
          format: true,
          recordCount: true,
          expiresAt: true,
          downloadedAt: true,
          createdAt: true,
          requestedBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });
      return exports;
    });
  },

  async createExport(
    actor: RlsActor,
    input: { scope: AdminExportScope; format: AdminExportFormat },
    auditCtx?: AuditRequestContext
  ) {
    const downloadToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(downloadToken);
    const expiresAt = new Date(Date.now() + ADMIN_EXPORT_TTL_SECONDS * 1000);

    const created = await withRlsContext(actor, async (tx) => {
      return tx.adminDataExport.create({
        data: {
          requestedById: actor.userId,
          scope: input.scope,
          format: input.format,
          tokenHash,
          expiresAt,
        },
        select: {
          id: true,
          scope: true,
          format: true,
          recordCount: true,
          expiresAt: true,
          downloadedAt: true,
          createdAt: true,
        },
      });
    });

    await recordAuditEvent({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'ADMIN_DATA_EXPORTED',
      targetType: 'AdminDataExport',
      targetId: created.id,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        scope: created.scope,
        format: created.format,
        expiresAt: created.expiresAt.toISOString(),
      },
    });

    return {
      export: {
        ...created,
        expiresInSeconds: ADMIN_EXPORT_TTL_SECONDS,
      },
      downloadToken,
    };
  },

  async downloadExport(actor: RlsActor, exportId: string, rawToken: string) {
    if (!rawToken || rawToken.trim().length < 16) {
      throw new AppError(
        'INVALID_EXPORT_TOKEN',
        'Lyen ekspòtasyon an pa valid.',
        403
      );
    }

    const incomingHash = sha256(rawToken.trim());
    const now = new Date();

    return withRlsContext(actor, async (tx) => {
      const record = await tx.adminDataExport.findUnique({
        where: { id: exportId },
      });

      if (!record) {
        throw new AppError(
          'EXPORT_NOT_FOUND',
          'Ekspòtasyon ou chèche a pa jwenn.',
          404
        );
      }

      if (!timingSafeHexEquals(incomingHash, record.tokenHash)) {
        throw new AppError(
          'INVALID_EXPORT_TOKEN',
          'Lyen ekspòtasyon an pa valid.',
          403
        );
      }

      if (record.expiresAt <= now) {
        throw new AppError(
          'EXPORT_LINK_EXPIRED',
          'Lyen ekspòtasyon an ekspire. Kreye yon nouvo ekspòtasyon.',
          403
        );
      }

      if (record.downloadedAt !== null) {
        throw new AppError(
          'EXPORT_ALREADY_USED',
          'Lyen ekspòtasyon sa a deja itilize yon fwa.',
          403
        );
      }

      // Consumo atômico de uso único
      const claimed = await tx.adminDataExport.updateMany({
        where: {
          id: exportId,
          downloadedAt: null,
          expiresAt: { gt: now },
        },
        data: { downloadedAt: now },
      });

      if (claimed.count === 0) {
        throw new AppError(
          'EXPORT_ALREADY_USED',
          'Lyen ekspòtasyon sa a deja itilize oswa li ekspire.',
          403
        );
      }

      let headers: string[] = [];
      let rows: Array<Record<string, unknown>> = [];

      if (record.scope === 'ORDERS_SUMMARY') {
        const orders = await tx.order.findMany({
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_RECORDS,
          select: {
            id: true,
            status: true,
            fulfillmentType: true,
            subtotalCents: true,
            discountCents: true,
            shippingCents: true,
            platformFeeCents: true,
            totalCents: true,
            createdAt: true,
          },
        });
        headers = [
          'id',
          'status',
          'fulfillmentType',
          'subtotalCents',
          'discountCents',
          'shippingCents',
          'platformFeeCents',
          'totalCents',
          'createdAt',
        ];
        rows = orders.map((o) => ({
          ...o,
          createdAt: o.createdAt.toISOString(),
        }));
      } else if (record.scope === 'WITHDRAWALS_SUMMARY') {
        const withdrawals = await tx.withdrawalRequest.findMany({
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_RECORDS,
          select: {
            id: true,
            sellerId: true,
            channel: true,
            amountCents: true,
            currency: true,
            status: true,
            reviewedAt: true,
            processedAt: true,
            createdAt: true,
            payoutAccount: {
              select: {
                accountLast4: true,
                accountLabel: true,
              },
            },
          },
        });
        headers = [
          'id',
          'sellerId',
          'channel',
          'amountCents',
          'currency',
          'status',
          'accountLast4',
          'accountLabel',
          'reviewedAt',
          'processedAt',
          'createdAt',
        ];
        rows = withdrawals.map((w) => ({
          id: w.id,
          sellerId: w.sellerId,
          channel: w.channel,
          amountCents: w.amountCents,
          currency: w.currency,
          status: w.status,
          accountLast4: w.payoutAccount.accountLast4,
          accountLabel: w.payoutAccount.accountLabel,
          reviewedAt: w.reviewedAt ? w.reviewedAt.toISOString() : '',
          processedAt: w.processedAt ? w.processedAt.toISOString() : '',
          createdAt: w.createdAt.toISOString(),
        }));
      } else {
        const logs = await tx.auditLog.findMany({
          orderBy: { createdAt: 'desc' },
          take: MAX_EXPORT_RECORDS,
          select: {
            id: true,
            actorId: true,
            actorRole: true,
            action: true,
            targetType: true,
            targetId: true,
            ipHash: true,
            createdAt: true,
          },
        });
        headers = [
          'id',
          'actorId',
          'actorRole',
          'action',
          'targetType',
          'targetId',
          'ipHash',
          'createdAt',
        ];
        rows = logs.map((l) => ({
          id: l.id,
          actorId: l.actorId ?? '',
          actorRole: l.actorRole ?? '',
          action: l.action,
          targetType: l.targetType,
          targetId: l.targetId ?? '',
          ipHash: l.ipHash ?? '',
          createdAt: l.createdAt.toISOString(),
        }));
      }

      await tx.adminDataExport.update({
        where: { id: exportId },
        data: { recordCount: rows.length },
      });

      const stamp = now.toISOString().slice(0, 10);
      const scopeSlug = record.scope.toLowerCase();

      if (record.format === 'CSV') {
        const csvContent = serializeRowsToCsv(headers, rows);
        return {
          filename: `hteasy-${scopeSlug}-${stamp}.csv`,
          contentType: 'text/csv; charset=utf-8',
          payload: csvContent,
          recordCount: rows.length,
        };
      }

      return {
        filename: `hteasy-${scopeSlug}-${stamp}.json`,
        contentType: 'application/json; charset=utf-8',
        payload: JSON.stringify(
          {
            exportId: record.id,
            scope: record.scope,
            exportedAt: now.toISOString(),
            recordCount: rows.length,
            records: rows,
          },
          null,
          2
        ),
        recordCount: rows.length,
      };
    });
  },
};
