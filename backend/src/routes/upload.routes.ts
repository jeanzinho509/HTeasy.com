import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middlewares/auth';
import { AppError } from '../lib/appError';

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export const uploadsDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIMES[file.mimetype] || '.jpg';
    const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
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

uploadRoutes.post('/', requireAuth, upload.single('image'), (req, res, next) => {
  if (!req.file) {
    return next(
      new AppError('NO_FILE_UPLOADED', 'Chwazi yon imaj pou voye.', 400)
    );
  }

  const baseUrl =
    process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;

  return res.status(201).json({
    url: `${baseUrl}/uploads/${req.file.filename}`,
  });
});