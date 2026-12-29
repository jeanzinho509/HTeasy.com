import { useEffect, useState } from 'react';
import { Image, type ImageProps } from 'react-native';
import { getMediaVariantUrl, type MediaVariant } from '../lib/mediaVariants';

interface VariantImageProps extends Omit<ImageProps, 'source'> {
  url: string;
  variant: MediaVariant;
}

/**
 * Renderiza a variante WebP leve (thumb/list/detail) no React Native com
 * fallback automatico para a URL original caso uma foto antiga nao tenha variante.
 */
export function VariantImage({
  url,
  variant,
  onError,
  ...rest
}: VariantImageProps) {
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    setFallback(false);
  }, [url, variant]);

  const resolvedUri = fallback ? url : getMediaVariantUrl(url, variant);

  return (
    <Image
      {...rest}
      source={{ uri: resolvedUri }}
      onError={(e) => {
        if (!fallback && resolvedUri !== url) {
          setFallback(true);
        }
        onError?.(e);
      }}
    />
  );
}
