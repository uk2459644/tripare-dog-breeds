import type { ImageIndexEntry } from '../db/repository';
import type { ImageVariant } from '../types/domain';

export interface FsAdapter {
  readonly dir: string;
  ensureDir(): Promise<void>;
  /** Downloads to `path`; resolves with the number of bytes written. Rejects on non-2xx. */
  download(url: string, path: string): Promise<number>;
  remove(path: string): Promise<void>;
}

export interface ImageIndexStore {
  loadImageIndex(): Promise<ImageIndexEntry[]>;
  putImageEntry(e: ImageIndexEntry): Promise<void>;
  touchImageEntries(urls: string[], at: number): Promise<void>;
  deleteImageEntries(urls: string[]): Promise<void>;
}

export interface ImageCacheOptions {
  maxBytes: number;
  concurrency?: number;
  now?: () => number;
  /** Failed URLs are not retried for this long (avoids hammering while offline). */
  failureCooldownMs?: number;
}

/**
 * Eviction order when over budget: the cheapest-to-refetch / least-reused variant goes
 * first. `large` (1200px, ~100-300 KB, viewed rarely) < `medium` < `thumb` (200px, ~5-10 KB,
 * reused on every list render). Inside a variant: least recently used first.
 */
const EVICTION_RANK: Record<ImageVariant, number> = { large: 0, medium: 1, thumb: 2 };

interface Task {
  url: string;
  variant: ImageVariant;
  waiters: number;
  started: boolean;
  promise: Promise<string>;
  run: () => void;
}

export class ImageCacheError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageCacheError';
  }
}

