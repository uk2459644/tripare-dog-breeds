import { onlineManager } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { config } from '../config/env';
import { useServices } from '../services/services';
import { useSyncStore } from '../state/syncStore';
import type { SyncReason } from '../sync/syncEngine';

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    cb => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
  );
}

/**
 * Triggers: first launch (no data / stale), network returning, app foregrounded.
 * Each is a no-op when the data is fresh and the last run succeeded.
 */
export function useSyncLifecycle(): { refresh: () => Promise<void> } {
  const { syncEngine, repo } = useServices();
  const wasOnline = useRef(onlineManager.isOnline());

  const needsSync = useCallback(async (): Promise<boolean> => {
    const { meta } = useSyncStore.getState();
    if ((await repo.breedCount()) === 0) return true;
    if (meta.status !== 'success') return true; // partial/error last time -> try again
    return !meta.lastSyncedAt || Date.now() - meta.lastSyncedAt > config.syncStaleAfterMs;
  }, [repo]);

  useEffect(() => {
    const syncIfNeeded = async (reason: SyncReason): Promise<void> => {
      if (await needsSync()) await syncEngine.sync(reason);
    };
    void syncIfNeeded('initial');

    const unsubNet = onlineManager.subscribe(online => {
      if (online && !wasOnline.current) {
        void syncIfNeeded('reconnect');
      }
      wasOnline.current = online;
    });
    const unsubApp = AppState.addEventListener('change', s => {
      if (s === 'active') void syncIfNeeded('foreground');
    });
    return () => {
      unsubNet();
      unsubApp.remove();
    };
  }, [needsSync, syncEngine]);

  const refresh = useCallback(async () => {
    await syncEngine.sync('refresh');
  }, [syncEngine]);
  return { refresh };
}
