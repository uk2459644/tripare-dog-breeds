import { parseBreed } from '../api/parse';
import { Repository } from '../db/repository';
import { migrate } from '../db/schema';
import type { Breed } from '../types/domain';
import { breedResource } from './helpers/fixtures';
import { createSqlJsDriver } from './helpers/sqlJsDriver';

const breed = (id: string, name: string) => parseBreed(breedResource(id, name)) as Breed;

async function setup() {
  const driver = await createSqlJsDriver();
  await migrate(driver);
  let clock = 1000;
  return { driver, repo: new Repository(driver, () => clock), tick: (n: number) => (clock += n) };
}

describe('Repository (real SQLite via sql.js)', () => {
  it('migrations are idempotent', async () => {
    const { driver } = await setup();
    await migrate(driver);
    expect((await driver.execute('PRAGMA user_version'))[0]?.user_version).toBe(1);
  });

  it('upserts and loads a normalized, name-sorted catalog from slim rows', async () => {
    const { repo } = await setup();
    await repo.upsertBreeds([breed('2', 'Zulu'), breed('1', 'alpha')]);
    await repo.replaceGroups([{ id: 'g-herding', name: 'Herding' }]);
    const c = await repo.loadCatalog();
    expect(c.breedIds).toEqual(['1', '2']);
    expect(c.breedsById['1']?.name).toBe('alpha');
    expect(c.breedsById['1']).not.toHaveProperty('description'); // list rows stay slim
    expect(c.groupsById['g-herding']?.name).toBe('Herding');
  });

  it('round-trips the full record for the detail screen', async () => {
    const { repo } = await setup();
    await repo.upsertBreeds([breed('1', 'Boxer')]);
    const got = await repo.getBreed('1');
    expect(got?.breed.images[0]?.attribution.author).toBe('Jane');
    expect(await repo.getBreed('nope')).toBeNull();
  });

  it('upsert updates in place', async () => {
    const { repo } = await setup();
    await repo.upsertBreeds([breed('1', 'Old')]);
    await repo.upsertBreeds([breed('1', 'New')]);
    expect(await repo.breedCount()).toBe(1);
    expect((await repo.loadCatalog()).breedsById['1']?.name).toBe('New');
  });

  it('prunes breeds missing from a complete sync', async () => {
    const { repo } = await setup();
    await repo.upsertBreeds([breed('1', 'A'), breed('2', 'B'), breed('3', 'C')]);
    expect(await repo.pruneBreedsNotIn(new Set(['1', '3']))).toBe(1);
    expect((await repo.loadCatalog()).breedIds).toEqual(['1', '3']);
  });

  it('persists sync metadata', async () => {
    const { repo } = await setup();
    expect((await repo.getSyncMeta()).status).toBeNull();
    await repo.setSyncMeta({ lastSyncedAt: 5, lastAttemptAt: 6, status: 'partial', error: 'boom', failedPages: [3] });
    expect(await repo.getSyncMeta()).toEqual({ lastSyncedAt: 5, lastAttemptAt: 6, status: 'partial', error: 'boom', failedPages: [3] });
  });

  it('stores the image index', async () => {
    const { repo } = await setup();
    await repo.putImageEntry({ url: 'u', variant: 'thumb', path: '/p', bytes: 10, lastAccessedAt: 1 });
    await repo.touchImageEntries(['u'], 99);
    expect((await repo.loadImageIndex())[0]).toMatchObject({ url: 'u', lastAccessedAt: 99 });
    await repo.deleteImageEntries(['u']);
    expect(await repo.loadImageIndex()).toEqual([]);
  });
});