/** Fast non-cryptographic 53-bit string hash (cyrb53): stable file names, no collisions in practice. */
export function hashUrl(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

function extensionOf(url: string): string {
  const m = /\.([a-z0-9]{3,4})(?:[?#]|$)/i.exec(url);
  return m?.[1]?.toLowerCase() ?? 'img';
}

export class ImageCache {
  private entries = new Map<string, ImageIndexEntry>();
  private totalBytes = 0;
  private queue: Task[] = [];
  private tasks = new Map<string, Task>();
  private active = 0;
  private failures = new Map<string, number>();
  private touched = new Set<string>();
  private touchTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly concurrency: number;
  private readonly now: () => number;
  private readonly cooldown: number;

  constructor(
    private readonly fs: FsAdapter,
    private readonly store: ImageIndexStore,
    private readonly options: ImageCacheOptions,
  ) {
    this.concurrency = options.concurrency ?? 4;
    this.now = options.now ?? Date.now;
    this.cooldown = options.failureCooldownMs ?? 30_000;
  }

  async init(): Promise<void> {
    await this.fs.ensureDir();
    for (const e of await this.store.loadImageIndex()) {
      this.entries.set(e.url, e);
      this.totalBytes += e.bytes;
    }
    await this.evictIfNeeded();
  }

  /** Flush pending LRU touches and stop timers (app teardown / tests). */
  dispose(): void {
    if (this.touchTimer) {
      clearTimeout(this.touchTimer);
      this.touchTimer = null;
    }
    const urls = [...this.touched];
    this.touched.clear();
    if (urls.length > 0) {
      this.store.touchImageEntries(urls, this.now()).catch(() => undefined);
    }
  }

  get sizeBytes(): number {
    return this.totalBytes;
  }

  get count(): number {
    return this.entries.size;
  }

  /** Synchronous, side-effect free: safe to call during render. */
  peek(url: string): string | null {
    const e = this.entries.get(url);
    return e ? `file://${e.path}` : null;
  }

  /** Record a use for LRU (batched write, never blocks scrolling). */
  touch(url: string): void {
    const e = this.entries.get(url);
    if (!e) return;
    e.lastAccessedAt = this.now();
    this.touched.add(url);
    if (!this.touchTimer) {
      this.touchTimer = setTimeout(() => {
        this.touchTimer = null;
        const urls = [...this.touched];
        this.touched.clear();
        this.store.touchImageEntries(urls, this.now()).catch(() => undefined);
      }, 3000);
    }
  }

  /**
   * Resolve a local file URI for `url`, downloading if needed.
   * Newest request wins (LIFO) so rows scrolled into view beat rows scrolled past.
   * Aborting before the download starts removes the request from the queue.
   */
  ensure(url: string, variant: ImageVariant, signal?: AbortSignal): Promise<string> {
    const cached = this.peek(url);
    if (cached) {
      this.touch(url);
      return Promise.resolve(cached);
    }
    const failedAt = this.failures.get(url);
    if (failedAt !== undefined && this.now() - failedAt < this.cooldown) {
      return Promise.reject(new ImageCacheError('Recently failed'));
    }

    let task = this.tasks.get(url);
    if (!task) {
      task = this.createTask(url, variant);
      this.tasks.set(url, task);
      this.queue.push(task);
      this.pump();
    } else if (!task.started) {
      // Bump to the top of the LIFO stack.
      this.queue = this.queue.filter(t => t !== task);
      this.queue.push(task);
    }
    const shared = task;
    shared.waiters += 1;

    return new Promise<string>((resolve, reject) => {
      const onAbort = () => {
        shared.waiters -= 1;
        if (shared.waiters <= 0 && !shared.started) {
          this.queue = this.queue.filter(t => t !== shared);
          this.tasks.delete(url);
        }
        reject(new ImageCacheError('Aborted'));
      };
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });
      shared.promise.then(
        v => {
          signal?.removeEventListener('abort', onAbort);
          resolve(v);
        },
        e => {
          signal?.removeEventListener('abort', onAbort);
          reject(e);
        },
      );
    });
  }

  /** Warm the cache in small batches so visible rows are never starved. */
  async prefetch(urls: string[], variant: ImageVariant, batchSize = 12): Promise<void> {
    const todo = urls.filter(u => !this.entries.has(u));
    for (let i = 0; i < todo.length; i += batchSize) {
      await Promise.allSettled(
        todo.slice(i, i + batchSize).map(u => this.ensure(u, variant)),
      );
    }
  }

  async clear(): Promise<void> {
    const all = [...this.entries.values()];
    this.entries.clear();
    this.totalBytes = 0;
    await Promise.allSettled(all.map(e => this.fs.remove(e.path)));
    await this.store.deleteImageEntries(all.map(e => e.url));
  }

  private createTask(url: string, variant: ImageVariant): Task {
    let resolve!: (v: string) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<string>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    // A task nobody awaits any more must not raise an unhandled rejection.
    promise.catch(() => undefined);
    const task: Task = {
      url,
      variant,
      waiters: 0,
      started: false,
      promise,
      run: () => {
        task.started = true;
        this.download(url, variant).then(resolve, reject).finally(() => {
          this.tasks.delete(url);
          this.active -= 1;
          this.pump();
        });
      },
    };
    return task;
  }

  private pump(): void {
    while (this.active < this.concurrency) {
      const next = this.queue.pop();
      if (!next) return;
      this.active += 1;
      next.run();
    }
  }

  private async download(url: string, variant: ImageVariant): Promise<string> {
    const path = `${this.fs.dir}/${hashUrl(url)}.${extensionOf(url)}`;
    try {
      const bytes = await this.fs.download(url, path);
      const entry: ImageIndexEntry = {
        url,
        variant,
        path,
        bytes,
        lastAccessedAt: this.now(),
      };
      const previous = this.entries.get(url);
      if (previous) this.totalBytes -= previous.bytes;
      this.entries.set(url, entry);
      this.totalBytes += bytes;
      this.failures.delete(url);
      await this.store.putImageEntry(entry);
      await this.evictIfNeeded(url);
      return this.entries.has(url) ? `file://${path}` : Promise.reject(new ImageCacheError('Evicted'));
    } catch (e) {
      this.failures.set(url, this.now());
      await this.fs.remove(path).catch(() => undefined);
      throw e;
    }
  }

  /** Enforce the byte budget. `protect` = the entry that was just written. */
  async evictIfNeeded(protect?: string): Promise<void> {
    if (this.totalBytes <= this.options.maxBytes) return;
    const victims = [...this.entries.values()]
      .filter(e => e.url !== protect)
      .sort(
        (a, b) =>
          EVICTION_RANK[a.variant] - EVICTION_RANK[b.variant] ||
          a.lastAccessedAt - b.lastAccessedAt,
      );
    const removed: string[] = [];
    for (const v of victims) {
      if (this.totalBytes <= this.options.maxBytes) break;
      this.entries.delete(v.url);
      this.totalBytes -= v.bytes;
      removed.push(v.url);
      await this.fs.remove(v.path).catch(() => undefined);
    }
    if (removed.length > 0) await this.store.deleteImageEntries(removed);
  }
}
