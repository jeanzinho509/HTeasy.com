import { api } from './api';
import { extractApiErrorCode } from './idempotency';
import type {
  PrivateDocumentPurpose,
  PrivateDocumentSignedUrlResponse,
  PrivateDocumentSummary,
} from '../types';

export const MAX_PUBLIC_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PUBLIC_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_PRIVATE_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);
const ALLOWED_PRIVATE_DOC_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const ALLOWED_VIDEO_EXTS = new Set(['mp4', 'mov', 'webm']);
const ALLOWED_PRIVATE_DOC_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf']);

export class ClientUploadValidationError extends Error {
  readonly code: 'INVALID_FILE_TYPE' | 'FILE_TOO_LARGE';

  constructor(code: 'INVALID_FILE_TYPE' | 'FILE_TOO_LARGE') {
    super(code);
    this.name = 'ClientUploadValidationError';
    this.code = code;
  }
}

function getFileExtension(name?: string): string {
  if (!name) return '';
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function validatePublicImageFile(
  file: Blob,
  filename?: string
): void {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(
    filename || (file instanceof File ? file.name : undefined)
  );

  const mimeOk = mime ? ALLOWED_IMAGE_MIMES.has(mime) : ALLOWED_IMAGE_EXTS.has(ext);
  if (!mimeOk) {
    throw new ClientUploadValidationError('INVALID_FILE_TYPE');
  }

  if (file.size > MAX_PUBLIC_IMAGE_BYTES) {
    throw new ClientUploadValidationError('FILE_TOO_LARGE');
  }
}

export function validatePublicMediaFile(
  file: Blob,
  filename?: string
): 'image' | 'video' {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(
    filename || (file instanceof File ? file.name : undefined)
  );

  const isVideo = mime
    ? ALLOWED_VIDEO_MIMES.has(mime)
    : ALLOWED_VIDEO_EXTS.has(ext);

  if (isVideo) {
    if (file.size > MAX_PUBLIC_VIDEO_BYTES) {
      throw new ClientUploadValidationError('FILE_TOO_LARGE');
    }
    return 'video';
  }

  const isImage = mime
    ? ALLOWED_IMAGE_MIMES.has(mime)
    : ALLOWED_IMAGE_EXTS.has(ext);

  if (!isImage) {
    throw new ClientUploadValidationError('INVALID_FILE_TYPE');
  }

  if (file.size > MAX_PUBLIC_IMAGE_BYTES) {
    throw new ClientUploadValidationError('FILE_TOO_LARGE');
  }

  return 'image';
}

export function validatePrivateDocumentFile(
  file: Blob,
  filename?: string
): void {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(
    filename || (file instanceof File ? file.name : undefined)
  );

  const mimeOk = mime
    ? ALLOWED_PRIVATE_DOC_MIMES.has(mime)
    : ALLOWED_PRIVATE_DOC_EXTS.has(ext);

  if (!mimeOk) {
    throw new ClientUploadValidationError('INVALID_FILE_TYPE');
  }

  if (file.size > MAX_PRIVATE_DOCUMENT_BYTES) {
    throw new ClientUploadValidationError('FILE_TOO_LARGE');
  }
}

export function resolveUploadErrorCode(err: unknown): string | undefined {
  if (err instanceof ClientUploadValidationError) {
    return err.code;
  }
  return extractApiErrorCode(err);
}

export interface UploadProgressOptions {
  onProgress?: (percent: number) => void;
}

export async function uploadImageBlob(
  blob: Blob,
  filename = 'image.jpg',
  options?: UploadProgressOptions
): Promise<string> {
  validatePublicImageFile(blob, filename);

  const formData = new FormData();
  formData.append('image', blob, filename);

  const { data } = await api.post<{ url: string }>('/uploads', formData, {
    onUploadProgress: options?.onProgress
      ? (evt) => {
          if (evt.total && evt.total > 0) {
            const pct = Math.min(
              100,
              Math.max(0, Math.round((evt.loaded / evt.total) * 100))
            );
            options.onProgress?.(pct);
          }
        }
      : undefined,
  });

  return data.url;
}

export async function uploadPrivateDocument(
  file: File,
  purpose: PrivateDocumentPurpose,
  options?: UploadProgressOptions
): Promise<PrivateDocumentSummary> {
  validatePrivateDocumentFile(file, file.name);

  const formData = new FormData();
  formData.append('purpose', purpose);
  formData.append('document', file, file.name);

  const { data } = await api.post<{ document: PrivateDocumentSummary }>(
    '/uploads/private-document',
    formData,
    {
      onUploadProgress: options?.onProgress
        ? (evt) => {
            if (evt.total && evt.total > 0) {
              const pct = Math.min(
                100,
                Math.max(0, Math.round((evt.loaded / evt.total) * 100))
              );
              options.onProgress?.(pct);
            }
          }
        : undefined,
    }
  );

  return data.document;
}

export async function listPrivateDocuments(
  ownerId?: string
): Promise<PrivateDocumentSummary[]> {
  const { data } = await api.get<{ documents: PrivateDocumentSummary[] }>(
    '/uploads/private-document',
    ownerId ? { params: { ownerId } } : undefined
  );
  return data.documents;
}

export async function getPrivateDocumentSignedUrl(
  documentId: string
): Promise<PrivateDocumentSignedUrlResponse> {
  const { data } = await api.get<PrivateDocumentSignedUrlResponse>(
    `/uploads/private-document/${documentId}/signed-url`
  );
  return data;
}