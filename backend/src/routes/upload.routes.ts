import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { PrivateDocumentPurpose } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { uploadLimiter } from '../middlewares/rateLimiter';
import { AppError } from '../lib/appError';
import {
  generatePrivateCloudinarySignedUrl,
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
  uploadMediaToCloudinary,
  uploadPrivateDocumentToCloudinary,
} from '../lib/cloudinary';
import {
  detectImageMagicBytes,
  detectVideoMagicBytes,
  isPdfMagicBytes,
  MAX_PRIVATE_DOC_BYTES,
  MAX_PUBLIC_VIDEO_BYTES,
  processPrivateDocumentImage,
  processPublicImageUpload,
} from '../lib/mediaProcessor';
import { scanPrivateDocumentBuffer } from '../lib/malwareScanner';
import {
  createSignedLocalDocumentToken,
  PRIVATE_DOC_URL_TTL_SECONDS,
  verifySignedLocalDocumentToken,
} from '../lib/privateDocumentToken';
import { withRlsContext } from '../lib/rls';
import {
  extractAuditContext,
  recordAuditEvent,
} from '../services/audit.service';

export const uploadsDir = path.resolve(process.cwd(), 'uploads');
export const privateDocsDir = path.resolve(process.cwd(), '.private-documents');

const publicUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PUBLIC_VIDEO_BYTES,
    files: 1,
  },
});

const privateDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PRIVATE_DOC_BYTES,
    files: 1,
  },
});

const privateDocPurposeSchema = z.enum([
  'KYC_ID',
  'KYC_SELFIE',
  'PROOF_OF_ADDRESS',
  'DISPUTE_EVIDENCE',
]);

function assertStorageConfiguredInProduction(): void {
  if (process.env.NODE_ENV === 'production' && !isCloudinaryConfigured()) {
    throw new AppError(
      'STORAGE_NOT_CONFIGURED',
      'Sèvis depo fichye a pa konfigire nan pwodiksyon. Kontakte ekip teknik HTEasy la.',
      503
    );
  }
}

function getBaseApiUrl(req: { protocol: string; get: (h: string) => string | undefined }): string {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
}

export const uploadRoutes = Router();

/**
 * POST /api/uploads
 * Upload público de imagens (reprocessadas via sharp em WebP sem EXIF com variantes thumb/list/detail)
 * e vídeos (validados por magic bytes reais MP4/MOV/WebM, sem passar pelo sharp).
 * Mantém compatibilidade com campos 'image' e 'file' e retorno { url, mediaType, storage }.
 */
