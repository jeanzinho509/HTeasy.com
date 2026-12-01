"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authLimiter = exports.apiLimiter = void 0;
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const isTestEnv = process.env.NODE_ENV === 'test';
exports.apiLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTestEnv,
    message: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Ou voye twòp demann. Tanpri tann kèk minit anvan ou eseye ankò.',
    },
});
exports.authLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTestEnv,
    message: {
        code: 'TOO_MANY_AUTH_ATTEMPTS',
        message: 'Twòp tantativ koneksyon. Tanpri tann 15 minit anvan ou eseye ankò.',
    },
});
