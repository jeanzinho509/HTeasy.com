import crypto from 'node:crypto';
import { AppError } from './appError';

export const PRIVATE_DOC_URL_TTL_SECONDS = 120;

interface LocalDownloadPayload {
  docId: string;
  exp: number;
}

function getSigningSecret(): string {
  const configured =
    process.env.PRIVATE_DOC_SIGNING_SECRET?.trim() ||
    process.env.PAYOUT_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim();

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'PRIVATE_DOC_SIGNING_SECRET (or JWT_SECRET) must be configured in production.'
    );
  }

  return 'hteasy-dev-private-doc-signing-secret';
}

function signPayloadEncoded(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createSignedLocalDocumentToken(
  documentId: string,
  expiresInSeconds = PRIVATE_DOC_URL_TTL_SECONDS
): { token: string; expiresAt: Date } {
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const payload: LocalDownloadPayload = { docId: documentId, exp };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const signature = signPayloadEncoded(encodedPayload);
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: new Date(exp * 1000),
  };
}

export function verifySignedLocalDocumentToken(rawToken: string): LocalDownloadPayload {
  const trimmed = String(rawToken || '').trim();
  const dotIndex = trimmed.indexOf('.');
  if (dotIndex <= 0 || dotIndex !== trimmed.lastIndexOf('.')) {
    throw new AppError(
      'INVALID_SIGNED_URL',
      'Lyen dokiman an pa valid oswa li ekspire.',
      403
    );
  }

  const encodedPayload = trimmed.slice(0, dotIndex);
  const incomingSignature = trimmed.slice(dotIndex + 1);
  const expectedSignature = signPayloadEncoded(encodedPayload);

  const incomingBuf = Buffer.from(incomingSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');

  if (
    incomingBuf.length === 0 ||
    incomingBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(incomingBuf, expectedBuf)
  ) {
    throw new AppError(
      'INVALID_SIGNED_URL',
      'Lyen dokiman an pa valid oswa li ekspire.',
      403
    );
  }

  let payload: LocalDownloadPayload;
  try {
    payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as LocalDownloadPayload;
  } catch {
    throw new AppError(
      'INVALID_SIGNED_URL',
      'Lyen dokiman an pa valid oswa li ekspire.',
      403
    );
  }

  if (
    !payload ||
    typeof payload.docId !== 'string' ||
    typeof payload.exp !== 'number'
  ) {
    throw new AppError(
      'INVALID_SIGNED_URL',
      'Lyen dokiman an pa valid oswa li ekspire.',
      403
    );
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (payload.exp <= nowSeconds) {
    throw new AppError(
      'SIGNED_URL_EXPIRED',
      'Lyen dokiman an ekspire. Jenere yon nouvo lyen pou ouvri li.',
      403
    );
  }

  return payload;
}
