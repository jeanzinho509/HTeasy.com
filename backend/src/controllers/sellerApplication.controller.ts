import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sellerApplicationService } from '../services/sellerApplication.service';
import { extractAuditContext } from '../services/audit.service';

const submitApplicationSchema = z.object({
  storeName: z.string().trim().min(3, 'Non boutik la dwe gen omwen 3 karaktè.').max(100),
  storeDescription: z.string().trim().min(10, 'Deskripsyon boutik la dwe gen omwen 10 karaktè.').max(600),
  businessPhone: z.string().trim().min(6, 'Antre yon telefòn kontak ki valid.').max(40),
  businessAddress: z.string().trim().min(5, 'Antre adrès boutik la.').max(200),
  city: z.string().trim().min(2, 'Antre vil la.').max(80),
  country: z.string().trim().min(2).max(80).default('Haiti'),
  documentType: z.enum(['CIN', 'NIF', 'PASSPORT', 'LICENSE']),
  documentNumber: z.string().trim().min(5, 'Antre yon nimewo dokiman ki valid.').max(40),
});

const reviewApplicationSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  rejectionReason: z.string().trim().max(400).optional(),
});

export const sellerApplicationController = {
  async me(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await sellerApplicationService.getMyApplication(req.user!.id);
      return res.status(200).json(data);
    } catch (err) {
      return next(err);
    }
  },

  async submit(req: Request, res: Response, next: NextFunction) {
    try {
      const data = submitApplicationSchema.parse(req.body);
      const application = await sellerApplicationService.submitApplication(
        req.user!,
        data
      );
      return res.status(201).json({ application });
    } catch (err) {
      return next(err);
    }
  },

  async listAdmin(req: Request, res: Response, next: NextFunction) {
    try {
      const applications = await sellerApplicationService.listAllAdmin({
        userId: req.user!.id,
        role: req.user!.role,
      });
      return res.status(200).json({ applications });
    } catch (err) {
      return next(err);
    }
  },

  async review(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { decision, rejectionReason } = reviewApplicationSchema.parse(
        req.body
      );
      const application = await sellerApplicationService.reviewApplication(
        id,
        req.user!.id,
        decision,
        rejectionReason,
        extractAuditContext(req)
      );
      return res.status(200).json({ application });
    } catch (err) {
      return next(err);
    }
  },
};