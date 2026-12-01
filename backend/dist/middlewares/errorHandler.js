"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = errorHandler;
const multer_1 = __importDefault(require("multer"));
const zod_1 = require("zod");
const appError_1 = require("../lib/appError");
function errorHandler(err, _req, res, _next) {
    if (err instanceof appError_1.AppError) {
        return res.status(err.statusCode).json({
            code: err.code,
            message: err.message,
        });
    }
    if (err instanceof multer_1.default.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                code: 'FILE_TOO_LARGE',
                message: 'Imaj la twò gwo. Limit maksimòm lan se 5 MB.',
            });
        }
        return res.status(400).json({
            code: 'UPLOAD_ERROR',
            message: 'Nou pa t ka telechaje imaj la.',
        });
    }
    if (err instanceof zod_1.ZodError) {
        return res.status(400).json({
            code: 'VALIDATION_ERROR',
            message: 'Done yo pa valid. Tanpri verifye chan yo.',
            issues: err.issues.map((issue) => ({
                field: issue.path.join('.'),
                message: issue.message,
            })),
        });
    }
    console.error('Erro inesperado:', err);
    return res.status(500).json({
        code: 'INTERNAL_ERROR',
        message: 'Gen yon erè ki fèt sou sèvè a.',
    });
}
