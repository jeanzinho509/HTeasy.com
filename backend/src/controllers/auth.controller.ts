import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { authService } from '../services/auth.service';
import { extractAuditContext } from '../services/audit.service';
import {
  clearAuthCookies,
  ensureCsrfCookie,
  REFRESH_TOKEN_COOKIE,
  setAuthCookies,
} from '../lib/cookies';
import { AppError } from '../lib/appError';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Non an dwe gen omwen 2 karaktè.').max(120),
  email: z.string().trim().email('Antre yon adrès imèl ki valid.').max(180),
  phone: z.string().trim().max(40).optional(),
  password: z
    .string()
    .min(8, 'Modpas la dwe gen omwen 8 karaktè.')
    .max(128),
  wantsToSell: z.boolean().optional(),
  acceptTerms: z.boolean().refine((val) => val === true, {
    message:
      'Ou dwe aksepte Kondisyon Itilizasyon yo ak Politik Konfidansyalite a.',
  }),
  isAdultConfirmed: z.boolean().refine((val) => val === true, {
    message: 'Ou dwe konfime ou gen 18 an oswa plis pou kreye yon kont.',
  }),
});

const loginSchema = z.object({
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
  password: z.string().min(1, 'Antre modpas ou a.').max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10).optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Kòd reyinisyalizasyon an pa valid.'),
  newPassword: z
    .string()
    .min(8, 'Nouvo modpas la dwe gen omwen 8 karaktè.')
    .max(128),
});

const verifyEmailSchema = z.object({
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Kòd verifikasyon an dwe gen 6 chif.'),
});

const resendVerificationSchema = z.object({
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
});

const enrollMfaSchema = z.object({
  friendlyName: z.string().trim().min(2).max(60).optional(),
});

const verifyMfaSchema = z.object({
  factorId: z.string().uuid('Faktè 2FA a pa valid.'),
  code: z.string().trim().regex(/^\d{6}$/, 'Kòd 2FA a dwe gen 6 chif.'),
});

const unenrollMfaSchema = z.object({
  currentPassword: z.string().min(1, 'Konfime ak modpas aktyèl ou a.'),
});

export const authController = {
  csrf(req: Request, res: Response) {
    const csrfToken = ensureCsrfCookie(req, res);
    return res.status(200).json({ csrfToken });
  },

  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const data = registerSchema.parse(req.body);
      const result = await authService.register(data, extractAuditContext(req));
      const csrfToken = setAuthCookies(res, {
        accessToken: result.token,
        refreshToken: result.refreshToken,
      });

      return res.status(201).json({
        ...result,
        csrfToken,
      });
    } catch (err) {
      return next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const data = loginSchema.parse(req.body);
      const result = await authService.login(data, extractAuditContext(req));
      const csrfToken = setAuthCookies(res, {
        accessToken: result.token,
        refreshToken: result.refreshToken,
      });

      return res.status(200).json({
        ...result,
        csrfToken,
      });
    } catch (err) {
      return next(err);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = refreshSchema.parse(req.body || {});
      const tokenFromCookie = req.cookies?.[REFRESH_TOKEN_COOKIE];
      const refreshToken = parsed.refreshToken || tokenFromCookie;

      if (!refreshToken || typeof refreshToken !== 'string') {
        clearAuthCookies(res);
        throw new AppError(
          'INVALID_TOKEN',
          'Sesyon ou an ekspire. Tanpri konekte ankò.',
          401
        );
      }

      const result = await authService.refreshSession(refreshToken);
      const csrfToken = setAuthCookies(res, {
        accessToken: result.token,
        refreshToken: result.refreshToken,
      });

      return res.status(200).json({
        ...result,
        csrfToken,
      });
    } catch (err) {
      return next(err);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      if (req.user?.accessToken) {
        await authService.logout(req.user.accessToken, {
          actorId: req.user.id,
          actorRole: req.user.role,
          auditCtx: extractAuditContext(req),
        });
      }
      clearAuthCookies(res);
      return res.status(200).json({ loggedOut: true });
    } catch (err) {
      clearAuthCookies(res);
      return next(err);
    }
  },

 async me(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await authService.getProfile(req.user!.id);
      const csrfToken = ensureCsrfCookie(req, res);
      const isPrivileged = user.role === 'SELLER' || user.role === 'ADMIN';
      const mfaRequired = user.twoFactorEnabled && req.user!.aal !== 'aal2';

      let mfaFactorId: string | null = null;
      if (mfaRequired) {
        const factors = await authService.listMfaFactors(
          req.user!.supabaseUserId
        );
        const verifiedTotp = factors.find(
          (f) => f.type === 'totp' && f.status === 'verified'
        );
        mfaFactorId = verifiedTotp?.id ?? null;
      }

      return res.status(200).json({
        user,
        csrfToken,
        aal: req.user!.aal,
        mfaRequired,
        mfaFactorId,
        mfaSetupRequired: isPrivileged && !user.twoFactorEnabled,
      });
    } catch (err) {
      return next(err);
    }
  },

  async enrollMfa(req: Request, res: Response, next: NextFunction) {
    try {
      const { friendlyName } = enrollMfaSchema.parse(req.body || {});
      const result = await authService.enrollMfa(
        req.user!.accessToken,
        req.user!.supabaseUserId,
        req.user!.id,
        friendlyName,
        {
          role: req.user!.role,
          auditCtx: extractAuditContext(req),
        }
      );
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async verifyMfa(req: Request, res: Response, next: NextFunction) {
    try {
      const { factorId, code } = verifyMfaSchema.parse(req.body);
      const result = await authService.verifyMfa(
        req.user!.accessToken,
        req.user!.id,
        factorId,
        code
      );
      const csrfToken = setAuthCookies(res, {
        accessToken: result.token,
        refreshToken: result.refreshToken,
      });

      return res.status(200).json({
        ...result,
        csrfToken,
      });
    } catch (err) {
      return next(err);
    }
  },

  async listMfaFactors(req: Request, res: Response, next: NextFunction) {
    try {
      const factors = await authService.listMfaFactors(
        req.user!.supabaseUserId
      );
      return res.status(200).json({ factors });
    } catch (err) {
      return next(err);
    }
  },

  async unenrollMfa(req: Request, res: Response, next: NextFunction) {
    try {
      const factorId = String(req.params.factorId);
      const { currentPassword } = unenrollMfaSchema.parse(req.body);
      const result = await authService.unenrollMfa({
        accessToken: req.user!.accessToken,
        userId: req.user!.id,
        supabaseUserId: req.user!.supabaseUserId,
        role: req.user!.role,
        factorId,
        currentPassword,
        auditCtx: extractAuditContext(req),
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { email } = forgotPasswordSchema.parse(req.body);
      const result = await authService.requestPasswordReset(email);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { token, newPassword } = resetPasswordSchema.parse(req.body);
      await authService.resetPassword(
        token,
        newPassword,
        extractAuditContext(req)
      );
      return res.status(200).json({
        message: 'Modpas ou a chanje avèk siksè.',
      });
    } catch (err) {
      return next(err);
    }
  },

  async verifyEmail(req: Request, res: Response, next: NextFunction) {
    try {
      const { email, code } = verifyEmailSchema.parse(req.body);
      const result = await authService.verifyEmail(email, code);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async resendVerification(req: Request, res: Response, next: NextFunction) {
    try {
      const { email } = resendVerificationSchema.parse(req.body);
      const result = await authService.resendVerificationCode(email);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },
};