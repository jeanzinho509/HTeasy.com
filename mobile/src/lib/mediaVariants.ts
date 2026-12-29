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
