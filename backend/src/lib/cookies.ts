import crypto from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';

export const ACCESS_TOKEN_COOKIE = 'hteasy_access_token';
export const REFRESH_TOKEN_COOKIE = 'hteasy_refresh_token';
export const CSRF_TOKEN_COOKIE = 'hteasy_csrf_token';

function resolveCookieSecurity() {
  const isProd = process.env.NODE_ENV === 'production';
  const envSameSite = process.env.COOKIE_SAMESITE?.toLowerCase();
  const sameSite: 'lax' | 'strict' | 'none' =
    envSameSite === 'strict' || envSameSite === 'lax' || envSameSite === 'none'
      ? envSameSite
      : isProd
        ? 'none'
        : 'lax';
  const secure = sameSite === 'none' ? true : isProd;

  return { sameSite, secure };
}

function baseCookieOptions(path: string, maxAge?: number): CookieOptions {
  const { sameSite, secure } = resolveCookieSecurity();
  return {
    httpOnly: true,
    secure,
    sameSite,
    path,
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken?: string | null }
): string {
  const csrfToken = generateCsrfToken();

  // Access token curto (1 hora)
  res.cookie(
    ACCESS_TOKEN_COOKIE,
    tokens.accessToken,
    baseCookieOptions('/api', 60 * 60 * 1000)
  );

  // Refresh token enviado somente nas rotas /api/auth
  if (tokens.refreshToken) {
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      tokens.refreshToken,
      baseCookieOptions('/api/auth', 14 * 24 * 60 * 60 * 1000)
    );
  }

  // Cookie anti-CSRF HttpOnly comparado com o cabeçalho X-CSRF-Token
  res.cookie(
    CSRF_TOKEN_COOKIE,
    csrfToken,
    baseCookieOptions('/api', 14 * 24 * 60 * 60 * 1000)
  );

  return csrfToken;
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const existing = req.cookies?.[CSRF_TOKEN_COOKIE];
  if (typeof existing === 'string' && existing.length >= 32) {
    return existing;
  }

  const csrfToken = generateCsrfToken();
  res.cookie(
    CSRF_TOKEN_COOKIE,
    csrfToken,
    baseCookieOptions('/api', 14 * 24 * 60 * 60 * 1000)
  );
  return csrfToken;
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE, baseCookieOptions('/api'));
  res.clearCookie(REFRESH_TOKEN_COOKIE, baseCookieOptions('/api/auth'));
  res.clearCookie(CSRF_TOKEN_COOKIE, baseCookieOptions('/api'));
}