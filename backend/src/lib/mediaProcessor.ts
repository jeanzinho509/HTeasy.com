import sharp from 'sharp';
import { AppError } from './appError';

export type DetectedImageFormat = 'jpeg' | 'png' | 'webp';
export type DetectedVideoFormat = 'mp4' | 'webm';

export const MAX_PUBLIC_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PRIVATE_DOC_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PUBLIC_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_IMAGE_DIMENSION = 4096;
export const MAX_INPUT_PIXELS = MAX_IMAGE_DIMENSION * MAX_IMAGE_DIMENSION;

export const DETAIL_MAX_PX = 1200;
export const LIST_MAX_PX = 640;
export const THUMB_MAX_PX = 320;
export const PRIVATE_DOC_MAX_PX = 1600;

export const DETAIL_TARGET_BYTES = 300 * 1024; // ~300 KB
export const LIST_TARGET_BYTES = 100 * 1024; // ~100 KB
export const THUMB_TARGET_BYTES = 45 * 1024; // ~45 KB

export interface ProcessedImageVariant {
  buffer: Buffer;
  width: number;
  height: number;
  bytes: number;
  format: 'webp';
}

export interface ProcessedImageBundle {
  detail: ProcessedImageVariant;
  list: ProcessedImageVariant;
  thumb: ProcessedImageVariant;
}

/**
 * Detecta tipo real de imagem exclusivamente pelos magic bytes do buffer.
 * Nunca confia em Content-Type ou extensão enviados pelo cliente.
 */
export function detectImageMagicBytes(
  buffer: Buffer
): DetectedImageFormat | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  return null;
}

/**
 * Detecta vídeo real pelos magic bytes (MP4/MOV ISO-BMFF 'ftyp' ou WebM EBML 1A 45 DF A3).
 */
export function detectVideoMagicBytes(
  buffer: Buffer
): DetectedVideoFormat | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // MP4 / QuickTime MOV: bytes 4..7 == 'ftyp'
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'mp4';
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return 'webm';
  }

  return null;
}

/**
 * Detecta assinatura real de PDF (%PDF-).
 */
export function isPdfMagicBytes(buffer: Buffer): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return false;
  }
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function assertNotTextOrSvgPayload(buffer: Buffer): void {
  const head = buffer
    .subarray(0, Math.min(buffer.length, 512))
    .toString('utf8')
    .trimStart()
    .toLowerCase();

  if (
    head.startsWith('<svg') ||
    head.startsWith('<?xml') ||
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<script') ||
    head.startsWith('<?php')
  ) {
    throw new AppError(
      'INVALID_FILE_TYPE',
      'Fòma fichye a pa otorize. Voye sèlman imaj JPG, PNG oswa WEBP ki valid.',
      400
    );
  }
}

async function encodeWebpWithinBudget(
  sourceBuffer: Buffer,
  maxDimension: number,
  targetBytes: number,
  initialQuality: number
): Promise<ProcessedImageVariant> {
  const qualitySteps = [initialQuality, 74, 66, 58, 50];
  let lastResult: ProcessedImageVariant | null = null;

  for (const quality of qualitySteps) {
    const { data, info } = await sharp(sourceBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    })
      .rotate()
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({
        quality,
        effort: 4,
      })
      .toBuffer({ resolveWithObject: true });

    lastResult = {
      buffer: data,
      width: info.width,
      height: info.height,
      bytes: data.length,
      format: 'webp',
    };

    if (data.length <= targetBytes) {
      return lastResult;
    }
  }

  return lastResult!;
}

async function validateImageBufferStrict(
  buffer: Buffer,
  maxBytes: number
): Promise<void> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(
      'NO_FILE_UPLOADED',
      'Chwazi yon foto ki valid pou voye.',
      400
    );
  }

  if (buffer.length > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new AppError(
      'FILE_TOO_LARGE',
      `Imaj la twò gwo. Limit maksimòm lan se ${limitMb} MB.`,
      400
    );
  }

  assertNotTextOrSvgPayload(buffer);

  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    throw new AppError(
      'INVALID_FILE_TYPE',
      'Fòma fichye a pa valid. Voye sèlman imaj JPG, PNG oswa WEBP reyèl.',
      400
    );
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new AppError(
      'INVALID_FILE_TYPE',
      'Nou pa t ka li imaj la. Verifye fichye a epi eseye ankò.',
      400
    );
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width <= 0 ||
    metadata.height <= 0
  ) {
    throw new AppError(
      'INVALID_FILE_TYPE',
      'Dimansyon imaj la pa valid.',
      400
    );
  }

  if (
    metadata.width > MAX_IMAGE_DIMENSION ||
    metadata.height > MAX_IMAGE_DIMENSION
  ) {
    throw new AppError(
      'IMAGE_DIMENSIONS_TOO_LARGE',
      `Dimansyon imaj la depase limit maksimòm ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} piksèl.`,
      400
    );
  }
}

/**
 * Valida magic bytes + dimensões + reprocessa obrigatoriamente via sharp
 * removendo 100% de EXIF/GPS/IPTC e gerando 3 variantes WebP otimizadas para 3G.
 */
export async function processPublicImageUpload(
  buffer: Buffer
): Promise<ProcessedImageBundle> {
  await validateImageBufferStrict(buffer, MAX_PUBLIC_IMAGE_BYTES);

  try {
    const [detail, list, thumb] = await Promise.all([
      encodeWebpWithinBudget(buffer, DETAIL_MAX_PX, DETAIL_TARGET_BYTES, 82),
      encodeWebpWithinBudget(buffer, LIST_MAX_PX, LIST_TARGET_BYTES, 78),
      encodeWebpWithinBudget(buffer, THUMB_MAX_PX, THUMB_TARGET_BYTES, 74),
    ]);

    return { detail, list, thumb };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      'INVALID_FILE_TYPE',
      'Nou pa t ka trete imaj la. Eseye yon lòt fichye JPG, PNG oswa WEBP.',
      400
    );
  }
}

/**
 * Valida e reprocessa uma imagem de documento privado (KYC/comprovante),
 * removendo EXIF/GPS e convertendo para WebP nítido.
 */
export async function processPrivateDocumentImage(
  buffer: Buffer
): Promise<ProcessedImageVariant> {
  await validateImageBufferStrict(buffer, MAX_PRIVATE_DOC_BYTES);

  try {
    return await encodeWebpWithinBudget(
      buffer,
      PRIVATE_DOC_MAX_PX,
      500 * 1024,
      84
    );
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      'INVALID_FILE_TYPE',
      'Nou pa t ka trete imaj dokiman an. Eseye yon lòt fichye.',
      400
    );
  }
}
