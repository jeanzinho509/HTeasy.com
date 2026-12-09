import * as ImagePicker from 'expo-image-picker';
import { api, getStoredToken } from './api';
import type { MediaType } from '../types';

export interface UploadedMediaResult {
  url: string;
  mediaType: MediaType;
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
  kind: 'image' | 'video' = 'image'
): Promise<UploadedMediaResult | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new Error('CAMERA_PERMISSION_DENIED');
    }
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error('LIBRARY_PERMISSION_DENIED');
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

  const token = await getStoredToken();
  const baseUrl = (api.defaults.baseURL || '').replace(/\/$/, '');

  const response = await fetch(`${baseUrl}/uploads`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
  });

  if (!response.ok) {
    throw new Error('UPLOAD_FAILED');
  }

  const data = (await response.json()) as {
    url: string;
    mediaType?: MediaType;
  };

  return {
    url: data.url,
    mediaType: data.mediaType ?? (isVideo ? 'VIDEO' : 'IMAGE'),
  };
}

export async function pickAndUploadImage(
  source: 'camera' | 'library'
): Promise<string | null> {
  const uploaded = await pickAndUploadMedia(source, 'image');
  return uploaded ? uploaded.url : null;
}