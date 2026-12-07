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
const cloudinary_1 = require("../lib/cloudinary");
const ALLOWED_MIMES = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
};
exports.uploadsDir = node_path_1.default.resolve(process.cwd(), 'uploads');
node_fs_1.default.mkdirSync(exports.uploadsDir, { recursive: true });
const upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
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
exports.uploadRoutes.post('/', auth_1.requireAuth, upload.single('image'), async (req, res, next) => {
    try {
        if (!req.file) {
            return next(new appError_1.AppError('NO_FILE_UPLOADED', 'Chwazi yon imaj pou voye.', 400));
        }
        if ((0, cloudinary_1.isCloudinaryConfigured)()) {
            const url = await (0, cloudinary_1.uploadImageToCloudinary)(req.file.buffer, 'hteasy');
            return res.status(201).json({ url, storage: 'cloudinary' });
        }
        // Fallback local para desenvolvimento sem credenciais Cloudinary
        const ext = ALLOWED_MIMES[req.file.mimetype] || '.jpg';
        const uniqueName = `${Date.now()}-${node_crypto_1.default.randomBytes(8).toString('hex')}${ext}`;
        await node_fs_1.default.promises.writeFile(node_path_1.default.join(exports.uploadsDir, uniqueName), req.file.buffer);
        const baseUrl = process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;
        return res.status(201).json({
            url: `${baseUrl}/uploads/${uniqueName}`,
            storage: 'local',
        });
    }
    catch (err) {
        return next(err);
    }
});
