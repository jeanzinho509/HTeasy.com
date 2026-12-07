import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middlewares/auth';
import { AppError } from '../lib/appError';
import {
  isCloudinaryConfigured,
  uploadImageToCloudinary,
} from '../lib/cloudinary';

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export const uploadsDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES[file.mimetype]) {
      cb(null, true);
    } else {
      cb(
        new AppError(
          'INVALID_FILE_TYPE',
          'Fòma imaj la pa sipòte. Itilize JPG, PNG oswa WEBP.',
          400
        )
      );
    }
  },
});

export const uploadRoutes = Router();

uploadRoutes.post(
  '/',
  requireAuth,
  upload.single('image'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return next(
          new AppError('NO_FILE_UPLOADED', 'Chwazi yon imaj pou voye.', 400)
        );
      }

      if (isCloudinaryConfigured()) {
        const url = await uploadImageToCloudinary(req.file.buffer, 'hteasy');
        return res.status(201).json({ url, storage: 'cloudinary' });
      }

      // Fallback local para desenvolvimento sem credenciais Cloudinary
      const ext = ALLOWED_MIMES[req.file.mimetype] || '.jpg';
      const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
      await fs.promises.writeFile(
        path.join(uploadsDir, uniqueName),
        req.file.buffer
      );

      const baseUrl =
        process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;

      return res.status(201).json({
        url: `${baseUrl}/uploads/${uniqueName}`,
        storage: 'local',
      });
    } catch (err) {
      return next(err);
    }
  }
);