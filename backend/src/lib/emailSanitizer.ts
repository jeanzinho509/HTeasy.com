const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

const PROTOCOL_URL_PATTERN = /(https?|ftp):\/\//gi;
const INLINE_SCHEME_PATTERN = /\b(mailto|javascript|data|vbscript):/gi;
const BARE_DOMAIN_PATTERN =
  /\b(?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}\b/gi;

export function stripEmDashes(value: string): string {
  return value.replace(/\u2014/g, ' - ');
}

export function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"'`]/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

/**
 * Neutraliza URLs e domínios em texto fornecido por usuário para evitar que
 * clientes de e-mail transformem o conteúdo em links clicáveis (phishing).
 */
export function neutralizeUserLinksPlainText(value: string): string {
  const withoutEmDash = stripEmDashes(String(value));
  return withoutEmDash
    .replace(PROTOCOL_URL_PATTERN, '$1[:]//')
    .replace(INLINE_SCHEME_PATTERN, '$1[:]')
    .replace(BARE_DOMAIN_PATTERN, (match) => match.replace(/\./g, '[.]'));
}

/**
 * Escapa HTML e neutraliza links em texto inserido por usuários para uso seguro em templates HTML.
 */
export function neutralizeUserLinks(value: string): string {
  return escapeHtml(neutralizeUserLinksPlainText(value));
}

function getTrustedEmailOrigins(): Set<string> {
  const isProd = process.env.NODE_ENV === 'production';
  const rawList: string[] = [];

  if (process.env.FRONTEND_URL) {
    rawList.push(process.env.FRONTEND_URL);
  }
  if (process.env.CORS_ALLOWED_ORIGINS) {
    rawList.push(...process.env.CORS_ALLOWED_ORIGINS.split(','));
  }
  if (!isProd) {
    rawList.push('http://localhost:5173', 'http://127.0.0.1:5173');
  }

  const origins = new Set<string>();
  for (const entry of rawList) {
    const trimmed = entry.trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      } else if (
        !isProd &&
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignora entradas malformadas na env
    }
  }

  return origins;
}

/**
 * Permite apenas URLs de ação confiáveis pertencentes à allowlist (FRONTEND_URL / CORS_ALLOWED_ORIGINS),
 * usando https: (ou http://localhost / http://127.0.0.1 fora de produção).
 * Rejeita javascript:, data:, credenciais embutidas ou domínios externos arbitrários.
 */
export function sanitizeTrustedActionUrl(url: string): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const isAllowedProtocol =
    parsed.protocol === 'https:' ||
    (!isProd &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));

  if (!isAllowedProtocol) {
    return null;
  }

  const trustedOrigins = getTrustedEmailOrigins();
  if (!trustedOrigins.has(parsed.origin)) {
    return null;
  }

  return parsed.toString();
}

export function maskEmail(email: string): string {
  const trimmed = String(email || '').trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return '***';
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visiblePrefix}***@${domain}`;
}
