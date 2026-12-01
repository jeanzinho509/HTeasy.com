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
      new AppError('INTERNAL_ERROR', 'Konfigirasyon sekirite sèvè a manke.', 500)
    );
  }

  try {
    const decoded = jwt.verify(token, secret) as AuthPayload;
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return next(
        new AppError(
          'ACCOUNT_DISABLED',
          'Kont sa a dezaktive oswa li pa egziste ankò.',
          401
        )
      );
    }

    req.user = {
      id: user.id,
      role: user.role,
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