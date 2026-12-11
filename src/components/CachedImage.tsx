import React, { memo, useEffect, useState } from 'react';
import { Image, type ImageStyle, StyleSheet, View, type StyleProp } from 'react-native';
import { useServices } from '../services/services';
import { useTheme } from '../theme/theme';
import type { ImageVariant } from '../types/domain';

interface Props {
  uri: string | null;
  variant: ImageVariant;
  style: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain';
  accessibilityLabel?: string;
}

/**
 * Cache-first image. Render path is synchronous (Map lookup) when cached, so recycled
 * list rows never flash. On a miss it queues a LIFO download that is cancelled if the
 * row scrolls away before it starts. Offline + uncached -> neutral placeholder.
 */
function CachedImageImpl({ uri, variant, style, resizeMode = 'cover', accessibilityLabel }: Props) {
  const { imageCache } = useServices();
  const theme = useTheme();
  const [done, setDone] = useState<{ uri: string; path: string } | null>(null);

  const cachedPath = uri ? imageCache.peek(uri) : null;
  // `done.uri === uri` guards against FlashList recycling showing the previous row's picture.
  const path = cachedPath ?? (done && done.uri === uri ? done.path : null);

  useEffect(() => {
    if (!uri) return;
    if (imageCache.peek(uri)) {
      imageCache.touch(uri);
      return;
    }
    const controller = new AbortController();
    imageCache
      .ensure(uri, variant, controller.signal)
      .then(p => setDone({ uri, path: p }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [uri, variant, imageCache]);

  if (!path) {
    return (
      <View
        style={[style as object, styles.placeholder, { backgroundColor: theme.surfaceAlt }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    );
  }
  return (
    <Image
      source={{ uri: path }}
      style={style}
      resizeMode={resizeMode}
      resizeMethod="resize"
      accessibilityLabel={accessibilityLabel}
      accessible={!!accessibilityLabel}
    />
  );
}

export const CachedImage = memo(CachedImageImpl);

const styles = StyleSheet.create({ placeholder: { overflow: 'hidden' } });
