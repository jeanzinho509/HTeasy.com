import type { SyntheticEvent } from 'react';

export type MediaVariant = 'thumb' | 'list' | 'detail';

const BLOCK5_VARIANT_PATTERN = /-(?:detail|list|thumb)\.webp(?=($|[?#]))/i;
const VIDEO_URL_PATTERN = /(\/video\/upload\/|\.(?:mp4|mov|webm)(?:$|[?#]))/i;

/**
 * Deriva automaticamente a variante leve WebP (-list.webp ou -thumb.webp)
 * para URLs geradas no padrão do Bloco 5 (-detail.webp).
 * Para URLs antigas (pré-Bloco 5) ou vídeos, preserva a URL original.
 */
export function getMediaVariantUrl(
  url: string | null | undefined,
  variant: MediaVariant
): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (VIDEO_URL_PATTERN.test(trimmed)) {
    return trimmed;
  }
  if (!BLOCK5_VARIANT_PATTERN.test(trimmed)) {
    return trimmed;
  }
  return trimmed.replace(BLOCK5_VARIANT_PATTERN, `-${variant}.webp`);
}

/**
 * Fallback seguro para onError em <img>: caso a variante leve não exista para uma foto antiga,
 * volta automaticamente para a URL original uma única vez (evita loop infinito).
 */
export function applyMediaVariantFallback(
  event: SyntheticEvent<HTMLImageElement>,
  originalUrl: string | null | undefined
): void {
  const img = event.currentTarget;
  if (!originalUrl || img.dataset.variantFallbackApplied === '1') {
    return;
  }
  if (img.src !== originalUrl) {
    img.dataset.variantFallbackApplied = '1';
    img.src = originalUrl;
  }
}
