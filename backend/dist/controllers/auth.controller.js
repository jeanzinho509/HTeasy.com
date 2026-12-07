"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authController = void 0;
const zod_1 = require("zod");
const auth_service_1 = require("../services/auth.service");
const registerSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2, 'Non an dwe gen omwen 2 karaktè.'),
    email: zod_1.z.string().trim().email('Antre yon adrès imèl ki valid.'),
    password: zod_1.z.string().min(8, 'Modpas la dwe gen omwen 8 karaktè.'),
    role: zod_1.z.enum(['BUYER', 'SELLER']).optional(),
});
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().trim().email('Antre yon adrès imèl ki valid.'),
    password: zod_1.z.string().min(1, 'Antre modpas ou a.'),
});
const forgotPasswordSchema = zod_1.z.object({
    email: zod_1.z.string().trim().email('Antre yon adrès imèl ki valid.'),
});
const resetPasswordSchema = zod_1.z.object({
    token: zod_1.z.string().trim().min(10, 'Kòd reyinisyalizasyon an pa valid.'),
    newPassword: zod_1.z.string().min(8, 'Nouvo modpas la dwe gen omwen 8 karaktè.'),
});
exports.authController = {
    async register(req, res, next) {
        try {
            const data = registerSchema.parse(req.body);
            const result = await auth_service_1.authService.register(data);
            return res.status(201).json(result);
        }
        catch (err) {
            return next(err);
        }
    },
    async login(req, res, next) {
        try {
            const data = loginSchema.parse(req.body);
            const result = await auth_service_1.authService.login(data);
            return res.status(200).json(result);
        }
        catch (err) {
            return next(err);
        }
    },
    async me(req, res, next) {
        try {
            const user = await auth_service_1.authService.getProfile(req.user.id);
            return res.status(200).json({ user });
        }
        catch (err) {
            return next(err);
        }
    },
    async forgotPassword(req, res, next) {
        try {
            const { email } = forgotPasswordSchema.parse(req.body);
            const result = await auth_service_1.authService.requestPasswordReset(email);
            return res.status(200).json(result);
        }
        catch (err) {
            return next(err);
        }
    },
    async resetPassword(req, res, next) {
        try {
            const { token, newPassword } = resetPasswordSchema.parse(req.body);
            await auth_service_1.authService.resetPassword(token, newPassword);
            return res.status(200).json({
                message: 'Modpas ou a chanje avèk siksè.',
            });
        }
        catch (err) {
            return next(err);
        }
    },
};
