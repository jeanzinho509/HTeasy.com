import crypto from 'node:crypto';
import type { Request } from 'express';
import type { AuditAction, Prisma, Role } from '@prisma/client';
import { redactForLog } from '../lib/logRedactor';
import { withRlsContext, withSystemRlsContext, type RlsActor } from '../lib/rls';

export interface AuditRequestContext {
  ipHash?: string | null;
  userAgent?: string | null;
}

export interface RecordAuditEventInput {
  actorId?: string | null;
  actorRole?: Role | string | null;
  action: AuditAction;
  targetType: string;
  targetId?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
  tx?: Prisma.TransactionClient;
}

export interface ListAuditLogsFilters {
  action?: AuditAction;
  actorId?: string;
  targetType?: string;
  from?: Date;
  to?: Date;
  page?: number;
  limit?: number;
}

const MAX_USER_AGENT_LENGTH = 255;

export function hashIpAddress(rawIp?: string | null): string | null {
  if (!rawIp) return null;
  const cleaned = rawIp.trim();
  if (!cleaned) return null;
  const salt =
    process.env.AUDIT_IP_SALT ||
    process.env.JWT_SECRET ||
    'hteasy-audit-ip-salt';
  return crypto
    .createHash('sha256')
    .update(`${salt}:${cleaned}`)
    .digest('hex')
    .slice(0, 32);
}

export function sanitizeUserAgent(rawUa?: string | null): string | null {
  if (!rawUa) return null;
  const cleaned = rawUa.replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_USER_AGENT_LENGTH);
}

export function extractAuditContext(req?: Request): AuditRequestContext {
  if (!req) return {};
  const rawIp = req.ip || req.socket?.remoteAddress || null;
  const rawUa =
    typeof req.headers?.['user-agent'] === 'string'
      ? req.headers['user-agent']
      : null;

  return {
    ipHash: hashIpAddress(rawIp),
    userAgent: sanitizeUserAgent(rawUa),
  };
}

function sanitizeMetadata(
  metadata?: Record<string, unknown> | null
): Prisma.InputJsonValue | undefined {
  if (!metadata || typeof metadata !== 'object') {
    return undefined;
  }
  const redacted = redactForLog(metadata);
  if (!redacted || typeof redacted !== 'object') {
    return undefined;
  }
  return redacted as Prisma.InputJsonValue;
}

/**
 * Grava evento estruturado na trilha AuditLog passando metadata obrigatoriamente por redactForLog.
 * Nunca vaza segredos nem derruba o fluxo de negócio principal caso ocorra falha transitória.
 */
export async function recordAuditEvent(
  input: RecordAuditEventInput
): Promise<void> {
  const data: Prisma.AuditLogUncheckedCreateInput = {
    actorId: input.actorId ?? null,
    actorRole: input.actorRole ? String(input.actorRole) : null,
    action: input.action,
    targetType: input.targetType.trim().slice(0, 80),
    targetId: input.targetId ? String(input.targetId).slice(0, 120) : null,
    ipHash: input.ipHash ?? null,
    userAgent: sanitizeUserAgent(input.userAgent),
    metadata: sanitizeMetadata(input.metadata),
  };

  try {
    if (input.tx) {
      await input.tx.auditLog.create({ data });
      return;
    }

    await withSystemRlsContext(async (tx) => {
      await tx.auditLog.create({ data });
    });
  } catch (err) {
    console.error(
      '[HTEasy Audit] Failed to record audit event:',
      redactForLog({ action: input.action, targetType: input.targetType, err })
    );
  }
}

export const auditService = {
  recordAuditEvent,
  extractAuditContext,

  async listAuditLogs(actor: RlsActor, filters: ListAuditLogsFilters = {}) {
    const safePage = Math.max(1, Math.floor(filters.page ?? 1));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(filters.limit ?? 20)));

    const where: Prisma.AuditLogWhereInput = {
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.actorId ? { actorId: filters.actorId } : {}),
      ...(filters.targetType ? { targetType: filters.targetType } : {}),
      ...(filters.from || filters.to
        ? {
            createdAt: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    };

    return withRlsContext(actor, async (tx) => {
      const [logs, total] = await Promise.all([
        tx.auditLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (safePage - 1) * safeLimit,
          take: safeLimit,
          include: {
            actor: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        }),
        tx.auditLog.count({ where }),
      ]);

      return {
        logs,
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
