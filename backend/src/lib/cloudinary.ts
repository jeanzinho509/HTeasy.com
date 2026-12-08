import { v2 as cloudinary } from 'cloudinary';
import { AppError } from './appError';

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

let configured = false;

function ensureConfigured() {
  if (configured) return;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  configured = true;
}

export async function uploadMediaToCloudinary(
  buffer: Buffer,
  resourceType: 'image' | 'video' = 'image',
  folder = 'hteasy'
): Promise<string> {
  ensureConfigured();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
        ...(resourceType === 'image'
          ? { transformation: [{ quality: 'auto', fetch_format: 'auto' }] }
          : {}),
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          console.error('Erro no upload para Cloudinary:', error);
          reject(
            new AppError(
              'UPLOAD_ERROR',
              'Nou pa t ka sove fichye a sou sèvè a. Eseye ankò.',
              502
            )
          );
          return;
        }
        resolve(result.secure_url);
      }
    );

    stream.end(buffer);
  });
}

export async function uploadImageToCloudinary(
  buffer: Buffer,
  folder = 'hteasy'
): Promise<string> {
  return uploadMediaToCloudinary(buffer, 'image', folder);
}