import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import {
  sendPasswordResetEmail,
  sendEmailVerificationCode,
} from '../lib/mailer';
import {
  createSupabaseAnonClient,
  extractJwtAal,
  getSupabaseAdmin,
  revokeSupabaseSession,
  supabaseMfaApi,
} from '../lib/supabase';
import { redactForLog } from '../lib/logRedactor';
import { recordAuditEvent, type AuditRequestContext } from './audit.service';

export const CURRENT_TERMS_VERSION = '2026-12';
export const CURRENT_PRIVACY_POLICY_VERSION = '2026-12';

interface RegisterInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
  wantsToSell?: boolean;
  acceptTerms: boolean;
  isAdultConfirmed: boolean;
}

interface LoginInput {
  email: string;
  password: string;
}

// Hash dummy para equalizar tempo de resposta quando a conta não existe
const DUMMY_BCRYPT_HASH =
  '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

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
  wantsToSell: true,
  sellerStatus: true,
  preferredPaymentProvider: true,
  locationPermission: true,
  twoFactorEnabled: true,
  emailVerified: true,
  phoneVerified: true,
  cookieAnalytics: true,
  cookieMarketing: true,
  marketingEmailsEnabled: true,
  termsAcceptedAt: true,
  termsVersion: true,
  privacyPolicyVersion: true,
  isAdultConfirmed: true,
  createdAt: true,
} as const;

