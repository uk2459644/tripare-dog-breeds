import type { QueryClient } from '@tanstack/react-query';
import { backoffDelay, makeRetry } from '../api/retry';
import type { BreedsPage } from '../api/parse';
import type { DogApi } from '../api/dogApi';
import type { Repository, SyncMeta } from '../db/repository';
import { useSyncStore } from '../state/syncStore';
import type { Breed } from '../types/domain';

export type SyncReason = 'initial' | 'refresh' | 'foreground' | 'reconnect' | 'retry';
export type SyncOutcome = 'success' | 'partial' | 'error' | 'offline';

export interface SyncEngineOptions {
  maxRetries: number;
  pageConcurrency: number;
  now?: () => number;
  isOnline: () => boolean;
  /** Called with every committed batch so thumbnails can be warmed in the background. */
  onBreedsCommitted?: (breeds: Breed[]) => void;
}

export const catalogKey = ['catalog'] as const;

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      if (item !== undefined) await worker(item);
    }
  });
  await Promise.all(lanes);
}

const messageOf = (e: unknown): string =>
  e instanceof Error ? e.message : 'Unknown error';

/**
 * Network -> SQLite -> query cache.
 *
 *  1. groups                (non-fatal if it fails: cached groups remain)
 *  2. page 1                (tells us `last`; committed immediately so the UI fills in progressively)
 *  3. pages 2..last         (bounded parallelism; each page = its own query with its own retry/backoff)
 *  4. prune + stamp         (ONLY when every page succeeded; partial failures never delete data)
 *
 * Each page goes through `queryClient.fetchQuery`, so TanStack Query provides retry,
 * exponential backoff, in-flight de-duplication and a short-lived page cache for free.
 */
export class SyncEngine {
  private inflight: Promise<SyncOutcome> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly now: () => number;

  constructor(
    private readonly api: DogApi,
    private readonly repo: Repository,
    private readonly queryClient: QueryClient,
    private readonly options: SyncEngineOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  async hydrate(): Promise<SyncMeta> {
    const meta = await this.repo.getSyncMeta();
    useSyncStore.getState().set({ meta, hydrated: true });
    return meta;
  }

  /** Single-flight: concurrent triggers (pull-to-refresh + reconnect) share one run. */
  sync(reason: SyncReason): Promise<SyncOutcome> {
    if (this.inflight) return this.inflight;
    this.inflight = this.run(reason).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private fetchOptions(reason: SyncReason) {
    return {
      retry: makeRetry(this.options.maxRetries),
      retryDelay: (attempt: number) => backoffDelay(attempt),
      networkMode: 'always' as const,
      // "Retry" after a partial failure may reuse pages that just succeeded; real refreshes may not.
      staleTime: reason === 'retry' ? 60_000 : 0,
      gcTime: 5 * 60_000,
    };
  }

  private async run(reason: SyncReason): Promise<SyncOutcome> {
    const ui = useSyncStore.getState();
    const previous = await this.repo.getSyncMeta();

    if (!this.options.isOnline()) {
      ui.set({ meta: previous });
      return 'offline';
    }

    ui.set({ phase: 'syncing', progress: null });
    const attemptAt = this.now();
    const opts = this.fetchOptions(reason);
    const failedPages: number[] = [];
    let firstError: unknown = null;
    const seen = new Set<string>();

    const finish = async (status: SyncMeta['status'], error: unknown): Promise<SyncOutcome> => {
      const complete = status === 'success';
      const meta: SyncMeta = {
        lastSyncedAt: complete ? this.now() : previous.lastSyncedAt,
        lastAttemptAt: attemptAt,
        status,
        error: error ? messageOf(error) : null,
        failedPages,
      };
      await this.repo.setSyncMeta(meta);
      this.flushCatalogRefresh();
      void this.queryClient.invalidateQueries({ queryKey: ['breed'] });
      useSyncStore.getState().set({ phase: 'idle', progress: null, meta });
      return status ?? 'error';
    };

    // 1. groups
    try {
      const groups = await this.queryClient.fetchQuery({
        queryKey: ['api', 'groups'],
        queryFn: ({ signal }) => this.api.fetchGroups(signal),
        ...opts,
      });
      await this.repo.replaceGroups(groups);
    } catch (e) {
      firstError = e;
      failedPages.push(0); // 0 = groups
    }

    // 2. page 1
    let first: BreedsPage;
    try {
      first = await this.fetchPage(1, opts);
    } catch (e) {
      return finish('error', firstError ?? e);
    }
    await this.commit(first, seen);
    const total = Math.max(1, first.pagination.last);
    useSyncStore.getState().set({ progress: { done: 1, total } });
    this.scheduleCatalogRefresh();

    // 3. remaining pages
    const rest = Array.from({ length: total - 1 }, (_, i) => i + 2);
    let done = 1;
    await runPool(rest, this.options.pageConcurrency, async page => {
      try {
        await this.commit(await this.fetchPage(page, opts), seen);
        this.scheduleCatalogRefresh();
      } catch (e) {
        firstError ??= e;
        failedPages.push(page);
      } finally {
        done += 1;
        useSyncStore.getState().set({ progress: { done, total } });
      }
    });

    // 4. prune + stamp only on a fully successful run
    if (failedPages.length === 0) {
      await this.repo.pruneBreedsNotIn(seen);
      return finish('success', null);
    }
    failedPages.sort((a, b) => a - b);
    return finish('partial', firstError);
  }

  private fetchPage(page: number, opts: ReturnType<SyncEngine['fetchOptions']>): Promise<BreedsPage> {
    return this.queryClient.fetchQuery({
      queryKey: ['api', 'breeds-page', page],
      queryFn: ({ signal }) => this.api.fetchBreedsPage(page, signal),
      ...opts,
    });
  }

  private async commit(page: BreedsPage, seen: Set<string>): Promise<void> {
    // Merge/dedupe by id: a record may move across pages if the data changes mid-sync.
    const fresh = page.breeds.filter(b => !seen.has(b.id));
    for (const b of fresh) seen.add(b.id);
    await this.repo.upsertBreeds(fresh);
    this.options.onBreedsCommitted?.(fresh);
  }

  /** Trailing throttle (400 ms): progressive hydration without a re-render per page. */
  private scheduleCatalogRefresh(): void {
    if (this.refreshTimer) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      void this.queryClient.invalidateQueries({ queryKey: catalogKey });
    }, 400);
  }

  private flushCatalogRefresh(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    void this.queryClient.invalidateQueries({ queryKey: catalogKey });
  }
}
