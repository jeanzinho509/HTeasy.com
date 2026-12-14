import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { couponService } from '../services/coupon.service';

const validateCouponSchema = z.object({
  code: z.string().trim().min(2).max(40),
  subtotalCents: z.number().int().min(0).optional(),
});

const createCouponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Kòd koupon an ka gen lèt, chif, - oswa _ sèlman.'),
  description: z.string().trim().min(3).max(200),
  discountType: z.enum(['PERCENTAGE', 'FIXED_CENTS']),
  discountValue: z.number().int().positive(),
  minOrderCents: z.number().int().min(0).optional(),
  maxUses: z.number().int().positive().nullable().optional(),
  firstOrderOnly: z.boolean().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

const broadcastSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(5).max(500),
  couponCode: z.string().trim().max(30).optional(),
  route: z.string().trim().max(120).optional(),
  sendEmail: z.boolean().optional(),
  onlyMarketingOptIn: z.boolean().optional(),
});

export const couponController = {
  async listActive(_req: Request, res: Response, next: NextFunction) {
    try {
      const coupons = await couponService.listPublicActive();
      return res.json({ coupons });
    } catch (err) {
      return next(err);
    }
  },

  async validate(req: Request, res: Response, next: NextFunction) {
    try {
      const { code, subtotalCents } = validateCouponSchema.parse(req.body);
      const result = await couponService.validateForUser(
        req.user!.id,
        code,
        subtotalCents
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async listAdmin(_req: Request, res: Response, next: NextFunction) {
    try {
      const coupons = await couponService.listAllAdmin();
      return res.json({ coupons });
    } catch (err) {
      return next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const data = createCouponSchema.parse(req.body);
      const coupon = await couponService.create(data);
      return res.status(201).json({ coupon });
    } catch (err) {
      return next(err);
    }
  },

  async toggle(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const coupon = await couponService.toggleActive(id);
      return res.json({ coupon });
    } catch (err) {
      return next(err);
    }
  },

  async broadcast(req: Request, res: Response, next: NextFunction) {
    try {
      const data = broadcastSchema.parse(req.body);
      const result = await couponService.broadcastPromotion(data);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },
};