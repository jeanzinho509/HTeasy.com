import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { AppError } from './appError';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const KEY_PATTERN = /^[a-zA-Z0-9._:-]{8,128}$/;

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

export function extractIdempotencyKey(
  rawHeader: string | string[] | undefined
): string | null {
  if (rawHeader === undefined) return null;
  const value = (Array.isArray(rawHeader) ? rawHeader[0] : rawHeader).trim();
  if (!value) return null;

  if (!KEY_PATTERN.test(value)) {
    throw new AppError(
      'INVALID_IDEMPOTENCY_KEY',
      'Kle idempotans lan pa valid (8 a 128 karaktè alfanimerik).',
      400
    );
  }

  return value;
}

export async function runWithIdempotency<T>(params: {
  userId: string;
  scope: string;
  key: string | null;
  payload: unknown;
  successStatus: number;
  execute: () => Promise<T>;
}): Promise<{ status: number; body: T; replayed: boolean }> {
  const { userId, scope, key, payload, successStatus, execute } = params;

  if (!key) {
    const body = await execute();
    return { status: successStatus, body, replayed: false };
  }

  const requestHash = crypto
    .createHash('sha256')
    .update(stableStringify(payload))
    .digest('hex');

  const now = new Date();
  const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);

  // Remove chaves expiradas do mesmo trio antes de tentar reservar
  await prisma.idempotencyKey.deleteMany({
    where: {
      userId,
      scope,
      key,
      expiresAt: { lte: now },
    },
  });

  let reservedId: string;

  try {
    const created = await prisma.idempotencyKey.create({
      data: {
        userId,
        scope,
        key,
        requestHash,
        status: 'PROCESSING',
        expiresAt,
      },
      select: { id: true },
    });
    reservedId = created.id;
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      const existing = await prisma.idempotencyKey.findUnique({
        where: { userId_scope_key: { userId, scope, key } },
      });

      if (!existing) {
        throw new AppError(
          'IDEMPOTENCY_IN_PROGRESS',
          'Demann sa a deja ap trete. Tanpri tann kèk segonn.',
          409
        );
      }

      if (existing.requestHash !== requestHash) {
        throw new AppError(
          'IDEMPOTENCY_KEY_CONFLICT',
          'Kle idempotans sa a deja itilize pou yon lòt demann.',
          409
        );
      }

      if (existing.status === 'COMPLETED' && existing.responseBody !== null) {
        return {
          status: existing.responseStatus ?? successStatus,
          body: existing.responseBody as T,
          replayed: true,
        };
      }

      throw new AppError(
        'IDEMPOTENCY_IN_PROGRESS',
        'Demann sa a deja ap trete. Tanpri tann kèk segonn.',
        409
      );
    }

    throw err;
  }

  try {
    const body = await execute();
    const jsonBody = JSON.parse(JSON.stringify(body)) as Prisma.InputJsonValue;

    await prisma.idempotencyKey.update({
      where: { id: reservedId },
      data: {
        status: 'COMPLETED',
        responseStatus: successStatus,
        responseBody: jsonBody,
      },
    });

    return { status: successStatus, body, replayed: false };
  } catch (err) {
    // Libera a chave se a operação falhou antes de concluir (ex.: estoque insuficiente)
    await prisma.idempotencyKey
      .delete({ where: { id: reservedId } })
      .catch(() => {});
    throw err;
  }
}