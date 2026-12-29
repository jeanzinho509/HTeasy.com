import * as ImagePicker from 'expo-image-picker';
import axios from 'axios';
import { api } from './api';
import type {
  MediaType,
  PrivateDocumentPurpose,
  PrivateDocumentSignedUrlResponse,
  PrivateDocumentSummary,
} from '../types';

export const MAX_PUBLIC_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PUBLIC_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_PRIVATE_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export interface UploadedMediaResult {
  url: string;
  mediaType: MediaType;
}

export interface UploadProgressOptions {
  onProgress?: (percent: number) => void;
}

export class MobileUploadError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'MobileUploadError';
    this.code = code;
  }
}

export function resolveMobileUploadErrorCode(err: unknown): string | undefined {
  if (err instanceof MobileUploadError) {
    return err.code;
  }
  if (axios.isAxiosError(err)) {
    const code = (err.response?.data as { code?: unknown } | undefined)?.code;
    if (typeof code === 'string' && code.trim().length > 0) {
      return code.trim();
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return undefined;
}

export function isVideoUrl(url: string, mediaType?: MediaType): boolean {
  if (mediaType === 'VIDEO') return true;
  const lower = url.toLowerCase();
  return (
    lower.includes('/video/upload/') ||
    /\.(mp4|mov|webm)(\?.*)?$/.test(lower)
  );
}

export async function pickAndUploadMedia(
  source: 'camera' | 'library',
  kind: 'image' | 'video' = 'image',
  progressOptions?: UploadProgressOptions
): Promise<UploadedMediaResult | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new MobileUploadError('CAMERA_PERMISSION_DENIED');
    }
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new MobileUploadError('LIBRARY_PERMISSION_DENIED');
    }
  }

  const options: ImagePicker.ImagePickerOptions =
    kind === 'video'
      ? {
          mediaTypes: ['videos'],
          videoMaxDuration: 60,
          quality: 0.7,
        }
      : {
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        };

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  if (result.canceled || !result.assets?.[0]?.uri) {
    return null;
  }

  const asset = result.assets[0];
  const uri = asset.uri;
  const isVideo = kind === 'video' || asset.type === 'video';
  const rawExt = uri.split('.').pop()?.toLowerCase();

  // Validação prévia de tamanho no cliente para evitar desperdício em 3G
  if (typeof asset.fileSize === 'number') {
    const limit = isVideo ? MAX_PUBLIC_VIDEO_BYTES : MAX_PUBLIC_IMAGE_BYTES;
    if (asset.fileSize > limit) {
      throw new MobileUploadError('FILE_TOO_LARGE');
    }
  }

  let ext = 'jpg';
  let mimeType = 'image/jpeg';

  if (isVideo) {
    ext = rawExt === 'mov' ? 'mov' : rawExt === 'webm' ? 'webm' : 'mp4';
    mimeType =
      asset.mimeType ||
      (ext === 'mov'
        ? 'video/quicktime'
        : ext === 'webm'
          ? 'video/webm'
          : 'video/mp4');
  } else {
    ext = rawExt === 'png' || rawExt === 'webp' ? rawExt : 'jpg';
    mimeType =
      asset.mimeType ||
      (ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/jpeg');
  }

  const formData = new FormData();
  formData.append('file', {
    uri,
    name: `hteasy-${Date.now()}.${ext}`,
    type: mimeType,
  } as unknown as Blob);

  try {
    const { data } = await api.post<{
      url: string;
      mediaType?: MediaType;
    }>('/uploads', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      onUploadProgress: progressOptions?.onProgress
        ? (evt) => {
            if (evt.total && evt.total > 0) {
              const pct = Math.min(
                100,
                Math.max(0, Math.round((evt.loaded / evt.total) * 100))
              );
              progressOptions.onProgress?.(pct);
            }
          }
        : undefined,
    });

    return {
      url: data.url,
      mediaType: data.mediaType ?? (isVideo ? 'VIDEO' : 'IMAGE'),
    };
  } catch (err) {
    const code = resolveMobileUploadErrorCode(err);
    throw new MobileUploadError(code || 'UPLOAD_FAILED');
  }
}

export async function pickAndUploadImage(
  source: 'camera' | 'library',
  progressOptions?: UploadProgressOptions
): Promise<string | null> {
  const uploaded = await pickAndUploadMedia(source, 'image', progressOptions);
  return uploaded ? uploaded.url : null;
}

export async function pickAndUploadPrivateDocument(
  source: 'camera' | 'library',
  purpose: PrivateDocumentPurpose,
  progressOptions?: UploadProgressOptions
): Promise<PrivateDocumentSummary | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new MobileUploadError('CAMERA_PERMISSION_DENIED');
    }
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new MobileUploadError('LIBRARY_PERMISSION_DENIED');
    }
  }

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.85,
  };

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  if (result.canceled || !result.assets?.[0]?.uri) {
    return null;
  }

  const asset = result.assets[0];
  if (
    typeof asset.fileSize === 'number' &&
    asset.fileSize > MAX_PRIVATE_DOCUMENT_BYTES
  ) {
    throw new MobileUploadError('FILE_TOO_LARGE');
  }

  const rawExt = asset.uri.split('.').pop()?.toLowerCase();
  const ext = rawExt === 'png' || rawExt === 'webp' ? rawExt : 'jpg';
  const mimeType =
    asset.mimeType ||
    (ext === 'png'
      ? 'image/png'
      : ext === 'webp'
        ? 'image/webp'
        : 'image/jpeg');

  const formData = new FormData();
  formData.append('purpose', purpose);
  formData.append('document', {
    uri: asset.uri,
    name: `kyc-${Date.now()}.${ext}`,
    type: mimeType,
  } as unknown as Blob);

  try {
    const { data } = await api.post<{ document: PrivateDocumentSummary }>(
      '/uploads/private-document',
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: progressOptions?.onProgress
          ? (evt) => {
              if (evt.total && evt.total > 0) {
                const pct = Math.min(
                  100,
                  Math.max(0, Math.round((evt.loaded / evt.total) * 100))
                );
                progressOptions.onProgress?.(pct);
              }
            }
          : undefined,
      }
    );
    return data.document;
  } catch (err) {
    const code = resolveMobileUploadErrorCode(err);
    throw new MobileUploadError(code || 'UPLOAD_FAILED');
  }
}

export async function listPrivateDocuments(): Promise<PrivateDocumentSummary[]> {
  const { data } = await api.get<{ documents: PrivateDocumentSummary[] }>(
    '/uploads/private-document'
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