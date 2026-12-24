import crypto from 'node:crypto';
import { AppError } from './appError';

const ENCRYPTION_VERSION = 'v1';

function resolveEncryptionKey(): Buffer {
  const rawSecret =
    process.env.PAYOUT_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    (process.env.NODE_ENV !== 'production'
      ? 'hteasy-dev-payout-encryption-key'
      : '');

  if (!rawSecret || rawSecret.length < 16) {
    throw new AppError(
      'ENCRYPTION_NOT_CONFIGURED',
      'Kriptaj done peman yo pa konfigire sou sèvè a.',
      500
    );
  }

  return crypto.createHash('sha256').update(rawSecret).digest();
}

export function encryptSensitivePayload(payload: Record<string, unknown>): string {
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    ENCRYPTION_VERSION,
    iv.toString('hex'),
    authTag.toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

export function decryptSensitivePayload<T = Record<string, unknown>>(
  encoded: string
): T {
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== ENCRYPTION_VERSION) {
    throw new AppError(
      'INVALID_ENCRYPTED_PAYLOAD',
      'Done kripte yo pa valid.',
      500
    );
  }

  const key = resolveEncryptionKey();
  const iv = Buffer.from(parts[1], 'hex');
  const authTag = Buffer.from(parts[2], 'hex');
  const ciphertext = Buffer.from(parts[3], 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return JSON.parse(decrypted.toString('utf8')) as T;
}

export function extractLast4Digits(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length >= 4) {
    return digits.slice(-4);
  }
  const clean = value.replace(/\s+/g, '');
  return clean.slice(-4) || '0000';
}
