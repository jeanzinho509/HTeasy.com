import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role?: 'BUYER' | 'SELLER';
}

interface LoginInput {
  email: string;
  password: string;
}

const publicUserSelect = {
  id: true,
  name: true,
  preferredName: true,
  username: true,
  email: true,
  phone: true,
  avatarUrl: true,
  taxAddress: true,
  role: true,
  preferredPaymentProvider: true,
  locationPermission: true,
  twoFactorEnabled: true,
  emailVerified: true,
  phoneVerified: true,
  cookieAnalytics: true,
  cookieMarketing: true,
  createdAt: true,
};

function signToken(userId: string, role: Role): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError('INTERNAL_ERROR', 'Konfigirasyon sekirite sèvè a manke.', 500);
  }

  const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign({ sub: userId, role }, secret, { expiresIn });
}

export const authService = {
  async register({ name, email, password, role = 'BUYER' }: RegisterInput) {
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      throw new AppError(
        'EMAIL_ALREADY_EXISTS',
        'Gen yon kont ki deja egziste ak imèl sa a.',
        409
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role,
      },
      select: publicUserSelect,
    });

    const token = signToken(user.id, user.role);
    return { user, token };
  },

  async login({ email, password }: LoginInput) {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new AppError(
        'INVALID_CREDENTIALS',
        'Imèl oswa modpas la pa kòrèk.',
        401
      );
    }

    if (!user.isActive) {
      throw new AppError(
        'ACCOUNT_DISABLED',
        'Kont sa a anile oswa dezaktive.',
        403
      );
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      throw new AppError(
        'INVALID_CREDENTIALS',
        'Imèl oswa modpas la pa kòrèk.',
        401
      );
    }

    const token = signToken(user.id, user.role);

    return {
      user: {
        id: user.id,
        name: user.name,
        preferredName: user.preferredName,
        username: user.username,
        email: user.email,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        taxAddress: user.taxAddress,
        role: user.role,
        preferredPaymentProvider: user.preferredPaymentProvider,
        locationPermission: user.locationPermission,
        twoFactorEnabled: user.twoFactorEnabled,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        cookieAnalytics: user.cookieAnalytics,
        cookieMarketing: user.cookieMarketing,
        createdAt: user.createdAt,
      },
      token,
    };
  },

  async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: publicUserSelect,
    });

    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    return user;
  },
};