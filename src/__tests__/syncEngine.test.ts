import { QueryClient } from '@tanstack/react-query';
import { parseBreed } from '../api/parse';
import type { DogApi } from '../api/dogApi';
import { HttpError } from '../api/retry';
import { Repository } from '../db/repository';
import { migrate } from '../db/schema';
import { useSyncStore } from '../state/syncStore';
import { SyncEngine } from '../sync/syncEngine';
import type { Breed } from '../types/domain';
import { breedResource } from './helpers/fixtures';
import { createSqlJsDriver } from './helpers/sqlJsDriver';

const mk = (n: number): Breed => parseBreed(breedResource(`b${n}`, `Breed ${String(n).padStart(3, '0')}`)) as Breed;
// 6 pages x 3 breeds
const pageOf = (p: number) => Array.from({ length: 3 }, (_, i) => mk((p - 1) * 3 + i + 1));

function fakeApi(failPages: Record<number, number> = {}, groupsFail = false) {
  const calls: Record<number, number> = {};
  const api: DogApi = {
    fetchGroups: async () => {
      if (groupsFail) throw new HttpError(500, 'groups down');
      return [{ id: 'g-herding', name: 'Herding' }];
    },
    fetchBreed: async id => mk(Number(id.slice(1))),
    fetchBreedsPage: async page => {
      calls[page] = (calls[page] ?? 0) + 1;
      if ((failPages[page] ?? 0) >= calls[page]) throw new HttpError(503, 'down');
      return { breeds: pageOf(page), pagination: { current: page, last: 6, records: 18 }, skipped: 0 };
    },
  };
  return { api, calls };
}

const clients: QueryClient[] = [];
afterEach(() => {
  // fetchQuery keeps gcTime timers (5 min) alive; clear them so Jest can exit.
  clients.splice(0).forEach(c => c.clear());
});

async function setup(api: DogApi, online = true) {
  const driver = await createSqlJsDriver();
  await migrate(driver);
  const repo = new Repository(driver);
  const queryClient = new QueryClient();
  clients.push(queryClient);
  const committed: number[] = [];
  const engine = new SyncEngine(api, repo, queryClient, {
    maxRetries: 0, // retries are exercised in the retry-policy tests; keep this suite instant
    pageConcurrency: 3,
    isOnline: () => online,
    onBreedsCommitted: b => committed.push(b.length),
  });
  return { engine, repo, queryClient, committed };
}

beforeEach(() => {
  useSyncStore.setState({ phase: 'idle', progress: null, hydrated: false });
});

describe('SyncEngine', () => {
  it('fetches page 1 first, merges all 6 pages into one dataset, and stamps success', async () => {
    const { api, calls } = fakeApi();
    const { engine, repo } = await setup(api);
    expect(await engine.sync('initial')).toBe('success');
    expect(Object.keys(calls)).toHaveLength(6);
    expect(await repo.breedCount()).toBe(18);
    const meta = await repo.getSyncMeta();
    expect(meta.status).toBe('success');
    expect(meta.lastSyncedAt).not.toBeNull();
    expect((await repo.loadCatalog()).groupIds).toEqual(['g-herding']);
    expect(useSyncStore.getState().phase).toBe('idle');
  });

  it('keeps cached data on a partial failure and records which page failed', async () => {
    const { api } = fakeApi({ 4: 99 });
    const { engine, repo } = await setup(api);
    expect(await engine.sync('initial')).toBe('partial');
    expect(await repo.breedCount()).toBe(15); // pages 1-3,5,6 landed
    const meta = await repo.getSyncMeta();
    expect(meta.status).toBe('partial');
    expect(meta.failedPages).toEqual([4]);
    expect(meta.lastSyncedAt).toBeNull(); // not "fresh": the banner must not claim a full sync
  });

  it('a partial failure never prunes previously cached breeds', async () => {
    const { api } = fakeApi();
    const { engine, repo } = await setup(api);
    await engine.sync('initial');
    const broken = fakeApi({ 2: 99 });
    const qc2 = new QueryClient();
    clients.push(qc2);
    const second = new SyncEngine(broken.api, repo, qc2, { maxRetries: 0, pageConcurrency: 3, isOnline: () => true });
    expect(await second.sync('refresh')).toBe('partial');
    expect(await repo.breedCount()).toBe(18);
    expect((await repo.getSyncMeta()).lastSyncedAt).not.toBeNull(); // old good stamp preserved
  });

  it('prunes breeds the server dropped after a complete sync', async () => {
    const { api } = fakeApi();
    const { engine, repo } = await setup(api);
    await repo.upsertBreeds([parseBreed(breedResource('gone', 'Removed Breed')) as Breed]);
    await engine.sync('initial');
    expect((await repo.loadCatalog()).breedIds).not.toContain('gone');
  });

  it('reports error (and leaves data alone) when page 1 fails', async () => {
    const { api } = fakeApi({ 1: 99 });
    const { engine, repo } = await setup(api);
    expect(await engine.sync('initial')).toBe('error');
    expect(await repo.breedCount()).toBe(0);
    expect((await repo.getSyncMeta()).status).toBe('error');
  });

  it('survives a groups failure but is not a complete sync', async () => {
    const { api } = fakeApi({}, true);
    const { engine, repo } = await setup(api);
    expect(await engine.sync('initial')).toBe('partial');
    expect(await repo.breedCount()).toBe(18);
  });

  it('does nothing while offline', async () => {
    const { api, calls } = fakeApi();
    const { engine } = await setup(api, false);
    expect(await engine.sync('reconnect')).toBe('offline');
    expect(Object.keys(calls)).toHaveLength(0);
  });

  it('is single-flight: concurrent triggers share one run', async () => {
    const { api, calls } = fakeApi();
    const { engine } = await setup(api);
    const [a, b] = await Promise.all([engine.sync('refresh'), engine.sync('reconnect')]);
    expect(a).toBe(b);
    expect(calls[1]).toBe(1);
  });

  it('de-duplicates a record that appears on two pages', async () => {
    const api: DogApi = {
      fetchGroups: async () => [],
      fetchBreed: async () => mk(1),
      fetchBreedsPage: async page => ({ breeds: [mk(1), mk(page + 10)], pagination: { current: page, last: 2, records: 3 }, skipped: 0 }),
    };
    const { engine, repo } = await setup(api);
    await engine.sync('initial');
    expect(await repo.breedCount()).toBe(3);
  });
});