uploadRoutes.post(
  '/',
  requireAuth,
  uploadLimiter,
  publicUpload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      assertStorageConfiguredInProduction();

      const files = req.files as
        | Record<string, Express.Multer.File[]>
        | undefined;
      const uploadedFile = files?.file?.[0] || files?.image?.[0];

      if (!uploadedFile || !uploadedFile.buffer || uploadedFile.buffer.length === 0) {
        return next(
          new AppError(
            'NO_FILE_UPLOADED',
            'Chwazi yon foto oswa yon videyo pou voye.',
            400
          )
        );
      }

      const buffer = uploadedFile.buffer;
      const detectedImage = detectImageMagicBytes(buffer);
      const detectedVideo = !detectedImage ? detectVideoMagicBytes(buffer) : null;

      // 1. Fluxo de vídeo (preserva MP4/MOV/WebM validado por magic bytes reais, sem sharp)
      if (detectedVideo) {
        if (buffer.length > MAX_PUBLIC_VIDEO_BYTES) {
          return next(
            new AppError(
              'FILE_TOO_LARGE',
              'Videyo a twò gwo. Limit maksimòm lan se 25 MB.',
              400
            )
          );
        }

        const fileId = crypto.randomUUID();

        if (isCloudinaryConfigured()) {
          const url = await uploadMediaToCloudinary(
            buffer,
            'video',
            'hteasy/videos',
            fileId
          );
          return res.status(201).json({
            url,
            mediaType: 'VIDEO',
            bytes: buffer.length,
            storage: 'cloudinary',
          });
        }

        await fs.promises.mkdir(uploadsDir, { recursive: true });
        const ext = detectedVideo === 'webm' ? '.webm' : '.mp4';
        const uniqueName = `${fileId}${ext}`;
        await fs.promises.writeFile(path.join(uploadsDir, uniqueName), buffer);

        const baseUrl = getBaseApiUrl(req);
        return res.status(201).json({
          url: `${baseUrl}/uploads/${uniqueName}`,
          mediaType: 'VIDEO',
          bytes: buffer.length,
          storage: 'local',
        });
      }

      // 2. Fluxo de imagem (obrigatório reprocessar no servidor via sharp -> WebP sem EXIF)
      if (!detectedImage) {
        return next(
          new AppError(
            'INVALID_FILE_TYPE',
            'Fòma fichye a pa valid. Voye sèlman foto JPG, PNG, WEBP oswa videyo MP4, MOV, WEBM reyèl.',
            400
          )
        );
      }

      const processed = await processPublicImageUpload(buffer);
      const baseId = crypto.randomUUID();

      if (isCloudinaryConfigured()) {
        const [detailRes, listRes, thumbRes] = await Promise.all([
          uploadBufferToCloudinary(processed.detail.buffer, {
            resourceType: 'image',
            folder: 'hteasy',
            publicId: `${baseId}-detail`,
            format: 'webp',
            accessType: 'upload',
          }),
          uploadBufferToCloudinary(processed.list.buffer, {
            resourceType: 'image',
            folder: 'hteasy',
            publicId: `${baseId}-list`,
            format: 'webp',
            accessType: 'upload',
          }),
          uploadBufferToCloudinary(processed.thumb.buffer, {
            resourceType: 'image',
            folder: 'hteasy',
            publicId: `${baseId}-thumb`,
            format: 'webp',
            accessType: 'upload',
          }),
        ]);

        return res.status(201).json({
          url: detailRes.secureUrl,
          variants: {
            thumb: thumbRes.secureUrl,
            list: listRes.secureUrl,
            detail: detailRes.secureUrl,
          },
          width: processed.detail.width,
          height: processed.detail.height,
          bytes: processed.detail.bytes,
          format: 'webp',
          mediaType: 'IMAGE',
          storage: 'cloudinary',
        });
      }

      // Fallback local apenas fora de produção (validado acima)
      await fs.promises.mkdir(uploadsDir, { recursive: true });
      const detailName = `${baseId}-detail.webp`;
      const listName = `${baseId}-list.webp`;
      const thumbName = `${baseId}-thumb.webp`;

      await Promise.all([
        fs.promises.writeFile(
          path.join(uploadsDir, detailName),
          processed.detail.buffer
        ),
        fs.promises.writeFile(
          path.join(uploadsDir, listName),
          processed.list.buffer
        ),
        fs.promises.writeFile(
          path.join(uploadsDir, thumbName),
          processed.thumb.buffer
        ),
      ]);

      const baseUrl = getBaseApiUrl(req);
      const detailUrl = `${baseUrl}/uploads/${detailName}`;
      const listUrl = `${baseUrl}/uploads/${listName}`;
      const thumbUrl = `${baseUrl}/uploads/${thumbName}`;

      return res.status(201).json({
        url: detailUrl,
        variants: {
          thumb: thumbUrl,
          list: listUrl,
          detail: detailUrl,
        },
        width: processed.detail.width,
        height: processed.detail.height,
        bytes: processed.detail.bytes,
        format: 'webp',
        mediaType: 'IMAGE',
        storage: 'local',
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/uploads/private-document
 * Upload privado para documentos KYC e evidências de disputa (imagem reprocessada sem EXIF ou PDF escaneado).
 * Nunca expõe URL pública permanente nem storageKey.
 */
uploadRoutes.post(
  '/private-document',
  requireAuth,
  uploadLimiter,
  privateDocUpload.fields([
    { name: 'document', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      assertStorageConfiguredInProduction();

      const purpose: PrivateDocumentPurpose = privateDocPurposeSchema.parse(
        (req.body as { purpose?: unknown } | undefined)?.purpose
      );

      const files = req.files as
        | Record<string, Express.Multer.File[]>
        | undefined;
      const uploadedFile = files?.document?.[0] || files?.file?.[0];

      if (!uploadedFile || !uploadedFile.buffer || uploadedFile.buffer.length === 0) {
        return next(
          new AppError(
            'NO_FILE_UPLOADED',
            'Chwazi yon dokiman (JPG, PNG, WEBP oswa PDF) pou voye.',
            400
          )
        );
      }

      const rawBuffer = uploadedFile.buffer;
      if (rawBuffer.length > MAX_PRIVATE_DOC_BYTES) {
        return next(
          new AppError(
            'FILE_TOO_LARGE',
            'Dokiman an twò gwo. Limit maksimòm lan se 10 MB.',
            400
          )
        );
      }

      const isImage = Boolean(detectImageMagicBytes(rawBuffer));
      const isPdf = !isImage && isPdfMagicBytes(rawBuffer);

      if (!isImage && !isPdf) {
        return next(
          new AppError(
            'INVALID_FILE_TYPE',
            'Fòma dokiman an pa valid. Voye yon imaj JPG, PNG, WEBP oswa yon PDF reyèl.',
            400
          )
        );
      }

      let finalBuffer: Buffer;
      let finalMimeType: 'image/webp' | 'application/pdf';

      if (isImage) {
        const processed = await processPrivateDocumentImage(rawBuffer);
        finalBuffer = processed.buffer;
        finalMimeType = 'image/webp';
      } else {
        finalBuffer = rawBuffer;
        finalMimeType = 'application/pdf';
      }

      // Camada antimalware: se detectar ameaça, aborta antes de persistir no storage ou banco
      const scanStatus = await scanPrivateDocumentBuffer(finalBuffer, {
        mimeType: finalMimeType,
      });

      const sha256 = crypto
        .createHash('sha256')
        .update(finalBuffer)
        .digest('hex');

      let storageProvider: 'cloudinary' | 'local';
      let storageKey: string;

      if (isCloudinaryConfigured()) {
        const uploaded = await uploadPrivateDocumentToCloudinary(finalBuffer, {
          resourceType: isPdf ? 'raw' : 'image',
          format: isPdf ? 'pdf' : 'webp',
        });
        storageProvider = 'cloudinary';
        storageKey = uploaded.storageKey;
      } else {
        await fs.promises.mkdir(privateDocsDir, { recursive: true });
        const ext = isPdf ? '.pdf' : '.webp';
        storageKey = `${crypto.randomUUID()}${ext}`;
        await fs.promises.writeFile(
          path.join(privateDocsDir, storageKey),
          finalBuffer
        );
        storageProvider = 'local';
      }

      const created = await prisma.privateDocument.create({
        data: {
          ownerId: req.user!.id,
          purpose,
          storageProvider,
          storageKey,
          mimeType: finalMimeType,
          sizeBytes: finalBuffer.length,
          sha256,
          scanStatus,
        },
        select: {
          id: true,
          purpose: true,
          mimeType: true,
          sizeBytes: true,
          scanStatus: true,
          createdAt: true,
        },
      });

      return res.status(201).json({ document: created });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/uploads/private-document
 * Lista metadados seguros dos documentos privados do próprio usuário,
 * ou de um candidato específico (?ownerId=<uuid>) exclusivamente para ADMIN com 2FA (aal2).
 * Nunca expõe storageKey nem sha256.
 */
uploadRoutes.get(
  '/private-document',
  requireAuth,
  uploadLimiter,
  async (req, res, next) => {
    try {
      const rawOwnerId =
        typeof req.query.ownerId === 'string' ? req.query.ownerId.trim() : '';

      let targetOwnerId = req.user!.id;

      if (rawOwnerId && rawOwnerId !== req.user!.id) {
        const parsedOwnerId = z
          .string()
          .uuid('Idantifyan itilizatè a pa valid.')
          .parse(rawOwnerId);

        if (req.user!.role !== 'ADMIN') {
          return next(
            new AppError(
              'FORBIDDEN',
              'Ou pa gen pèmisyon pou konsilte dokiman prive yon lòt itilizatè.',
              403
            )
          );
        }

        if (!req.user!.twoFactorEnabled) {
          return next(
            new AppError(
              'MFA_SETUP_REQUIRED',
              'Ou dwe aktive 2FA pou konsilte dokiman prive kliyan yo.',
              403
            )
          );
        }

        if (req.user!.aal !== 'aal2') {
          return next(
            new AppError(
              'MFA_VERIFICATION_REQUIRED',
              'Konfime kòd 2FA ou a pou konsilte dokiman prive sa yo.',
              403
            )
          );
        }

        targetOwnerId = parsedOwnerId;
      }

      const documents = await withRlsContext(
        { userId: req.user!.id, role: req.user!.role },
        async (tx) =>
          tx.privateDocument.findMany({
            where: { ownerId: targetOwnerId },
            orderBy: { createdAt: 'desc' },
            take: 25,
            select: {
              id: true,
              ownerId: true,
              purpose: true,
              mimeType: true,
              sizeBytes: true,
              scanStatus: true,
              createdAt: true,
            },
          })
      );

      return res.status(200).json({ documents });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/uploads/private-document/download?token=...
 * Download protegido por token HMAC-SHA256 de curta duração para o modo local (dev/test).
 */
uploadRoutes.get(
  '/private-document/download',
  uploadLimiter,
  async (req, res, next) => {
    try {
      const rawToken =
        typeof req.query.token === 'string' ? req.query.token : '';
      const payload = verifySignedLocalDocumentToken(rawToken);

      const doc = await prisma.privateDocument.findUnique({
        where: { id: payload.docId },
        select: {
          id: true,
          storageProvider: true,
          storageKey: true,
          mimeType: true,
        },
      });

      if (!doc || doc.storageProvider !== 'local') {
        return next(
          new AppError(
            'DOCUMENT_NOT_FOUND',
            'Dokiman ou chèche a pa disponib.',
            404
          )
        );
      }

      // Garante ausência de path traversal
      if (path.basename(doc.storageKey) !== doc.storageKey) {
        return next(
          new AppError('INVALID_SIGNED_URL', 'Lyen dokiman an pa valid.', 403)
        );
      }

      const fullPath = path.join(privateDocsDir, doc.storageKey);
      let fileBuffer: Buffer;
      try {
        fileBuffer = await fs.promises.readFile(fullPath);
      } catch {
        return next(
          new AppError(
            'DOCUMENT_NOT_FOUND',
            'Dokiman ou chèche a pa disponib.',
            404
          )
        );
      }

      const ext = doc.mimeType === 'application/pdf' ? 'pdf' : 'webp';
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="document.${ext}"`
      );
      res.setHeader('Content-Type', doc.mimeType);
      return res.status(200).send(fileBuffer);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/uploads/private-document/:id/signed-url
 * Gera URL assinada de validade curta (120s) apenas para o dono do documento ou ADMIN (com 2FA).
 */
uploadRoutes.get(
  '/private-document/:id/signed-url',
  requireAuth,
  uploadLimiter,
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const doc = await withRlsContext(
        { userId: req.user!.id, role: req.user!.role },
        async (tx) =>
          tx.privateDocument.findUnique({
            where: { id },
            select: {
              id: true,
              ownerId: true,
              storageProvider: true,
              storageKey: true,
              mimeType: true,
            },
          })
      );

      if (!doc) {
        return next(
          new AppError(
            'DOCUMENT_NOT_FOUND',
            'Dokiman ou chèche a pa egziste.',
            404
          )
        );
      }

      const isOwner = doc.ownerId === req.user!.id;
      const isAdmin = req.user!.role === 'ADMIN';

      if (!isOwner && !isAdmin) {
        return next(
          new AppError(
            'FORBIDDEN',
            'Ou pa gen pèmisyon pou aksè dokiman prive sa a.',
            403
          )
        );
      }

      if (!isOwner && isAdmin) {
        if (!req.user!.twoFactorEnabled) {
          return next(
            new AppError(
              'MFA_SETUP_REQUIRED',
              'Ou dwe aktive 2FA pou konsilte dokiman prive kliyan yo.',
              403
            )
          );
        }
        if (req.user!.aal !== 'aal2') {
          return next(
            new AppError(
              'MFA_VERIFICATION_REQUIRED',
              'Konfime kòd 2FA ou a pou konsilte dokiman prive sa a.',
              403
            )
          );
        }
      }

      const auditCtx = extractAuditContext(req);
      await recordAuditEvent({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'PRIVATE_DOCUMENT_ACCESSED',
        targetType: 'PrivateDocument',
        targetId: doc.id,
        ipHash: auditCtx.ipHash,
        userAgent: auditCtx.userAgent,
        metadata: {
          ownerId: doc.ownerId,
          accessType: isOwner ? 'owner' : 'admin',
          mimeType: doc.mimeType,
        },
      });

      if (doc.storageProvider === 'cloudinary') {
        const signed = generatePrivateCloudinarySignedUrl(
          doc.storageKey,
          doc.mimeType,
          PRIVATE_DOC_URL_TTL_SECONDS
        );
        return res.status(200).json({
          url: signed.url,
          expiresAt: signed.expiresAt.toISOString(),
          expiresInSeconds: PRIVATE_DOC_URL_TTL_SECONDS,
        });
      }

      const { token, expiresAt } = createSignedLocalDocumentToken(
        doc.id,
        PRIVATE_DOC_URL_TTL_SECONDS
      );
      const baseUrl = getBaseApiUrl(req);
      return res.status(200).json({
        url: `${baseUrl}/api/uploads/private-document/download?token=${encodeURIComponent(token)}`,
        expiresAt: expiresAt.toISOString(),
        expiresInSeconds: PRIVATE_DOC_URL_TTL_SECONDS,
      });
    } catch (err) {
      return next(err);
    }
  }
);