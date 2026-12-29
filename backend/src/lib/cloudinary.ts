import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { AppError } from './appError';
import { redactForLog } from './logRedactor';

export const CLOUDINARY_TIMEOUT_MS = 15_000;

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

let lastConfigSignature = '';

function ensureConfigured() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';
  const signature = `${cloudName}:${apiKey}:${apiSecret.length}`;
  if (signature === lastConfigSignature && cloudName) return;

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  lastConfigSignature = signature;
}

export interface UploadMediaOptions {
  resourceType?: 'image' | 'video' | 'raw';
  folder?: string;
  publicId?: string;
  format?: string;
  accessType?: 'upload' | 'authenticated';
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  resourceType: 'image' | 'video' | 'raw';
}

export async function uploadBufferToCloudinary(
  buffer: Buffer,
  options: UploadMediaOptions = {}
): Promise<CloudinaryUploadResult> {
  ensureConfigured();

  const resourceType = options.resourceType ?? 'image';
  const folder = options.folder ?? 'hteasy';
  const publicId = options.publicId ?? crypto.randomUUID();
  const accessType = options.accessType ?? 'upload';

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new AppError(
          'UPLOAD_TIMEOUT',
          'Telechajman fichye a pran twòp tan. Eseye ankò.',
          504
        )
      );
    }, CLOUDINARY_TIMEOUT_MS);

    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: resourceType,
        type: accessType,
        overwrite: false,
        unique_filename: false,
        use_filename: false,
        timeout: CLOUDINARY_TIMEOUT_MS,
        ...(options.format ? { format: options.format } : {}),
      },
      (error, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        if (error || !result?.secure_url || !result?.public_id) {
          console.error(
            '[HTEasy Cloudinary] Upload failed:',
            redactForLog(error)
          );
          reject(
            new AppError(
              'UPLOAD_ERROR',
              'Nou pa t ka sove fichye a sou sèvè a. Eseye ankò.',
              502
            )
          );
          return;
        }

        resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id,
          resourceType,
        });
      }
    );

    stream.on('error', (streamErr) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      console.error(
        '[HTEasy Cloudinary] Stream error:',
        redactForLog(streamErr)
      );
      reject(
        new AppError(
          'UPLOAD_ERROR',
          'Nou pa t ka sove fichye a sou sèvè a. Eseye ankò.',
          502
        )
      );
    });

    stream.end(buffer);
  });
}

export async function uploadMediaToCloudinary(
  buffer: Buffer,
  resourceType: 'image' | 'video' = 'image',
  folder = 'hteasy',
  publicId?: string
): Promise<string> {
  const result = await uploadBufferToCloudinary(buffer, {
    resourceType,
    folder,
    publicId,
    accessType: 'upload',
  });
  return result.secureUrl;
}

export async function uploadImageToCloudinary(
  buffer: Buffer,
  folder = 'hteasy',
  publicId?: string
): Promise<string> {
  return uploadMediaToCloudinary(buffer, 'image', folder, publicId);
}

/**
 * Envia documento privado (KYC/comprovante) em área autenticada no Cloudinary.
 */
export async function uploadPrivateDocumentToCloudinary(
  buffer: Buffer,
  options: { resourceType: 'image' | 'raw'; format: 'webp' | 'pdf' }
): Promise<{ storageKey: string; resourceType: 'image' | 'raw' }> {
  const result = await uploadBufferToCloudinary(buffer, {
    resourceType: options.resourceType,
    folder: 'hteasy-private/documents',
    publicId: crypto.randomUUID(),
    format: options.format,
    accessType: 'authenticated',
  });
  return {
    storageKey: result.publicId,
    resourceType: options.resourceType,
  };
}

/**
 * Gera URL assinada de curta duração (padrão 120s) para documento privado no Cloudinary.
 */
export function generatePrivateCloudinarySignedUrl(
  storageKey: string,
  mimeType: string,
  expiresInSeconds = 120
): { url: string; expiresAt: Date } {
  ensureConfigured();
  const expiresAtEpoch = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const isPdf = mimeType === 'application/pdf';
  const format = isPdf ? 'pdf' : 'webp';
  const resourceType = isPdf ? 'raw' : 'image';

  const url = cloudinary.utils.private_download_url(storageKey, format, {
    resource_type: resourceType,
    type: 'authenticated',
    expires_at: expiresAtEpoch,
    attachment: true,
  });

  return {
    url,
    expiresAt: new Date(expiresAtEpoch * 1000),
  };
}

/**
 * Remove documento privado do Cloudinary de forma tolerante a falhas
 * (usado na exclusão/anonimização de conta para nunca bloquear a limpeza do banco).
 */
export async function deletePrivateDocumentFromCloudinary(
  storageKey: string,
  mimeType: string
): Promise<boolean> {
  if (!isCloudinaryConfigured()) {
    return false;
  }

  ensureConfigured();
  const resourceType = mimeType === 'application/pdf' ? 'raw' : 'image';

  try {
    await Promise.race([
      cloudinary.uploader.destroy(storageKey, {
        resource_type: resourceType,
        type: 'authenticated',
        invalidate: true,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('CLOUDINARY_DELETE_TIMEOUT')), CLOUDINARY_TIMEOUT_MS)
      ),
    ]);
    return true;
  } catch (err) {
    console.error(
      '[HTEasy Cloudinary] Best-effort private document deletion failed:',
      redactForLog(err)
    );
    return false;
  }
}