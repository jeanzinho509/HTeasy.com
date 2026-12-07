"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authService = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const node_crypto_1 = __importDefault(require("node:crypto"));
const mailer_1 = require("../lib/mailer");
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
};
function signToken(userId, role) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new appError_1.AppError('INTERNAL_ERROR', 'Konfigirasyon sekirite sèvè a manke.', 500);
    }
    const expiresIn = (process.env.JWT_EXPIRES_IN || '7d');
    return jsonwebtoken_1.default.sign({ sub: userId, role }, secret, { expiresIn });
}
exports.authService = {
    async register({ name, email, password, role = 'BUYER' }) {
        const normalizedEmail = email.trim().toLowerCase();
        const existing = await prisma_1.prisma.user.findUnique({
            where: { email: normalizedEmail },
        });
        if (existing) {
            throw new appError_1.AppError('EMAIL_ALREADY_EXISTS', 'Gen yon kont ki deja egziste ak imèl sa a.', 409);
        }
        const passwordHash = await bcryptjs_1.default.hash(password, 10);
        const user = await prisma_1.prisma.user.create({
            data: {
                name: name.trim(),
                email: normalizedEmail,
                passwordHash,
                role,
            },
            select: publicUserSelect,
        });
        const token = signToken(user.id, user.role);
        return { user, token };
    },
    async login({ email, password }) {
        const normalizedEmail = email.trim().toLowerCase();
        const user = await prisma_1.prisma.user.findUnique({
            where: { email: normalizedEmail },
        });
        if (!user) {
            throw new appError_1.AppError('INVALID_CREDENTIALS', 'Imèl oswa modpas la pa kòrèk.', 401);
        }
        if (!user.isActive) {
            throw new appError_1.AppError('ACCOUNT_DISABLED', 'Kont sa a anile oswa dezaktive.', 403);
        }
        const isValidPassword = await bcryptjs_1.default.compare(password, user.passwordHash);
        if (!isValidPassword) {
            throw new appError_1.AppError('INVALID_CREDENTIALS', 'Imèl oswa modpas la pa kòrèk.', 401);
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
    async getProfile(userId) {
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: userId },
            select: publicUserSelect,
        });
        if (!user) {
            throw new appError_1.AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
        }
        return user;
    },
    async requestPasswordReset(email) {
        const normalizedEmail = email.trim().toLowerCase();
        const user = await prisma_1.prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: { id: true, name: true, email: true, isActive: true },
        });
        if (!user || !user.isActive) {
            return { sent: true };
        }
        const rawToken = node_crypto_1.default.randomBytes(32).toString('hex');
        const tokenHash = node_crypto_1.default
            .createHash('sha256')
            .update(rawToken)
            .digest('hex');
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hora
        await prisma_1.prisma.$transaction(async (tx) => {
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
        const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
        const resetUrl = `${frontendBase}/reset-password?token=${rawToken}`;
        const mailResult = await (0, mailer_1.sendPasswordResetEmail)({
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
    async resetPassword(token, newPassword) {
        const tokenHash = node_crypto_1.default
            .createHash('sha256')
            .update(token.trim())
            .digest('hex');
        const resetRecord = await prisma_1.prisma.passwordResetToken.findUnique({
            where: { tokenHash },
            include: { user: { select: { id: true, isActive: true } } },
        });
        if (!resetRecord ||
            resetRecord.usedAt !== null ||
            resetRecord.expiresAt < new Date() ||
            !resetRecord.user.isActive) {
            throw new appError_1.AppError('INVALID_OR_EXPIRED_TOKEN', 'Lyen reyinisyalizasyon an pa valid oswa li ekspire.', 400);
        }
        const passwordHash = await bcryptjs_1.default.hash(newPassword, 10);
        await prisma_1.prisma.$transaction(async (tx) => {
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
