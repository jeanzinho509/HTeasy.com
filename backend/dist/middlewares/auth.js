"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = requireAuth;
exports.requireRole = requireRole;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
async function requireAuth(req, _res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return next(new appError_1.AppError('UNAUTHORIZED', 'Ou dwe konekte pou fè aksyon sa a.', 401));
    }
    const token = authHeader.slice(7);
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        return next(new appError_1.AppError('INTERNAL_ERROR', 'Konfigirasyon sekirite sèvè a manke.', 500));
    }
    try {
        const decoded = jsonwebtoken_1.default.verify(token, secret);
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: decoded.sub },
            select: { id: true, role: true, isActive: true },
        });
        if (!user || !user.isActive) {
            return next(new appError_1.AppError('ACCOUNT_DISABLED', 'Kont sa a dezaktive oswa li pa egziste ankò.', 401));
        }
        req.user = {
            id: user.id,
            role: user.role,
        };
        return next();
    }
    catch {
        return next(new appError_1.AppError('INVALID_TOKEN', 'Sesyon ou an ekspire oswa li pa valid.', 401));
    }
}
function requireRole(...allowedRoles) {
    return (req, _res, next) => {
        if (!req.user) {
            return next(new appError_1.AppError('UNAUTHORIZED', 'Ou dwe konekte pou fè aksyon sa a.', 401));
        }
        if (!allowedRoles.includes(req.user.role)) {
            return next(new appError_1.AppError('FORBIDDEN', 'Ou pa gen pèmisyon pou aksè resous sa a.', 403));
        }
        return next();
    };
}
