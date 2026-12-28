import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/appError';
import { redactForLog } from '../lib/logRedactor';

const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_TIMEOUT_MS = 5_000;

interface TurnstileVerifyResponse {
  success?: boolean;
  'error-codes'?: string[];
}

function getTurnstileSecret(): string {
  return (process.env.TURNSTILE_SECRET_KEY || '').trim();
}

export function isTurnstileRequired(): boolean {
  if (process.env.TURNSTILE_REQUIRED === 'true') {
    return true;
  }
  return (
    process.env.NODE_ENV === 'production' && getTurnstileSecret().length > 0
  );
}

function extractCaptchaToken(req: Request): string {
  const bodyToken =
    req.body && typeof (req.body as Record<string, unknown>).captchaToken === 'string'
      ? ((req.body as Record<string, unknown>).captchaToken as string).trim()
      : '';
  if (bodyToken) {
    return bodyToken;
  }

  const headerToken = req.headers['x-captcha-token'];
  if (typeof headerToken === 'string' && headerToken.trim().length > 0) {
    return headerToken.trim();
  }

  return '';
}

export async function verifyTurnstileToken(
  token: string,
  remoteIp?: string
): Promise<boolean> {
  const secret = getTurnstileSecret();
  if (!secret || !token) {
    return false;
  }

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  if (remoteIp) {
    form.set('remoteip', remoteIp);
  }

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    if (!response.ok) {
      return false;
    }

    const data = (await response.json()) as TurnstileVerifyResponse;
    return data.success === true;
  } catch (err) {
    console.warn('[HTEasy Captcha] Turnstile verification request failed', {
      error: redactForLog(err),
    });
    return false;
  }
}

export async function requireTurnstileCaptcha(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const token = extractCaptchaToken(req);
  const required = isTurnstileRequired();
  const hasWebOrigin = Boolean(req.headers.origin);
  const secret = getTurnstileSecret();

  // Compatibilidade com App Mobile (sem Origin de navegador) quando ainda não envia token:
  // permanece protegido por rate limit estrito até o PR 2/2.
  if (!token) {
    if (required && hasWebOrigin) {
      return next(
        new AppError(
          'CAPTCHA_FAILED',
          'Verifikasyon sekirite anti-wobo a echwe. Konfime epi eseye ankò.',
          400
        )
      );
    }
    return next();
  }

  // Se o cliente enviou um token e o segredo está configurado (ou o captcha é obrigatório), valida no Cloudflare Turnstile
  if (!required && !secret) {
    return next();
  }

  const valid = await verifyTurnstileToken(token, req.ip);
  if (!valid) {
    return next(
      new AppError(
        'CAPTCHA_FAILED',
        'Verifikasyon sekirite anti-wobo a echwe. Eseye ankò.',
        400
      )
    );
  }

  return next();
}
