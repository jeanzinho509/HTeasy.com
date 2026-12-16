import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import {
  sendPasswordResetEmail,
  sendEmailVerificationCode,
} from '../lib/mailer';

interface RegisterInput {
  name: string;
  email: string;
  phone?: string;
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
} as const;

function signToken(userId: string, role: Role): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(
      'INTERNAL_ERROR',
      'Konfigirasyon sekirite sèvè a manke.',
      500
    );
  }

  const expiresIn = (process.env.JWT_EXPIRES_IN ||
    '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign({ sub: userId, role }, secret, { expiresIn });
}

async function issueEmailVerificationCode(
  user: { id: string; name: string; email: string },
  options: { enforceCooldown?: boolean } = {}
) {
  if (options.enforceCooldown) {
    const recentCode = await prisma.emailVerificationCode.findFirst({
      where: {
        userId: user.id,
        createdAt: { gt: new Date(Date.now() - 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (recentCode) {
      throw new AppError(
        'VERIFICATION_COOLDOWN',
        'Tanpri tann 1 minit anvan ou mande yon nouvo kòd.',
        429
      );
    }
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationCode.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.emailVerificationCode.create({
      data: {
        userId: user.id,
        codeHash,
        expiresAt,
      },
    });
  });

  const mailResult = await sendEmailVerificationCode({
    to: user.email,
    userName: user.name,
    code,
  });

  const isDevMode = process.env.NODE_ENV !== 'production';
  return {
    delivered: mailResult.delivered,
    ...(isDevMode && !mailResult.delivered
      ? { devVerificationCode: mailResult.previewCode }
      : {}),
  };
}

export const authService = {
  async register({
    name,
    email,
    phone,
    password,
    role = 'BUYER',
  }: RegisterInput) {
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = phone?.trim() ? phone.trim() : null;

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
        phone: normalizedPhone,
        passwordHash,
        role,
      },
      select: publicUserSelect,
    });

    const token = signToken(user.id, user.role);

    let devVerificationCode: string | undefined;
    try {
      const verification = await issueEmailVerificationCode({
        id: user.id,
        name: user.name,
        email: user.email,
      });
      devVerificationCode = verification.devVerificationCode;
    } catch (mailError) {
      console.error(
        '[authService.register] Usuário criado, mas falhou o envio do código por e-mail:',
        mailError
      );
    }

    return {
      user,
      token,
      requiresEmailVerification: true,
      ...(devVerificationCode ? { devVerificationCode } : {}),
    };
  },

  async verifyEmail(email: string, code: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { ...publicUserSelect, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppError(
        'INVALID_OR_EXPIRED_CODE',
        'Kòd verifikasyon an pa valid oswa li ekspire.',
        400
      );
    }

    if (user.emailVerified) {
      const { isActive: _ignored, ...safeUser } = user;
      const token = signToken(safeUser.id, safeUser.role);
      return { verified: true, user: safeUser, token };
    }

    const latestCode = await prisma.emailVerificationCode.findFirst({
      where: {
        userId: user.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!latestCode) {
      throw new AppError(
        'INVALID_OR_EXPIRED_CODE',
        'Kòd verifikasyon an pa valid oswa li ekspire.',
        400
      );
    }

    const incomingHash = crypto
      .createHash('sha256')
      .update(cleanCode)
      .digest('hex');

    const isMatch =
      incomingHash.length === latestCode.codeHash.length &&
      crypto.timingSafeEqual(
        Buffer.from(incomingHash, 'hex'),
        Buffer.from(latestCode.codeHash, 'hex')
      );

    if (!isMatch) {
      const nextAttempts = latestCode.attempts + 1;
      await prisma.emailVerificationCode.update({
        where: { id: latestCode.id },
        data: {
          attempts: nextAttempts,
          ...(nextAttempts >= 5 ? { usedAt: new Date() } : {}),
        },
      });

      throw new AppError(
        'INVALID_OR_EXPIRED_CODE',
        'Kòd verifikasyon an pa kòrèk.',
        400
      );
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      await tx.emailVerificationCode.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      return tx.user.update({
        where: { id: user.id },
        data: { emailVerified: true },
        select: publicUserSelect,
      });
    });

    const token = signToken(updatedUser.id, updatedUser.role);

    return {
      verified: true,
      user: updatedUser,
      token,
    };
  },

  async resendVerificationCode(email: string) {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      return { sent: true };
    }

    if (user.emailVerified) {
      return { sent: true, alreadyVerified: true };
    }

    const verification = await issueEmailVerificationCode(
      { id: user.id, name: user.name, email: user.email },
      { enforceCooldown: true }
    );

    return {
      sent: true,
      ...(verification.devVerificationCode
        ? { devVerificationCode: verification.devVerificationCode }
        : {}),
    };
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

  async requestPasswordReset(email: string) {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, name: true, email: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return { sent: true };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });
    });

    const frontendBase = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    const resetUrl = `${frontendBase}/reset-password?token=${rawToken}`;

    const mailResult = await sendPasswordResetEmail({
      to: user.email,
      userName: user.name,
      resetUrl,
    });

    const isDevMode = process.env.NODE_ENV !== 'production';
    return {
      sent: true,
      ...(isDevMode && !mailResult.delivered
        ? { devResetUrl: mailResult.previewUrl }
        : {}),
    };
  },

  async resetPassword(token: string, newPassword: string) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(token.trim())
      .digest('hex');

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, isActive: true } } },
    });

    if (
      !resetRecord ||
      resetRecord.usedAt !== null ||
      resetRecord.expiresAt < new Date() ||
      !resetRecord.user.isActive
    ) {
      throw new AppError(
        'INVALID_OR_EXPIRED_TOKEN',
        'Lyen reyinisyalizasyon an pa valid oswa li ekspire.',
        400
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash },
      });

      await tx.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      });
    });

    return { reset: true };
  },
};