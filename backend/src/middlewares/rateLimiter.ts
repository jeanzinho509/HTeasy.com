import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import rateLimit, {
  ipKeyGenerator,
  MemoryStore,
  type RateLimitRequestHandler,
} from 'express-rate-limit';

interface LayeredLimiterOptions {
  windowMs: number;
  max: number;
  testEnvMaxVar?: string;
  message: string;
  code?: string;
  keyGenerator: (req: Request) => string;
  skipWhenUnforcedTest?: boolean;
  defaultUnforcedTestMax?: number;
}

const registeredStores: MemoryStore[] = [];

function normalizeClientIp(req: Request): string {
  const rawIp = req.ip || req.socket?.remoteAddress || '0.0.0.0';
  return ipKeyGenerator(rawIp);
}

function hashKeyPart(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

function extractNormalizedRecipient(req: Request): string | null {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object') return null;

  const candidate =
    typeof body.email === 'string'
      ? body.email
      : typeof body.newValue === 'string'
        ? body.newValue
        : null;

  if (!candidate) return null;
  const normalized = candidate.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

function isForcedStrictTest(): boolean {
  return (
    process.env.NODE_ENV === 'test' &&
    process.env.FORCE_STRICT_RATE_LIMIT === 'true'
  );
}

function resolveDynamicMax(options: LayeredLimiterOptions): number {
  if (isForcedStrictTest()) {
    const specific = options.testEnvMaxVar
      ? Number(process.env[options.testEnvMaxVar])
      : NaN;
    if (Number.isFinite(specific) && specific > 0) {
      return Math.floor(specific);
    }
    const generic = Number(process.env.RATE_LIMIT_TEST_MAX);
    if (Number.isFinite(generic) && generic > 0) {
      return Math.floor(generic);
    }
  }

  if (
    process.env.NODE_ENV === 'test' &&
    !isForcedStrictTest() &&
    options.defaultUnforcedTestMax
  ) {
    return options.defaultUnforcedTestMax;
  }

  return options.max;
}

export function createLayeredRateLimiter(
  options: LayeredLimiterOptions
): RateLimitRequestHandler {
  const store = new MemoryStore();
  registeredStores.push(store);

  return rateLimit({
    windowMs: options.windowMs,
    limit: () => resolveDynamicMax(options),
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    store,
    keyGenerator: (req: Request) => options.keyGenerator(req),
    skip: () =>
      Boolean(options.skipWhenUnforcedTest ?? true) &&
      process.env.NODE_ENV === 'test' &&
      !isForcedStrictTest(),
    handler: (_req: Request, res: Response) => {
      const retryAfterSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        code: options.code ?? 'RATE_LIMITED',
        message: options.message,
      });
    },
  });
}

export async function resetAllRateLimitersForTests(): Promise<void> {
  await Promise.all(registeredStores.map((store) => store.resetAll()));
}

export const apiLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  testEnvMaxVar: 'RATE_LIMIT_API_MAX',
  code: 'RATE_LIMITED',
  message:
    'Ou voye twòp demann. Tanpri tann kèk minit anvan ou eseye ankò.',
  keyGenerator: (req) => `api:ip:${normalizeClientIp(req)}`,
});

export const authLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  testEnvMaxVar: 'RATE_LIMIT_AUTH_MAX',
  code: 'RATE_LIMITED',
  message:
    'Twòp tantativ koneksyon oswa verifikasyon. Tanpri tann 15 minit anvan ou eseye ankò.',
  keyGenerator: (req) => `auth:ip:${normalizeClientIp(req)}`,
});

export const checkoutLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  defaultUnforcedTestMax: 500,
  skipWhenUnforcedTest: false,
  testEnvMaxVar: 'RATE_LIMIT_CHECKOUT_MAX',
  code: 'RATE_LIMITED',
  message: 'Ou fè twòp tantativ peman oswa kòmand. Tann kèk minit.',
  keyGenerator: (req) => {
    const ip = normalizeClientIp(req);
    return req.user?.id ? `checkout:user:${req.user.id}:ip:${ip}` : `checkout:ip:${ip}`;
  },
});

