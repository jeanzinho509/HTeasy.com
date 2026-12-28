export interface IdempotencySlot {
  key: string;
  signature: string;
}

function bytesToUuidV4(bytes: Uint8Array): string {
  const b = new Uint8Array(bytes);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (value) => value.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

export function createIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return bytesToUuidV4(bytes);
  }
  const bytes = new Uint8Array(16);
  const now = Date.now();
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = Math.floor((Math.random() * 256 + (now >> (i % 8))) % 256);
  }
  return bytesToUuidV4(bytes);
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeValue(entry);
      }
    }
    return sorted;
  }
  return value;
}

export function stablePayloadSignature(payload: unknown): string {
  return JSON.stringify(canonicalizeValue(payload));
}

export function resolveIdempotencyKey(
  slot: IdempotencySlot | null,
  payload: unknown
): IdempotencySlot {
  const signature = stablePayloadSignature(payload);
  if (slot && slot.signature === signature) {
    return slot;
  }
  return {
    key: createIdempotencyKey(),
    signature,
  };
}

interface AxiosLikeError {
  response?: {
    status?: number;
    data?: {
      code?: string;
      error?: {
        code?: string;
      };
    };
  };
}

export function extractApiErrorCode(err: unknown): string | undefined {
  const error = err as AxiosLikeError | undefined;
  return error?.response?.data?.code ?? error?.response?.data?.error?.code;
}

export function shouldResetIdempotencyKeyOnError(err: unknown): boolean {
  const error = err as AxiosLikeError | undefined;
  const response = error?.response;
  if (!response) {
    return false;
  }
  const status = response.status ?? 0;
  const code = extractApiErrorCode(err);

  if (status >= 500 || code === 'IDEMPOTENCY_IN_PROGRESS') {
    return false;
  }
  if (code === 'IDEMPOTENCY_KEY_CONFLICT') {
    return true;
  }
  return status >= 400 && status < 500;
}
