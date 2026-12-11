import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BreedListItem } from '../types/domain';
import { useTheme } from '../theme/theme';
import { CachedImage } from './CachedImage';

export const ROW_HEIGHT = 92;

interface Props {
  item: BreedListItem;
  onPress: (id: string, name: string) => void;
}

/**
 * Memoized on `item` identity (TanStack Query's structural sharing keeps unchanged
 * rows referentially equal across syncs). Everything shown is pre-formatted in
 * `BreedListItem`, so render does no parsing or string building.
 */
function BreedRowImpl({ item, onPress }: Props) {
  const t = useTheme();
  const meta = [item.originLabel, item.lifeLabel].filter(Boolean).join('  ·  ');
  const a11y = `${item.name}. ${item.sizeBand ?? 'unknown'} size. ${meta}`;
  return (
    <Pressable
      onPress={() => onPress(item.id, item.name)}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityHint="Opens breed details"
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? t.surfaceAlt : t.surface, borderColor: t.border },
      ]}>
      <CachedImage uri={item.thumbUrl} variant="thumb" style={styles.thumb} />
      <View style={styles.body}>
        <Text numberOfLines={1} style={[styles.name, { color: t.text }]}>
          {item.name}
        </Text>
        {meta !== '' && (
          <Text numberOfLines={1} style={[styles.meta, { color: t.textMuted }]}>
            {meta}
          </Text>
        )}
        {item.temperamentPreview.length > 0 && (
          <Text numberOfLines={1} style={[styles.meta, { color: t.textMuted }]}>
            {item.temperamentPreview.join(', ')}
          </Text>
        )}
        <View style={styles.chips}>
          {item.sizeBand && <Chip label={item.sizeBand} bg={t.surfaceAlt} fg={t.text} />}
          {item.weightLabel && <Chip label={item.weightLabel} bg={t.surfaceAlt} fg={t.text} />}
          {item.hypoallergenic && <Chip label="hypoallergenic" bg={t.infoBg} fg={t.info} />}
        </View>
      </View>
    </Pressable>
  );
}

function Chip({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      <Text style={[styles.chipText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export const BreedRow = memo(BreedRowImpl);

const styles = StyleSheet.create({
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 68, height: 68, borderRadius: 10 },
  body: { flex: 1, marginLeft: 12 },
  name: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 1 },
  chips: { flexDirection: 'row', marginTop: 5, gap: 6 },
  chip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  chipText: { fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
});
