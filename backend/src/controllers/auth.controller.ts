import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { authService } from '../services/auth.service';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Non an dwe gen omwen 2 karaktè.'),
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
  phone: z
    .string()
    .trim()
    .min(7, 'Antre yon nimewo telefòn ki valid.')
    .max(40, 'Nimewo telefòn nan twò long.')
    .optional()
    .or(z.literal('')),
  password: z.string().min(8, 'Modpas la dwe gen omwen 8 karaktè.'),
  role: z.enum(['BUYER', 'SELLER']).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
  password: z.string().min(1, 'Antre modpas ou a.'),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Lyen reyinisyalizasyon an pa valid.'),
  password: z.string().min(8, 'Nouvo modpas la dwe gen omwen 8 karaktè.'),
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

export const authController = {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const data = registerSchema.parse(req.body);
      const result = await authService.register(data);
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const data = loginSchema.parse(req.body);
      const result = await authService.login(data);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async me(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await authService.getProfile(req.user!.id);
      return res.status(200).json({ user });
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
      const { token, password } = resetPasswordSchema.parse(req.body);
      const result = await authService.resetPassword(token, password);
      return res.status(200).json(result);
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