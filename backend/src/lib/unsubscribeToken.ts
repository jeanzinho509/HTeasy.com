import crypto from 'node:crypto';
import { prisma } from './prisma';
import { AppError } from './appError';
import { maskEmail, sanitizeTrustedActionUrl } from './emailSanitizer';

const TOKEN_HEX_PATTERN = /^[a-f0-9]{64}$/i;

function getUnsubscribeSecret(): string {
  const configured =
    process.env.UNSUBSCRIBE_TOKEN_SECRET?.trim() ||
    process.env.PAYOUT_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim();

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'UNSUBSCRIBE_TOKEN_SECRET (or JWT_SECRET) must be configured in production.'
    );
  }

  return 'hteasy-dev-unsubscribe-secret-key';
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function constantTimeHexEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function deriveUnsubscribeToken(userId: string, tokenId: string): string {
  return crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(`hteasy-unsubscribe:${userId}:${tokenId}`)
    .digest('hex');
}

export async function getOrCreateUnsubscribeTokenForUser(
  userId: string
): Promise<string> {
  const existing = await prisma.emailUnsubscribeToken.findUnique({
    where: { userId },
    select: { id: true, userId: true },
  });

  if (existing) {
    return deriveUnsubscribeToken(existing.userId, existing.id);
  }

  const tokenId = crypto.randomUUID();
  const rawToken = deriveUnsubscribeToken(userId, tokenId);
  const tokenHash = sha256Hex(rawToken);

  try {
    await prisma.emailUnsubscribeToken.create({
      data: {
        id: tokenId,
        userId,
        tokenHash,
      },
    });
    return rawToken;
  } catch {
    // Corrida concorrente: reutiliza o token recém-criado para o mesmo usuário
    const created = await prisma.emailUnsubscribeToken.findUnique({
      where: { userId },
      select: { id: true, userId: true },
    });
    if (!created) {
      throw new AppError(
        'INTERNAL_ERROR',
        'Nou pa t ka jenere lyen dezinbskripsyon an.',
        500
      );
    }
    return deriveUnsubscribeToken(created.userId, created.id);
  }
}

export async function buildUnsubscribeUrlForUser(
  userId: string
): Promise<string> {
  const token = await getOrCreateUnsubscribeTokenForUser(userId);
  const frontendBase = (
    process.env.FRONTEND_URL || 'http://localhost:5173'
  ).replace(/\/+$/, '');
  const candidate = `${frontendBase}/unsubscribe?token=${encodeURIComponent(token)}`;
  const sanitized = sanitizeTrustedActionUrl(candidate);
  if (!sanitized) {
    throw new AppError(
      'UNTRUSTED_EMAIL_URL',
      'Lyen dezinbskripsyon an pa otorize.',
      400
    );
  }
  return sanitized;
}

async function resolveValidUnsubscribeRecord(rawToken: string) {
  const cleanToken = String(rawToken || '').trim();
  if (!TOKEN_HEX_PATTERN.test(cleanToken)) {
    throw new AppError(
      'INVALID_UNSUBSCRIBE_TOKEN',
      'Lyen dezinbskripsyon an pa valid oswa li ekspire.',
      400
    );
  }

  const incomingHash = sha256Hex(cleanToken);
  const record = await prisma.emailUnsubscribeToken.findUnique({
    where: { tokenHash: incomingHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          isActive: true,
          marketingEmailsEnabled: true,
        },
      },
    },
  });

  if (!record || !record.user || !record.user.isActive) {
    throw new AppError(
      'INVALID_UNSUBSCRIBE_TOKEN',
      'Lyen dezinbskripsyon an pa valid oswa li ekspire.',
      400
    );
  }

  const expectedToken = deriveUnsubscribeToken(record.userId, record.id);
  const hashMatches = constantTimeHexEquals(incomingHash, record.tokenHash);
  const tokenMatches = constantTimeHexEquals(cleanToken, expectedToken);

  if (!hashMatches || !tokenMatches) {
    throw new AppError(
      'INVALID_UNSUBSCRIBE_TOKEN',
      'Lyen dezinbskripsyon an pa valid oswa li ekspire.',
      400
    );
  }

  return record;
}

export async function verifyUnsubscribeToken(rawToken: string): Promise<{
  valid: true;
  maskedEmail: string;
  marketingEmailsEnabled: boolean;
}> {
  const record = await resolveValidUnsubscribeRecord(rawToken);
  return {
    valid: true,
    maskedEmail: maskEmail(record.user.email),
    marketingEmailsEnabled: record.user.marketingEmailsEnabled,
  };
}

export async function consumeUnsubscribeToken(rawToken: string): Promise<{
  unsubscribed: true;
}> {
  const record = await resolveValidUnsubscribeRecord(rawToken);
  await prisma.user.update({
    where: { id: record.userId },
    data: { marketingEmailsEnabled: false },
  });
  return { unsubscribed: true };
}
