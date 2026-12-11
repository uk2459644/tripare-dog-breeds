import { create } from 'zustand';
import { EMPTY_SYNC_META, type SyncMeta } from '../db/repository';

export type SyncPhase = 'idle' | 'syncing';

export interface SyncUiState {
  phase: SyncPhase;
  /** Pages committed so far / total pages (null until page 1 told us the total). */
  progress: { done: number; total: number } | null;
  meta: SyncMeta;
  hydrated: boolean;
  set: (patch: Partial<Omit<SyncUiState, 'set'>>) => void;
}

/** UI-facing sync status. The engine writes, the banner/list read. */
export const useSyncStore = create<SyncUiState>(set => ({
  phase: 'idle',
  progress: null,
  meta: EMPTY_SYNC_META,
  hydrated: false,
  set: patch => set(patch),
}));
