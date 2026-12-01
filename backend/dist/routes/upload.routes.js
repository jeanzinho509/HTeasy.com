"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadRoutes = exports.uploadsDir = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = __importDefault(require("node:crypto"));
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const auth_1 = require("../middlewares/auth");
const appError_1 = require("../lib/appError");
const ALLOWED_MIMES = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
};
exports.uploadsDir = node_path_1.default.resolve(process.cwd(), 'uploads');
node_fs_1.default.mkdirSync(exports.uploadsDir, { recursive: true });
const storage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, exports.uploadsDir);
    },
    filename: (_req, file, cb) => {
        const ext = ALLOWED_MIMES[file.mimetype] || '.jpg';
        const uniqueName = `${Date.now()}-${node_crypto_1.default.randomBytes(8).toString('hex')}${ext}`;
        cb(null, uniqueName);
    },
});
const upload = (0, multer_1.default)({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024, // 5 MB
    },
    fileFilter: (_req, file, cb) => {
        if (ALLOWED_MIMES[file.mimetype]) {
            cb(null, true);
        }
        else {
            cb(new appError_1.AppError('INVALID_FILE_TYPE', 'Fòma imaj la pa sipòte. Itilize JPG, PNG oswa WEBP.', 400));
        }
    },
});
exports.uploadRoutes = (0, express_1.Router)();
exports.uploadRoutes.post('/', auth_1.requireAuth, upload.single('image'), (req, res, next) => {
    if (!req.file) {
        return next(new appError_1.AppError('NO_FILE_UPLOADED', 'Chwazi yon imaj pou voye.', 400));
    }
    const baseUrl = process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;
    return res.status(201).json({
        url: `${baseUrl}/uploads/${req.file.filename}`,
    });
});
