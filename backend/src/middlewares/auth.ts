import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { ACCESS_TOKEN_COOKIE } from '../lib/cookies';
import { extractJwtAal, getSupabaseAdmin } from '../lib/supabase';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        supabaseUserId: string;
        role: Role;
        emailVerified: boolean;
        twoFactorEnabled: boolean;
        aal: 'aal1' | 'aal2';
        accessToken: string;
      };
    }
  }
}

function extractAccessToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim() || null;
  }

  const cookieToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const token = extractAccessToken(req);

  if (!token) {
    return next(
      new AppError('UNAUTHORIZED', 'Ou dwe konekte pou fè aksyon sa a.', 401)
    );
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin.auth.getUser(token);

    if (error || !data?.user) {
      return next(
        new AppError(
          'INVALID_TOKEN',
          'Sesyon ou an ekspire oswa li pa valid.',
          401
        )
      );
    }

    const user = await prisma.user.findUnique({
      where: { supabaseUserId: data.user.id },
      select: {
        id: true,
        supabaseUserId: true,
        role: true,
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
      },
    });

    if (!user || !user.isActive || !user.supabaseUserId) {
      return next(
        new AppError(
          'INVALID_TOKEN',
          'Sesyon ou an ekspire oswa kont sa a pa aktif ankò.',
          401
        )
      );
    }

    req.user = {
      id: user.id,
      supabaseUserId: user.supabaseUserId,
      role: user.role,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      aal: extractJwtAal(token),
      accessToken: token,
    };

    return next();
  } catch {
    return next(
      new AppError('INVALID_TOKEN', 'Sesyon ou an ekspire oswa li pa valid.', 401)
    );
  }
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(
        new AppError('UNAUTHORIZED', 'Ou dwe konekte pou fè aksyon sa a.', 401)
      );
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          'FORBIDDEN',
          'Ou pa gen pèmisyon pou aksè resous sa a.',
          403
        )
      );
    }

    return next();
  };
}

export function requireVerifiedEmail(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  if (!req.user) {
    return next(
      new AppError('UNAUTHORIZED', 'Ou dwe konekte pou fè aksyon sa a.', 401)
    );
  }

  if (!req.user.emailVerified) {
    return next(
      new AppError(
        'EMAIL_NOT_VERIFIED',
        'Ou dwe verifye adrès imèl ou anvan ou fè aksyon sa a.',
        403
      )
    );
  }

  return next();
}

// Regra de segurança: 2FA obrigatório para SELLER e ADMIN
export function requireMfaForPrivileged(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  if (!req.user) {
    return next(
      new AppError('UNAUTHORIZED', 'Ou dwe konekte pou fè aksyon sa a.', 401)
    );
  }

  if (req.user.role === 'SELLER' || req.user.role === 'ADMIN') {
    if (!req.user.twoFactorEnabled) {
      return next(
        new AppError(
          'MFA_SETUP_REQUIRED',
          'Ou dwe aktive otantifikasyon de faktè (2FA) pou aksè espas vandè oswa administratè a.',
          403
        )
      );
    }

    if (req.user.aal !== 'aal2') {
      return next(
        new AppError(
          'MFA_VERIFICATION_REQUIRED',
          'Konfime kòd 2FA ou a pou kontinye nan sesyon sa a.',
          403
        )
      );
    }
  }

  return next();
}