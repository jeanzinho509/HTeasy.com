import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middlewares/auth';
import { uploadLimiter } from '../middlewares/rateLimiter';
import { AppError } from '../lib/appError';
import {
  isCloudinaryConfigured,
  uploadMediaToCloudinary,
} from '../lib/cloudinary';

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const ALLOWED_VIDEO_MIMES: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB

export const uploadsDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VIDEO_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (
      ALLOWED_IMAGE_MIMES[file.mimetype] ||
      ALLOWED_VIDEO_MIMES[file.mimetype]
    ) {
      cb(null, true);
    } else {
      cb(
        new AppError(
          'INVALID_FILE_TYPE',
          'Fòma fichye a pa sipòte. Itilize JPG, PNG, WEBP, MP4, MOV oswa WEBM.',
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
  uploadLimiter,
  upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const files = req.files as
        | Record<string, Express.Multer.File[]>
        | undefined;
      const uploadedFile = files?.file?.[0] || files?.image?.[0];

      if (!uploadedFile) {
        return next(
          new AppError(
            'NO_FILE_UPLOADED',
            'Chwazi yon foto oswa yon videyo pou voye.',
            400
          )
        );
      }

      const isVideo = Boolean(ALLOWED_VIDEO_MIMES[uploadedFile.mimetype]);

      if (!isVideo && uploadedFile.size > MAX_IMAGE_BYTES) {
        return next(
          new AppError(
            'FILE_TOO_LARGE',
            'Imaj la twò gwo. Limit maksimòm pou foto se 5 MB.',
            400
          )
        );
      }

      const mediaType = isVideo ? 'VIDEO' : 'IMAGE';

      if (isCloudinaryConfigured()) {
        const url = await uploadMediaToCloudinary(
          uploadedFile.buffer,
          isVideo ? 'video' : 'image',
          isVideo ? 'hteasy/videos' : 'hteasy'
        );
        return res.status(201).json({ url, mediaType, storage: 'cloudinary' });
      }

      const ext =
        ALLOWED_VIDEO_MIMES[uploadedFile.mimetype] ||
        ALLOWED_IMAGE_MIMES[uploadedFile.mimetype] ||
        '.jpg';
      const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
      await fs.promises.writeFile(
        path.join(uploadsDir, uniqueName),
        uploadedFile.buffer
      );

      const baseUrl =
        process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;

      return res.status(201).json({
        url: `${baseUrl}/uploads/${uniqueName}`,
        mediaType,
        storage: 'local',
      });
    } catch (err) {
      return next(err);
    }
  }
);