/**
 * Camada por IP + destinatário normalizado (e-mail/contato) para fluxos que disparam mensagens/códigos.
 */
export const recipientMessageLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  testEnvMaxVar: 'RATE_LIMIT_RECIPIENT_MAX',
  code: 'RATE_LIMITED',
  message:
    'Twòp demann mesaj pou menm destinasyon an. Tanpri tann kèk minit anvan ou eseye ankò.',
  keyGenerator: (req) => {
    const ip = normalizeClientIp(req);
    const recipient = extractNormalizedRecipient(req);
    if (!recipient) {
      return `rcpt:ip:${ip}:path:${req.path}`;
    }
    return `rcpt:ip:${ip}:target:${hashKeyPart(recipient)}:path:${req.path}`;
  },
});

/**
 * Camada global por destinatário normalizado (impede spam distribuído por múltiplos IPs contra o mesmo e-mail).
 */
export const recipientTargetLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  testEnvMaxVar: 'RATE_LIMIT_RECIPIENT_TARGET_MAX',
  code: 'RATE_LIMITED',
  message:
    'Twòp demann mesaj pou destinasyon sa a. Tanpri tann kèk minit anvan ou eseye ankò.',
  keyGenerator: (req) => {
    const recipient = extractNormalizedRecipient(req);
    if (!recipient) {
      return `rcpt-global:ip:${normalizeClientIp(req)}:path:${req.path}`;
    }
    return `rcpt-global:target:${hashKeyPart(recipient)}:path:${req.path}`;
  },
});

/**
 * Camada por conta autenticada + IP para ações sensíveis e disparos promocionais.
 */
export const accountActionLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  testEnvMaxVar: 'RATE_LIMIT_ACCOUNT_MAX',
  code: 'RATE_LIMITED',
  message:
    'Ou fè twòp aksyon sansib sou kont sa a. Tanpri tann kèk minit anvan ou eseye ankò.',
  keyGenerator: (req) => {
    const ip = normalizeClientIp(req);
    return req.user?.id
      ? `acct:user:${req.user.id}:ip:${ip}:path:${req.path}`
      : `acct:ip:${ip}:path:${req.path}`;
  },
});

/**
 * Limitador dedicado para uploads de mídia (20 uploads a cada 15 min por conta/IP).
 */
export const uploadLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  testEnvMaxVar: 'RATE_LIMIT_UPLOAD_MAX',
  code: 'RATE_LIMITED',
  message:
    'Ou depase limit telechajman fichye yo. Tanpri tann 15 minit anvan ou voye lòt fichye.',
  keyGenerator: (req) => {
    const ip = normalizeClientIp(req);
    return req.user?.id ? `upload:user:${req.user.id}:ip:${ip}` : `upload:ip:${ip}`;
  },
});

/**
 * Anti-raspagem no catálogo público (GET /api/products):
 * permite navegação rápida e paginação normal, mas trava coleta em massa automatizada.
 */
export const catalogAntiScrapingLimiter = createLayeredRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  testEnvMaxVar: 'RATE_LIMIT_CATALOG_MAX',
  code: 'RATE_LIMITED',
  message:
    'Twòp rekèt sou katalòg la an menm tan. Tanpri ralanti epi eseye ankò nan yon minit.',
  keyGenerator: (req) => {
    const ip = normalizeClientIp(req);
    return req.user?.id ? `catalog:user:${req.user.id}` : `catalog:ip:${ip}`;
  },
});

/**
 * Limitador público para rotas de descadastro de e-mail (sem exigir login).
 */
export const unsubscribeLimiter = createLayeredRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  testEnvMaxVar: 'RATE_LIMIT_UNSUBSCRIBE_MAX',
  code: 'RATE_LIMITED',
  message: 'Twòp tantativ sou lyen dezinbskripsyon an. Tanpri tann kèk minit.',
  keyGenerator: (req) => `unsub:ip:${normalizeClientIp(req)}`,
});