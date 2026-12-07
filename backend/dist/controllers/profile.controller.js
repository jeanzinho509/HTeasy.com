"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.profileController = void 0;
const zod_1 = require("zod");
const profile_service_1 = require("../services/profile.service");
const payments_1 = require("../lib/payments");
const optionalString = zod_1.z.string().trim().max(250).nullable().optional();
const updateProfileSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2).max(120).optional(),
    preferredName: zod_1.z.string().trim().max(80).nullable().optional(),
    username: zod_1.z
        .string()
        .trim()
        .regex(/^[a-zA-Z0-9._-]{3,30}$/, 'Non itilizatè a dwe gen 3 a 30 karaktè (lèt, chif, . _ -).')
        .or(zod_1.z.literal(''))
        .nullable()
        .optional(),
    email: zod_1.z.string().trim().email('Antre yon adrès imèl ki valid.').optional(),
    phone: zod_1.z.string().trim().max(40).nullable().optional(),
    avatarUrl: zod_1.z
        .string()
        .trim()
        .url('URL foto a pa valid.')
        .or(zod_1.z.literal(''))
        .nullable()
        .optional(),
    taxAddress: optionalString,
    preferredPaymentProvider: zod_1.z
        .enum(payments_1.ALL_PAYMENT_PROVIDERS)
        .nullable()
        .optional(),
});
const addressSchema = zod_1.z.object({
    label: zod_1.z.string().trim().min(2, 'Bay adrès la yon non (egz: Kay, Biwo).').max(60),
    recipientName: zod_1.z.string().trim().min(2, 'Antre non moun k ap resevwa a.').max(100),
    phone: zod_1.z.string().trim().max(40).nullable().optional(),
    street: zod_1.z.string().trim().min(4, 'Antre adrès ri a.').max(180),
    city: zod_1.z.string().trim().min(2, 'Antre vil la.').max(80),
    state: zod_1.z.string().trim().max(80).nullable().optional(),
    postalCode: zod_1.z.string().trim().max(30).nullable().optional(),
    country: zod_1.z.string().trim().min(2).max(80).default('Haiti'),
    type: zod_1.z.enum(['HOME', 'WORK', 'OTHER']).default('HOME'),
    businessHours: zod_1.z.string().trim().max(120).nullable().optional(),
    notes: zod_1.z.string().trim().max(250).nullable().optional(),
    isDefault: zod_1.z.boolean().optional(),
});
const updateAddressSchema = addressSchema.partial();
const securitySchema = zod_1.z.object({
    locationPermission: zod_1.z.boolean().optional(),
    twoFactorEnabled: zod_1.z.boolean().optional(),
    emailVerified: zod_1.z.boolean().optional(),
    phoneVerified: zod_1.z.boolean().optional(),
});
const changePasswordSchema = zod_1.z.object({
    currentPassword: zod_1.z.string().min(1, 'Antre modpas aktyèl ou a.'),
    newPassword: zod_1.z.string().min(8, 'Nouvo modpas la dwe gen omwen 8 karaktè.'),
});
const privacySchema = zod_1.z.object({
    cookieAnalytics: zod_1.z.boolean().optional(),
    cookieMarketing: zod_1.z.boolean().optional(),
});
const deactivateSchema = zod_1.z.object({
    password: zod_1.z.string().min(1, 'Konfime ak modpas ou pou anile kont la.'),
});
exports.profileController = {
    async show(req, res, next) {
        try {
            const data = await profile_service_1.profileService.getFullProfile(req.user.id);
            return res.json(data);
        }
        catch (err) {
            return next(err);
        }
    },
    async update(req, res, next) {
        try {
            const data = updateProfileSchema.parse(req.body);
            const user = await profile_service_1.profileService.updateProfile(req.user.id, data);
            return res.json({ user });
        }
        catch (err) {
            return next(err);
        }
    },
    async listAddresses(req, res, next) {
        try {
            const addresses = await profile_service_1.profileService.listAddresses(req.user.id);
            return res.json({ addresses });
        }
        catch (err) {
            return next(err);
        }
    },
    async createAddress(req, res, next) {
        try {
            const data = addressSchema.parse(req.body);
            const address = await profile_service_1.profileService.createAddress(req.user.id, data);
            return res.status(201).json({ address });
        }
        catch (err) {
            return next(err);
        }
    },
    async updateAddress(req, res, next) {
        try {
            const id = String(req.params.id);
            const data = updateAddressSchema.parse(req.body);
            const address = await profile_service_1.profileService.updateAddress(req.user.id, id, data);
            return res.json({ address });
        }
        catch (err) {
            return next(err);
        }
    },
    async setDefaultAddress(req, res, next) {
        try {
            const id = String(req.params.id);
            const address = await profile_service_1.profileService.setDefaultAddress(req.user.id, id);
            return res.json({ address });
        }
        catch (err) {
            return next(err);
        }
    },
    async deleteAddress(req, res, next) {
        try {
            const id = String(req.params.id);
            await profile_service_1.profileService.deleteAddress(req.user.id, id);
            return res.status(204).send();
        }
        catch (err) {
            return next(err);
        }
    },
    async updateSecurity(req, res, next) {
        try {
            const data = securitySchema.parse(req.body);
            const user = await profile_service_1.profileService.updateSecurity(req.user.id, data);
            return res.json({ user });
        }
        catch (err) {
            return next(err);
        }
    },
    async changePassword(req, res, next) {
        try {
            const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
            await profile_service_1.profileService.changePassword(req.user.id, currentPassword, newPassword);
            return res.json({ message: 'Modpas ou a chanje avèk siksè.' });
        }
        catch (err) {
            return next(err);
        }
    },
    async updatePrivacy(req, res, next) {
        try {
            const data = privacySchema.parse(req.body);
            const user = await profile_service_1.profileService.updatePrivacy(req.user.id, data);
            return res.json({ user });
        }
        catch (err) {
            return next(err);
        }
    },
    async exportData(req, res, next) {
        try {
            const report = await profile_service_1.profileService.exportUserData(req.user.id);
            return res.json({ report });
        }
        catch (err) {
            return next(err);
        }
    },
    async deactivate(req, res, next) {
        try {
            const { password } = deactivateSchema.parse(req.body);
            await profile_service_1.profileService.deactivateAccount(req.user.id, password);
            return res.json({ message: 'Kont ou an anile avèk siksè.' });
        }
        catch (err) {
            return next(err);
        }
    },
};
