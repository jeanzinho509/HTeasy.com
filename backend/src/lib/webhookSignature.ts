import crypto from 'node:crypto';

const DEFAULT_TOLERANCE_SECONDS = 300; // 5 minutos anti-replay

export function signWebhookPayload(
  rawBody: Buffer | string,
  secret: string,
  timestampSeconds = Math.floor(Date.now() / 1000)
): { timestamp: string; signature: string } {
  const bodyStr = Buffer.isBuffer(rawBody)
    ? rawBody.toString('utf8')
    : rawBody;
  const timestamp = String(timestampSeconds);
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${bodyStr}`)
    .digest('hex');

  return {
    timestamp,
    signature: `sha256=${digest}`,
  };
}

export function verifyWebhookSignature(params: {
  rawBody: Buffer | undefined;
  signatureHeader: string | string[] | undefined;
  timestampHeader: string | string[] | undefined;
  secret: string | undefined;
  toleranceSeconds?: number;
}): boolean {
  const {
    rawBody,
    signatureHeader,
    timestampHeader,
    secret,
    toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
  } = params;

  if (!rawBody || !secret || !signatureHeader || !timestampHeader) {
    return false;
  }

  const rawSig = Array.isArray(signatureHeader)
    ? signatureHeader[0]
    : signatureHeader;
  const rawTs = Array.isArray(timestampHeader)
    ? timestampHeader[0]
    : timestampHeader;

  const parsedTs = Number.parseInt(rawTs.trim(), 10);
  if (!Number.isFinite(parsedTs)) {
    return false;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - parsedTs) > toleranceSeconds) {
    return false;
  }

  const receivedHex = rawSig.trim().startsWith('sha256=')
    ? rawSig.trim().slice(7)
    : rawSig.trim();

  if (!/^[a-f0-9]{64}$/i.test(receivedHex)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${parsedTs}.${rawBody.toString('utf8')}`)
    .digest('hex');

  const receivedBuf = Buffer.from(receivedHex.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  if (receivedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}