import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';

export interface AuthPayload {
  sub: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: Role;
        emailVerified: boolean;
      };
    }
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(
      new AppError('UNAUTHORIZED', 'Ou dwe konekte pou fè aksyon sa a.', 401)
    );
  }

  const token = authHeader.slice(7);
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    return next(
      new AppError(
        'INTERNAL_ERROR',
        'Konfigirasyon sekirite sèvè a manke.',
        500
      )
    );
  }

  try {
    const decoded = jwt.verify(token, secret) as AuthPayload;
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        role: true,
        isActive: true,
        emailVerified: true,
      },
    });

    if (!user || !user.isActive) {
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
      role: user.role,
      emailVerified: user.emailVerified,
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