function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : null;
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
  async register(
    {
      name,
      email,
      phone,
      password,
      wantsToSell = false,
      acceptTerms,
      isAdultConfirmed,
    }: RegisterInput,
    auditCtx?: AuditRequestContext
  ) {
    if (acceptTerms !== true) {
      throw new AppError(
        'TERMS_ACCEPTANCE_REQUIRED',
        'Ou dwe aksepte Kondisyon Itilizasyon yo ak Politik Konfidansyalite a.',
        400
      );
    }

    if (isAdultConfirmed !== true) {
      throw new AppError(
        'ADULT_CONFIRMATION_REQUIRED',
        'Ou dwe konfime ou gen 18 an oswa plis pou kreye yon kont.',
        400
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = normalizePhone(phone);
    const termsAcceptedAt = new Date();

    // Verifica unicidade sem revelar qual campo já está em uso
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { email: normalizedEmail },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
        ],
      },
      select: { id: true },
    });

    if (existing) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      throw new AppError(
        'REGISTRATION_FAILED',
        'Nou pa t ka kreye kont lan ak enfòmasyon sa yo. Verifye done ou yo oswa konekte.',
        400
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: createdAuth, error: createError } =
      await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { name: name.trim() },
      });

    if (createError || !createdAuth?.user) {
      throw new AppError(
        'REGISTRATION_FAILED',
        'Nou pa t ka kreye kont lan ak enfòmasyon sa yo. Verifye done ou yo oswa konekte.',
        400
      );
    }

    const supabaseUserId = createdAuth.user.id;
    let user;

    try {
      // Regra de segurança (Opção A): todo cadastro público começa como BUYER
      user = await prisma.user.create({
        data: {
          supabaseUserId,
          name: name.trim(),
          email: normalizedEmail,
          phone: normalizedPhone,
          passwordHash: null,
          role: 'BUYER',
          wantsToSell: Boolean(wantsToSell),
          sellerStatus: wantsToSell ? 'ONBOARDING_PENDING' : 'NONE',
          termsAcceptedAt,
          termsVersion: CURRENT_TERMS_VERSION,
          privacyPolicyVersion: CURRENT_PRIVACY_POLICY_VERSION,
          isAdultConfirmed: true,
        },
        select: publicUserSelect,
      });
    } catch {
      await supabaseAdmin.auth.admin.deleteUser(supabaseUserId).catch(() => {});
      throw new AppError(
        'REGISTRATION_FAILED',
        'Nou pa t ka kreye kont lan ak enfòmasyon sa yo. Verifye done ou yo oswa konekte.',
        400
      );
    }

    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role,
      action: 'TERMS_ACCEPTED',
      targetType: 'User',
      targetId: user.id,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        termsVersion: CURRENT_TERMS_VERSION,
        privacyPolicyVersion: CURRENT_PRIVACY_POLICY_VERSION,
        isAdultConfirmed: true,
      },
    });

    const anonClient = createSupabaseAnonClient();
    const { data: signInData, error: signInError } =
      await anonClient.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

    if (signInError || !signInData.session) {
      throw new AppError(
        'INTERNAL_ERROR',
        'Kont lan kreye, men sesyon an pa t ka louvri. Tanpri konekte.',
        500
      );
    }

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
        redactForLog(mailError)
      );
    }

    return {
      user,
      token: signInData.session.access_token,
      refreshToken: signInData.session.refresh_token,
      requiresEmailVerification: true,
      sellerOnboardingRequired: Boolean(wantsToSell),
      ...(devVerificationCode ? { devVerificationCode } : {}),
    };
  },

  async login({ email, password }: LoginInput, auditCtx?: AuditRequestContext) {
    const normalizedEmail = email.trim().toLowerCase();

    const dbUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!dbUser || !dbUser.isActive || !dbUser.supabaseUserId) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      await recordAuditEvent({
        actorId: dbUser?.id ?? null,
        actorRole: dbUser?.role ?? null,
        action: 'LOGIN_FAILED',
        targetType: 'AuthSession',
        targetId: dbUser?.id ?? null,
        ipHash: auditCtx?.ipHash,
        userAgent: auditCtx?.userAgent,
        metadata: { reason: 'invalid_credentials' },
      });
      throw new AppError(
        'INVALID_CREDENTIALS',
        'Imèl oswa modpas la pa kòrèk.',
        401
      );
    }

    const anonClient = createSupabaseAnonClient();
    let signInResult = await anonClient.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    // Migração única transparente para contas criadas antes do Supabase Auth:
    // valida o bcrypt antigo uma única vez, atualiza no Supabase e apaga o hash local.
    if (signInResult.error && dbUser.passwordHash) {
      const matchesLegacy = await bcrypt.compare(password, dbUser.passwordHash);
      if (matchesLegacy) {
        const supabaseAdmin = getSupabaseAdmin();
        const { error: syncErr } = await supabaseAdmin.auth.admin.updateUserById(
          dbUser.supabaseUserId,
          { password, email_confirm: true }
        );

        if (!syncErr) {
          await prisma.user.update({
            where: { id: dbUser.id },
            data: { passwordHash: null },
          });

          signInResult = await anonClient.auth.signInWithPassword({
            email: normalizedEmail,
            password,
          });
        }
      }
    }

    if (signInResult.error || !signInResult.data.session) {
      await recordAuditEvent({
        actorId: dbUser.id,
        actorRole: dbUser.role,
        action: 'LOGIN_FAILED',
        targetType: 'AuthSession',
        targetId: dbUser.id,
        ipHash: auditCtx?.ipHash,
        userAgent: auditCtx?.userAgent,
        metadata: { reason: 'invalid_credentials' },
      });
      throw new AppError(
        'INVALID_CREDENTIALS',
        'Imèl oswa modpas la pa kòrèk.',
        401
      );
    }

    const session = signInResult.data.session;
    const factors = await supabaseMfaApi.listFactorsForUser(
      dbUser.supabaseUserId
    );
    const verifiedTotp = factors.find(
      (f) => f.factor_type === 'totp' && f.status === 'verified'
    );
    const hasVerifiedMfa = Boolean(verifiedTotp);

    const user =
      dbUser.twoFactorEnabled !== hasVerifiedMfa
        ? await prisma.user.update({
            where: { id: dbUser.id },
            data: { twoFactorEnabled: hasVerifiedMfa },
            select: publicUserSelect,
          })
        : await prisma.user.findUniqueOrThrow({
            where: { id: dbUser.id },
            select: publicUserSelect,
          });

    const aal = extractJwtAal(session.access_token);
    const isPrivileged = user.role === 'SELLER' || user.role === 'ADMIN';

    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      targetType: 'AuthSession',
      targetId: user.id,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        aal,
        mfaRequired: hasVerifiedMfa && aal !== 'aal2',
      },
    });

    return {
      user,
      token: session.access_token,
      refreshToken: session.refresh_token,
      aal,
      mfaRequired: hasVerifiedMfa && aal !== 'aal2',
      mfaFactorId: verifiedTotp?.id ?? null,
      mfaSetupRequired: isPrivileged && !hasVerifiedMfa,
    };
  },

  async refreshSession(refreshToken: string) {
    const anonClient = createSupabaseAnonClient();
    const { data, error } = await anonClient.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.session || !data.user) {
      throw new AppError(
        'INVALID_TOKEN',
        'Sesyon ou an ekspire. Tanpri konekte ankò.',
        401
      );
    }

    const user = await prisma.user.findUnique({
      where: { supabaseUserId: data.user.id },
      select: { ...publicUserSelect, isActive: true },
    });

    if (!user || !user.isActive) {
      await revokeSupabaseSession(data.session.access_token);
      throw new AppError(
        'INVALID_TOKEN',
        'Sesyon ou an ekspire oswa kont sa a pa aktif ankò.',
        401
      );
    }

    const { isActive: _ignored, ...safeUser } = user;
    const aal = extractJwtAal(data.session.access_token);

    return {
      user: safeUser,
      token: data.session.access_token,
      refreshToken: data.session.refresh_token,
      aal,
    };
  },

  async logout(
    accessToken: string,
    options?: {
      actorId?: string;
      actorRole?: string;
      auditCtx?: AuditRequestContext;
    }
  ) {
    await revokeSupabaseSession(accessToken);
    if (options?.actorId) {
      await recordAuditEvent({
        actorId: options.actorId,
        actorRole: options.actorRole ?? null,
        action: 'LOGOUT',
        targetType: 'AuthSession',
        targetId: options.actorId,
        ipHash: options.auditCtx?.ipHash,
        userAgent: options.auditCtx?.userAgent,
      });
    }
    return { loggedOut: true };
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

 async enrollMfa(
    accessToken: string,
    supabaseUserId: string,
    userId: string,
    friendlyName?: string,
    options?: { role?: string; auditCtx?: AuditRequestContext }
  ) {
    const existingFactors =
      await supabaseMfaApi.listFactorsForUser(supabaseUserId);

    const alreadyVerified = existingFactors.find(
      (f) => f.factor_type === 'totp' && f.status === 'verified'
    );
    if (alreadyVerified) {
      await prisma.user.update({
        where: { id: userId },
        data: { twoFactorEnabled: true },
      });
      throw new AppError(
        'MFA_ALREADY_ENABLED',
        'Otantifikasyon de faktè (2FA) deja aktive sou kont ou a.',
        409
      );
    }

    // Remove tentativas anteriores inacabadas (unverified) para evitar erro de nome duplicado
    const staleUnverified = existingFactors.filter(
      (f) => f.factor_type === 'totp' && f.status !== 'verified'
    );
    for (const stale of staleUnverified) {
      await supabaseMfaApi.deleteFactorAsAdmin(supabaseUserId, stale.id);
    }

    const enrolled = await supabaseMfaApi.enrollTotp(accessToken, friendlyName);

    await recordAuditEvent({
      actorId: userId,
      actorRole: options?.role ?? null,
      action: 'MFA_ENROLLED',
      targetType: 'UserMfa',
      targetId: enrolled.id,
      ipHash: options?.auditCtx?.ipHash,
      userAgent: options?.auditCtx?.userAgent,
      metadata: { factorType: 'totp' },
    });

    return {
      factorId: enrolled.id,
      qrCode: enrolled.totp.qr_code,
      secret: enrolled.totp.secret,
      uri: enrolled.totp.uri,
    };
  },

  async verifyMfa(
    accessToken: string,
    userId: string,
    factorId: string,
    code: string
  ) {
    const verified = await supabaseMfaApi.challengeAndVerify(
      accessToken,
      factorId,
      code
    );

    const user = await prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
      select: publicUserSelect,
    });

    return {
      user,
      token: verified.access_token,
      refreshToken: verified.refresh_token,
      aal: extractJwtAal(verified.access_token),
    };
  },

  async listMfaFactors(supabaseUserId: string) {
    const factors = await supabaseMfaApi.listFactorsForUser(supabaseUserId);
    return factors.map((f) => ({
      id: f.id,
      type: f.factor_type,
      friendlyName: f.friendly_name || 'Authenticator',
      status: f.status,
      createdAt: f.created_at,
    }));
  },

  async unenrollMfa(params: {
    accessToken: string;
    userId: string;
    supabaseUserId: string;
    role: string;
    factorId: string;
    currentPassword: string;
    auditCtx?: AuditRequestContext;
  }) {
    if (params.role === 'SELLER' || params.role === 'ADMIN') {
      throw new AppError(
        'MFA_REQUIRED_FOR_ROLE',
        'Otantifikasyon de faktè (2FA) obligatwa pou vandè ak administratè.',
        403
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { email: true },
    });

    if (!dbUser) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    // Reautenticação obrigatória
    const anonClient = createSupabaseAnonClient();
    const { error: reauthError } = await anonClient.auth.signInWithPassword({
      email: dbUser.email,
      password: params.currentPassword,
    });

    if (reauthError) {
      throw new AppError(
        'INVALID_CURRENT_PASSWORD',
        'Modpas aktyèl la pa kòrèk.',
        401
      );
    }

    await supabaseMfaApi.unenrollFactor(params.accessToken, params.factorId);

    const remaining = await supabaseMfaApi.listFactorsForUser(
      params.supabaseUserId
    );
    const stillHasVerified = remaining.some(
      (f) => f.factor_type === 'totp' && f.status === 'verified'
    );

    const user = await prisma.user.update({
      where: { id: params.userId },
      data: { twoFactorEnabled: stillHasVerified },
      select: publicUserSelect,
    });

    await recordAuditEvent({
      actorId: params.userId,
      actorRole: params.role,
      action: 'MFA_UNENROLLED',
      targetType: 'UserMfa',
      targetId: params.factorId,
      ipHash: params.auditCtx?.ipHash,
      userAgent: params.auditCtx?.userAgent,
      metadata: { stillHasVerified },
    });

    return { user };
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
      return { verified: true, user: safeUser };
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
        'Kòd verifikasyon an pa valid oswa li ekspire.',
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

    return {
      verified: true,
      user: updatedUser,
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

    // Resposta genérica sem revelar se o e-mail existe ou já está verificado
    if (!user || !user.isActive || user.emailVerified) {
      return { sent: true };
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
    // Regra de segurança: link de redefinição expira em 30 min e é de uso único
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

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

  async resetPassword(
    token: string,
    newPassword: string,
    auditCtx?: AuditRequestContext
  ) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(token.trim())
      .digest('hex');

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            isActive: true,
            supabaseUserId: true,
          },
        },
      },
    });

    if (
      !resetRecord ||
      resetRecord.usedAt !== null ||
      resetRecord.expiresAt < new Date() ||
      !resetRecord.user.isActive ||
      !resetRecord.user.supabaseUserId
    ) {
      throw new AppError(
        'INVALID_OR_EXPIRED_TOKEN',
        'Lyen reyinisyalizasyon an pa valid oswa li ekspire.',
        400
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(
      resetRecord.user.supabaseUserId,
      { password: newPassword }
    );

    if (error) {
      throw new AppError(
        'INTERNAL_ERROR',
        'Nou pa t ka mete nouvo modpas la ajou. Eseye ankò.',
        500
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: null },
      });

      await tx.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      });
    });

    await recordAuditEvent({
      actorId: resetRecord.userId,
      actorRole: resetRecord.user.role,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'User',
      targetId: resetRecord.userId,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
    });

    return { reset: true };
  },
};