import { api } from './api';

export async function uploadImageBlob(
  blob: Blob,
  filename = 'image.jpg'
): Promise<string> {
  const formData = new FormData();
  formData.append('image', blob, filename);

  const { data } = await api.post<{ url: string }>('/uploads', formData);
  return data.url;
}