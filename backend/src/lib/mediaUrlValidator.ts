import { AppError } from './appError';

const PRIVATE_IPV4_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower === 'localhost' || lower === '::1' || lower === '0:0:0:0:0:0:0:1') {
    return true;
  }
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  return PRIVATE_IPV4_PATTERNS.some((pattern) => pattern.test(lower));
}

function getConfiguredMediaAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const raw = process.env.MEDIA_ALLOWED_ORIGINS || '';
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignora entradas malformadas na env
    }
  }
  return origins;
}

/**
 * Valida se uma URL de mídia pertence exclusivamente às origens oficiais do HTeasy.
 * Bloqueia javascript:, data:, credenciais embutidas, IPs privados e domínios externos.
 */
export function isAllowedMediaUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const candidate = rawUrl.trim();
  if (!candidate || candidate.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return false;
  }

  // Bloqueia credenciais embutidas (user:pass@host)
  if (parsed.username || parsed.password) {
    return false;
  }

  // Bloqueia path traversal
  if (parsed.pathname.includes('..') || parsed.pathname.includes('\\')) {
    return false;
  }

  const isProd = process.env.NODE_ENV === 'production';

  // Desenvolvimento/teste: permite localhost/127.0.0.1 apenas sob /uploads/
  if (
    !isProd &&
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
    parsed.pathname.startsWith('/uploads/')
  ) {
    return true;
  }

  // Fora do caso dev /uploads/, exige estritamente HTTPS e proíbe IPs privados/loopback
  if (parsed.protocol !== 'https:') {
    return false;
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return false;
  }

  // 1. Cloudinary oficial do projeto
  if (parsed.origin === 'https://res.cloudinary.com') {
    const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    if (cloudName) {
      return parsed.pathname.startsWith(`/${cloudName}/`);
    }
    // Sem CLOUDINARY_CLOUD_NAME configurada (ex.: ambiente de teste), aceita res.cloudinary.com somente fora de produção ou se explicitamente listado em MEDIA_ALLOWED_ORIGINS
    if (!isProd && parsed.pathname.length > 1) {
      return true;
    }
  }

  // 2. Origens extras configuradas explicitamente (ex.: futuro Cloudflare R2 em domínio de mídia próprio)
  const extraOrigins = getConfiguredMediaAllowedOrigins();
  if (extraOrigins.has(parsed.origin)) {
    return true;
  }

  return false;
}

export function assertAllowedMediaUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!isAllowedMediaUrl(trimmed)) {
    throw new AppError(
      'UNTRUSTED_MEDIA_URL',
      'URL medya sa a pa soti nan yon sous ofisyèl HTEasy ki otorize.',
      400
    );
  }
  return trimmed;
}
