import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { authService } from '../services/auth.service';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Non an dwe gen omwen 2 karaktè.'),
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
  password: z.string().min(8, 'Modpas la dwe gen omwen 8 karaktè.'),
  role: z.enum(['BUYER', 'SELLER']).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Antre yon adrès imèl ki valid.'),
  password: z.string().min(1, 'Antre modpas ou a.'),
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
};