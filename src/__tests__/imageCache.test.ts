import { ImageCache, type FsAdapter, type ImageIndexStore } from '../imageCache/imageCache';
import type { ImageIndexEntry } from '../db/repository';

function setup(maxBytes: number, sizes: Record<string, number> = {}) {
  const files = new Map<string, number>();
  const downloads: string[] = [];
  let clock = 0;
  const gate: { fail: Set<string>; hold: Array<() => void> } = { fail: new Set(), hold: [] };
  const fs: FsAdapter = {
    dir: '/c',
    ensureDir: async () => undefined,
    download: async (url, path) => {
      downloads.push(url);
      if (gate.fail.has(url)) throw new Error('500');
      const bytes = sizes[url] ?? 100;
      files.set(path, bytes);
      return bytes;
    },
    remove: async path => void files.delete(path),
  };
  const rows = new Map<string, ImageIndexEntry>();
  const store: ImageIndexStore = {
    loadImageIndex: async () => [...rows.values()],
    putImageEntry: async e => void rows.set(e.url, e),
    touchImageEntries: async () => undefined,
    deleteImageEntries: async urls => urls.forEach(u => rows.delete(u)),
  };
  const cache = new ImageCache(fs, store, { maxBytes, concurrency: 1, now: () => ++clock, failureCooldownMs: 1000 });
  live.push(cache);
  return { cache, files, downloads, rows, gate };
}

const live: ImageCache[] = [];
afterEach(() => live.splice(0).forEach(c => c.dispose()));

describe('ImageCache', () => {
  it('downloads once, then serves from disk (sync peek)', async () => {
    const { cache, downloads } = setup(1000);
    expect(cache.peek('a.webp')).toBeNull();
    const uri = await cache.ensure('a.webp', 'thumb');
    expect(uri).toMatch(/^file:\/\/\/c\/.+\.webp$/);
    expect(cache.peek('a.webp')).toBe(uri);
    await cache.ensure('a.webp', 'thumb');
    expect(downloads).toEqual(['a.webp']);
  });

  it('de-duplicates concurrent requests for the same URL', async () => {
    const { cache, downloads } = setup(1000);
    const [x, y] = await Promise.all([cache.ensure('a.webp', 'thumb'), cache.ensure('a.webp', 'thumb')]);
    expect(x).toBe(y);
    expect(downloads).toHaveLength(1);
  });

  it('enforces the byte budget, evicting large before medium before thumb, then LRU', async () => {
    const { cache, files } = setup(250);
    await cache.ensure('t1.webp', 'thumb');
    await cache.ensure('m1.webp', 'medium');
    await cache.ensure('l1.webp', 'large'); // 300 > 250 -> evict until <= 250
    expect(cache.sizeBytes).toBeLessThanOrEqual(250);
    expect(cache.peek('l1.webp')).not.toBeNull(); // the just-written entry is protected
    expect(cache.peek('m1.webp')).toBeNull(); // medium evicted before thumb
    expect(cache.peek('t1.webp')).not.toBeNull();
    expect(files.size).toBe(cache.count);
  });

  it('evicts least-recently-used within the same variant', async () => {
    const { cache } = setup(250);
    await cache.ensure('a.webp', 'thumb');
    await cache.ensure('b.webp', 'thumb');
    cache.touch('a.webp'); // a is now newer than b
    await cache.ensure('c.webp', 'thumb');
    expect(cache.peek('b.webp')).toBeNull();
    expect(cache.peek('a.webp')).not.toBeNull();
  });

  it('cleans up and cools down after a failed download', async () => {
    const { cache, gate, downloads } = setup(1000);
    gate.fail.add('bad.webp');
    await expect(cache.ensure('bad.webp', 'thumb')).rejects.toThrow();
    await expect(cache.ensure('bad.webp', 'thumb')).rejects.toThrow('Recently failed');
    expect(downloads).toEqual(['bad.webp']);
    expect(cache.count).toBe(0);
  });

  it('drops queued requests whose waiter aborted before they started', async () => {
    const { cache, downloads } = setup(1000);
    const first = cache.ensure('1.webp', 'thumb'); // occupies the single lane
    const ctrl = new AbortController();
    const second = cache.ensure('2.webp', 'thumb', ctrl.signal);
    ctrl.abort();
    await expect(second).rejects.toThrow('Aborted');
    await first;
    expect(downloads).toEqual(['1.webp']);
  });

  it('restores the index on init', async () => {
    const a = setup(1000);
    await a.cache.ensure('a.webp', 'thumb');
    const b = new ImageCache(
      { dir: '/c', ensureDir: async () => undefined, download: async () => 0, remove: async () => undefined },
      { loadImageIndex: async () => [...a.rows.values()], putImageEntry: async () => undefined, touchImageEntries: async () => undefined, deleteImageEntries: async () => undefined },
      { maxBytes: 1000 },
    );
    await b.init();
    expect(b.peek('a.webp')).not.toBeNull();
    expect(b.sizeBytes).toBe(100);
  });

  it('prefetch warms URLs and ignores failures', async () => {
    const { cache, gate } = setup(10_000);
    gate.fail.add('x.webp');
    await cache.prefetch(['a.webp', 'x.webp', 'b.webp'], 'thumb', 2);
    expect(cache.peek('a.webp')).not.toBeNull();
    expect(cache.peek('b.webp')).not.toBeNull();
    expect(cache.peek('x.webp')).toBeNull();
  });
});
