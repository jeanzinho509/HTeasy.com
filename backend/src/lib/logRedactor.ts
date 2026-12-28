import { maskEmail } from './emailSanitizer';

const SENSITIVE_KEY_FRAGMENTS = [
  'password',
  'token',
  'authorization',
  'cookie',
  'secret',
  'apikey',
  'api_key',
  'otp',
  'pickupcode',
  'pickup_code',
  'reseturl',
  'reset_url',
  'previewurl',
  'preview_url',
  'previewcode',
  'preview_code',
  'accountnumber',
  'account_number',
  'routingnumber',
  'routing_number',
  'documentnumber',
  'document_number',
  'encrypteddetails',
  'encrypted_details',
  'walletphone',
  'wallet_phone',
];

const EXACT_SENSITIVE_KEYS = new Set([
  'code',
  'oldcode',
  'newcode',
  'devoldcode',
  'devnewcode',
  'devverificationcode',
  'devreseturl',
]);

const EMAIL_KEY_SET = new Set(['email', 'to', 'recipient', 'newvalue', 'oldvalue']);

const PICKUP_CODE_PATTERN = /\bHTE-[A-Z0-9]{4,12}\b/gi;
const QUERY_SECRET_PATTERN =
  /([?&](?:token|code|secret|password|key|api_key|access_token|refresh_token)=)([^&\s"']+)/gi;
const INLINE_KEY_VALUE_SECRET_PATTERN =
  /\b((?:password|currentPassword|newPassword|token|refreshToken|accessToken|secret|cookie|authorization|apiKey|api_key|otp|pickupCode|accountNumber|documentNumber)\s*[=:]\s*)([^\s,;'"&]+)/gi;
const AUTH_SCHEME_PATTERN = /\b((?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]+/gi;
const JWT_PATTERN =
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const SIX_DIGIT_CODE_PATTERN = /\b\d{6}\b/g;
const EMAIL_PATTERN = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/-/g, '');
  if (EXACT_SENSITIVE_KEYS.has(normalized)) {
    return true;
  }
  return SENSITIVE_KEY_FRAGMENTS.some((fragment) =>
    normalized.includes(fragment.replace(/_/g, ''))
  );
}

export function redactString(input: string): string {
  return String(input)
    .replace(PICKUP_CODE_PATTERN, 'HTE-[REDACTED]')
    .replace(QUERY_SECRET_PATTERN, '$1[REDACTED]')
    .replace(INLINE_KEY_VALUE_SECRET_PATTERN, '$1[REDACTED]')
    .replace(AUTH_SCHEME_PATTERN, '$1[REDACTED]')
    .replace(JWT_PATTERN, '[REDACTED_JWT]')
    .replace(SIX_DIGIT_CODE_PATTERN, '[REDACTED_CODE]')
    .replace(EMAIL_PATTERN, (match) => maskEmail(match));
}

export function redactForLog(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactString(value);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (depth > 6) {
    return '[TRUNCATED]';
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Error) {
    const errRecord = value as Error & {
      code?: unknown;
      statusCode?: unknown;
    };
    const isProd = process.env.NODE_ENV === 'production';
    return {
      name: value.name,
      message: redactString(value.message),
      ...(errRecord.code !== undefined ? { code: String(errRecord.code) } : {}),
      ...(errRecord.statusCode !== undefined
        ? { statusCode: Number(errRecord.statusCode) }
        : {}),
      ...(!isProd && value.stack ? { stack: redactString(value.stack) } : {}),
    };
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (seen.has(value)) {
    return '[CIRCULAR]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactForLog(item, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const lowerKey = key.toLowerCase();
    if (isSensitiveKey(key)) {
      output[key] = '[REDACTED]';
      continue;
    }
    if (EMAIL_KEY_SET.has(lowerKey) && typeof entry === 'string') {
      output[key] = entry.includes('@') ? maskEmail(entry) : redactString(entry);
      continue;
    }
    output[key] = redactForLog(entry, depth + 1, seen);
  }

  return output;
}

export function formatSafeErrorLog(
  err: unknown,
  req?: { method?: string; path?: string; originalUrl?: string }
): Record<string, unknown> {
  const safePath = req?.path
    ? redactString(req.path)
    : req?.originalUrl
      ? redactString(req.originalUrl)
      : undefined;

  return {
    ...(req?.method ? { method: req.method } : {}),
    ...(safePath ? { path: safePath } : {}),
    error: redactForLog(err),
  };
}
