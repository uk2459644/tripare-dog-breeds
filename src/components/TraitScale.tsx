import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/theme';

interface ScaleProps {
  label: string;
  /** 1-5, null = unknown. */
  value: number | null;
  /** Words for the low/high ends, e.g. "Calm" / "Energetic". */
  low: string;
  high: string;
}

/** 5 segment scale: filled segments up to the score. Not a table. */
export function TraitScale({ label, value, low, high }: ScaleProps) {
  const t = useTheme();
  const a11y =
    value === null ? `${label}: unknown` : `${label}: ${value} out of 5, from ${low} to ${high}`;
  return (
    <View style={styles.block} accessible accessibilityLabel={a11y}>
      <View style={styles.head}>
        <Text style={[styles.label, { color: t.text }]}>{label}</Text>
        <Text style={[styles.value, { color: t.textMuted }]}>
          {value === null ? '—' : `${value}/5`}
        </Text>
      </View>
      <View style={styles.segments}>
        {[1, 2, 3, 4, 5].map(i => (
          <View
            key={i}
            style={[
              styles.seg,
              { backgroundColor: value !== null && i <= value ? t.primary : t.surfaceAlt },
            ]}
          />
        ))}
      </View>
      <View style={styles.head}>
        <Text style={[styles.end, { color: t.textMuted }]}>{low}</Text>
        <Text style={[styles.end, { color: t.textMuted }]}>{high}</Text>
      </View>
    </View>
  );
}

/** Daily exercise as a bar on a 0-120 min scale. */
export function ExerciseBar({ minutes }: { minutes: number | null }) {
  const t = useTheme();
  const pct = minutes === null ? 0 : Math.min(100, (minutes / 120) * 100);
  return (
    <View
      style={styles.block}
      accessible
      accessibilityLabel={
        minutes === null ? 'Exercise: unknown' : `Exercise: ${minutes} minutes per day`
      }>
      <View style={styles.head}>
        <Text style={[styles.label, { color: t.text }]}>Daily exercise</Text>
        <Text style={[styles.value, { color: t.textMuted }]}>
          {minutes === null ? '—' : `${minutes} min`}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: t.surfaceAlt }]}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: t.primary }]} />
      </View>
      <View style={styles.head}>
        <Text style={[styles.end, { color: t.textMuted }]}>0</Text>
        <Text style={[styles.end, { color: t.textMuted }]}>120+ min</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 14, fontWeight: '600' },
  value: { fontSize: 13, fontVariant: ['tabular-nums'] },
  end: { fontSize: 11 },
  segments: { flexDirection: 'row', gap: 4, marginVertical: 5 },
  seg: { flex: 1, height: 10, borderRadius: 5 },
  track: { height: 10, borderRadius: 5, marginVertical: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
});
