import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRelativeTime } from '../domain/time';
import { useIsOnline } from '../hooks/useSyncLifecycle';
import { useSyncStore } from '../state/syncStore';
import { useTheme } from '../theme/theme';

function useTick(ms: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** One strip, four honest states: offline, syncing, partial/failed (with cached data), fresh. */
export function SyncBanner({ onRetry }: { onRetry: () => void }) {
  const t = useTheme();
  const online = useIsOnline();
  const phase = useSyncStore(s => s.phase);
  const progress = useSyncStore(s => s.progress);
  const meta = useSyncStore(s => s.meta);
  const now = useTick(30_000);

  const synced = meta.lastSyncedAt
    ? `Last synced ${formatRelativeTime(meta.lastSyncedAt, now)}`
    : 'Not synced yet';

  let text = synced;
  let bg = t.surfaceAlt;
  let fg = t.textMuted;
  let action: string | null = null;

  if (!online) {
    text = `Offline · ${meta.lastSyncedAt ? `showing data. ${synced}` : 'no saved data yet'}`;
    bg = t.infoBg;
    fg = t.info;
  } else if (phase === 'syncing') {
    text = progress ? `Syncing breeds… ${progress.done}/${progress.total}` : 'Syncing breeds…';
    bg = t.infoBg;
    fg = t.info;
  } else if (meta.status === 'partial' || meta.status === 'error') {
    const failed = meta.failedPages.filter(p => p > 0);
    text =
      `${meta.status === 'partial' && failed.length > 0 ? `${failed.length} page${failed.length > 1 ? 's' : ''} failed to load` : "Couldn't update"}. ` +
      `Showing cached data · ${synced}`;
    bg = t.warnBg;
    fg = t.warn;
    action = 'Retry';
  }

  return (
    <View
      style={[styles.bar, { backgroundColor: bg }]}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      testID="sync-banner">
      <Text style={[styles.text, { color: fg }]} numberOfLines={2}>
        {text}
      </Text>
      {action && (
        <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={8} testID="sync-retry">
          <Text style={[styles.action, { color: fg }]}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 7 },
  text: { flex: 1, fontSize: 12, fontWeight: '500' },
  action: { fontSize: 13, fontWeight: '700', marginLeft: 12, textDecorationLine: 'underline' },
});
