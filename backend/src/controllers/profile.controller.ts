import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { profileService } from '../services/profile.service';
import { extractAuditContext } from '../services/audit.service';
import { ALL_PAYMENT_PROVIDERS } from '../lib/payments';
import { assertAllowedMediaUrl } from '../lib/mediaUrlValidator';
import { clearAuthCookies } from '../lib/cookies';

const optionalString = z.string().trim().max(250).nullable().optional();

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  preferredName: z.string().trim().max(80).nullable().optional(),
  username: z
    .string()
    .trim()
    .regex(
      /^[a-zA-Z0-9._-]{3,30}$/,
      'Non itilizatè a dwe gen 3 a 30 karaktè (lèt, chif, . _ -).'
    )
    .or(z.literal(''))
    .nullable()
    .optional(),
  email: z.string().trim().email('Antre yon adrès imèl ki valid.').optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(2048)
    .nullable()
    .optional(),
  taxAddress: optionalString,
  preferredPaymentProvider: z.enum(ALL_PAYMENT_PROVIDERS).nullable().optional(),
}).strict();

const addressSchema = z.object({
  label: z
    .string()
    .trim()
    .min(2, 'Bay adrès la yon non (egz: Kay, Biwo).')
    .max(60),
  recipientName: z
    .string()
    .trim()
    .min(2, 'Antre non moun k ap resevwa a.')
    .max(100),
  phone: z.string().trim().max(40).nullable().optional(),
  street: z.string().trim().min(4, 'Antre adrès ri a.').max(180),
  city: z.string().trim().min(2, 'Antre vil la.').max(80),
  state: z.string().trim().max(80).nullable().optional(),
  postalCode: z.string().trim().max(30).nullable().optional(),
  country: z.string().trim().min(2).max(80).default('Haiti'),
  type: z.enum(['HOME', 'WORK', 'OTHER']).default('HOME'),
  businessHours: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(250).nullable().optional(),
  isDefault: z.boolean().optional(),
});

const updateAddressSchema = addressSchema.partial();

// Campos sensíveis (emailVerified, phoneVerified, twoFactorEnabled) são
// controlados exclusivamente pelos fluxos de verificação do servidor.
const securitySchema = z
  .object({
    locationPermission: z.boolean().optional(),
  })
  .strict();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Antre modpas aktyèl ou a.'),
  newPassword: z.string().min(8, 'Nouvo modpas la dwe gen omwen 8 karaktè.'),
});

const requestContactChangeSchema = z.object({
  type: z.enum(['EMAIL', 'PHONE']),
  newValue: z.string().trim().min(5).max(180),
  currentPassword: z.string().min(1, 'Konfime ak modpas aktyèl ou a.'),
});

const confirmContactChangeSchema = z.object({
  requestId: z.string().uuid('Demann lan pa valid.'),
  oldCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Kòd verifikasyon an dwe gen 6 chif.'),
  newCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Kòd verifikasyon an dwe gen 6 chif.'),
});

const privacySchema = z
  .object({
    cookieAnalytics: z.boolean().optional(),
    cookieMarketing: z.boolean().optional(),
    marketingEmailsEnabled: z.boolean().optional(),
  })
  .strict();

const deactivateSchema = z.object({
  password: z.string().min(1, 'Konfime ak modpas ou pou anile kont la.'),
});

export const profileController = {
  async show(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await profileService.getFullProfile(
        req.user!.id,
        req.user!.role
      );
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const data = updateProfileSchema.parse(req.body);
      if (typeof data.avatarUrl === 'string' && data.avatarUrl.length > 0) {
        data.avatarUrl = assertAllowedMediaUrl(data.avatarUrl);
      }
      const user = await profileService.updateProfile(req.user!.id, data);
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async listAddresses(req: Request, res: Response, next: NextFunction) {
    try {
      const addresses = await profileService.listAddresses(req.user!.id);
      return res.json({ addresses });
    } catch (err) {
      return next(err);
    }
  },

  async createAddress(req: Request, res: Response, next: NextFunction) {
    try {
      const data = addressSchema.parse(req.body);
      const address = await profileService.createAddress(req.user!.id, data);
      return res.status(201).json({ address });
    } catch (err) {
      return next(err);
    }
  },

  async updateAddress(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const data = updateAddressSchema.parse(req.body);
      const address = await profileService.updateAddress(req.user!.id, id, data);
      return res.json({ address });
    } catch (err) {
      return next(err);
    }
  },

  async setDefaultAddress(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const address = await profileService.setDefaultAddress(req.user!.id, id);
      return res.json({ address });
    } catch (err) {
      return next(err);
    }
  },

  async deleteAddress(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      await profileService.deleteAddress(req.user!.id, id);
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  },

  async updateSecurity(req: Request, res: Response, next: NextFunction) {
    try {
      const data = securitySchema.parse(req.body);
      const user = await profileService.updateSecurity(req.user!.id, data);
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async changePassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { currentPassword, newPassword } = changePasswordSchema.parse(
        req.body
      );
      await profileService.changePassword(
        req.user!.id,
        currentPassword,
        newPassword,
        {
          role: req.user!.role,
          auditCtx: extractAuditContext(req),
        }
      );
      return res.json({ message: 'Modpas ou a chanje avèk siksè.' });
    } catch (err) {
      return next(err);
    }
  },

  async requestContactChange(req: Request, res: Response, next: NextFunction) {
    try {
      const data = requestContactChangeSchema.parse(req.body);
      const result = await profileService.requestContactChange(
        req.user!.id,
        data
      );
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async confirmContactChange(req: Request, res: Response, next: NextFunction) {
    try {
      const data = confirmContactChangeSchema.parse(req.body);
      const result = await profileService.confirmContactChange(
        req.user!.id,
        data,
        {
          role: req.user!.role,
          auditCtx: extractAuditContext(req),
        }
      );
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async updatePrivacy(req: Request, res: Response, next: NextFunction) {
    try {
      const data = privacySchema.parse(req.body);
      const user = await profileService.updatePrivacy(req.user!.id, data);
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async exportData(req: Request, res: Response, next: NextFunction) {
    try {
      const report = await profileService.exportUserData(
        req.user!.id,
        req.user!.role,
        extractAuditContext(req)
      );
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ report });
    } catch (err) {
      return next(err);
    }
  },

  async deactivate(req: Request, res: Response, next: NextFunction) {
    try {
      const { password } = deactivateSchema.parse(req.body);
      await profileService.deactivateAccount(req.user!.id, password, {
        role: req.user!.role,
        accessToken: req.user!.accessToken,
        auditCtx: extractAuditContext(req),
      });
      clearAuthCookies(res);
      return res.json({ message: 'Kont ou an efase epi anonimize avèk siksè.' });
    } catch (err) {
      return next(err);
    }
  },
};