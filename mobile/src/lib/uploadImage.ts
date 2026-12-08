import * as ImagePicker from 'expo-image-picker';
import { api, getStoredToken } from './api';

export async function pickAndUploadImage(
  source: 'camera' | 'library'
): Promise<string | null> {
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

  const options: ImagePicker.ImagePickerOptions = {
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
  const rawExt = uri.split('.').pop()?.toLowerCase();
  const ext = rawExt === 'png' || rawExt === 'webp' ? rawExt : 'jpg';
  const mimeType =
    asset.mimeType ||
    (ext === 'png'
      ? 'image/png'
      : ext === 'webp'
        ? 'image/webp'
        : 'image/jpeg');

  const formData = new FormData();
  formData.append('image', {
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

  const data = (await response.json()) as { url: string };
  return data.url;
}