import { toListItem } from '../domain/derive';
import {
  type Breed,
  type BreedListItem,
  type Catalog,
  EMPTY_CATALOG,
  type Group,
  type ImageVariant,
} from '../types/domain';
import type { SqlDriver } from './driver';

export interface SyncMeta {
  /** Last time *every* page was fetched successfully. Drives "Last synced ...". */
  lastSyncedAt: number | null;
  lastAttemptAt: number | null;
  status: 'success' | 'partial' | 'error' | null;
  error: string | null;
  failedPages: number[];
}

export const EMPTY_SYNC_META: SyncMeta = {
  lastSyncedAt: null,
  lastAttemptAt: null,
  status: null,
  error: null,
  failedPages: [],
};

export interface ImageIndexEntry {
  url: string;
  variant: ImageVariant;
  path: string;
  bytes: number;
  lastAccessedAt: number;
}

const SYNC_KEY = 'sync_state';
const DELETE_CHUNK = 100;

function parseJson<T>(text: unknown, guard: (v: unknown) => v is T): T | null {
  if (typeof text !== 'string') return null;
  try {
    const v: unknown = JSON.parse(text);
    return guard(v) ? v : null;
  } catch {
    return null;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

export class Repository {
  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = Date.now,
  ) {}

  // ----- catalog -------------------------------------------------------

  /** Fast start-up read: slim list rows only, never the heavy detail payload. */
  async loadCatalog(): Promise<Catalog> {
    const [breedRows, groupRows] = await Promise.all([
      this.db.execute(
        'SELECT list_json FROM breeds ORDER BY name COLLATE NOCASE',
      ),
      this.db.execute('SELECT id, name FROM groups ORDER BY name COLLATE NOCASE'),
    ]);
    if (breedRows.length === 0 && groupRows.length === 0) return EMPTY_CATALOG;

    const breedsById: Record<string, BreedListItem> = {};
    const breedIds: string[] = [];
    for (const row of breedRows) {
      const item = parseJson(row.list_json, (v): v is BreedListItem =>
        isObject(v) && typeof v.id === 'string',
      );
      if (item) {
        breedsById[item.id] = item;
        breedIds.push(item.id);
      }
    }
    const groupsById: Record<string, Group> = {};
    const groupIds: string[] = [];
    for (const row of groupRows) {
      if (typeof row.id === 'string' && typeof row.name === 'string') {
        groupsById[row.id] = { id: row.id, name: row.name };
        groupIds.push(row.id);
      }
    }
    return { breedsById, breedIds, groupsById, groupIds };
  }

  async getBreed(
    id: string,
  ): Promise<{ breed: Breed; detailSyncedAt: number } | null> {
    const rows = await this.db.execute(
      'SELECT detail_json, detail_synced_at FROM breeds WHERE id = ?',
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    const breed = parseJson(row.detail_json, (v): v is Breed =>
      isObject(v) && typeof v.id === 'string',
    );
    return breed
      ? { breed, detailSyncedAt: Number(row.detail_synced_at ?? 0) }
      : null;
  }

  /** Upsert in one transaction so a crash never leaves a half-written page. */
  async upsertBreeds(breeds: Breed[]): Promise<void> {
    if (breeds.length === 0) return;
    const at = this.now();
    await this.db.transaction(async tx => {
      for (const b of breeds) {
        await tx.execute(
          `INSERT INTO breeds (id, name, group_id, list_json, detail_json, synced_at, detail_synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             group_id = excluded.group_id,
             list_json = excluded.list_json,
             detail_json = excluded.detail_json,
             synced_at = excluded.synced_at,
             detail_synced_at = excluded.detail_synced_at`,
          [
            b.id,
            b.name,
            b.groupId,
            JSON.stringify(toListItem(b)),
            JSON.stringify(b),
            at,
            at,
          ],
        );
      }
    });
  }

  async replaceGroups(groups: Group[]): Promise<void> {
    await this.db.transaction(async tx => {
      await tx.execute('DELETE FROM groups');
      for (const g of groups) {
        await tx.execute('INSERT INTO groups (id, name) VALUES (?, ?)', [g.id, g.name]);
      }
    });
  }

  /** Only called after a *complete* sync, so a partial failure never deletes data. */
  async pruneBreedsNotIn(keepIds: ReadonlySet<string>): Promise<number> {
    const rows = await this.db.execute('SELECT id FROM breeds');
    const stale = rows
      .map(r => r.id)
      .filter((id): id is string => typeof id === 'string' && !keepIds.has(id));
    for (let i = 0; i < stale.length; i += DELETE_CHUNK) {
      const chunk = stale.slice(i, i + DELETE_CHUNK);
      await this.db.execute(
        `DELETE FROM breeds WHERE id IN (${chunk.map(() => '?').join(',')})`,
        chunk,
      );
    }
    return stale.length;
  }

  async breedCount(): Promise<number> {
    const rows = await this.db.execute('SELECT COUNT(*) AS n FROM breeds');
    return Number(rows[0]?.n ?? 0);
  }

  // ----- sync bookkeeping -------------------------------------------------

  async getSyncMeta(): Promise<SyncMeta> {
    const rows = await this.db.execute('SELECT value FROM meta WHERE key = ?', [SYNC_KEY]);
    const parsed = parseJson(rows[0]?.value, isObject);
    if (!parsed) return EMPTY_SYNC_META;
    return {
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
      lastAttemptAt: typeof parsed.lastAttemptAt === 'number' ? parsed.lastAttemptAt : null,
      status:
        parsed.status === 'success' || parsed.status === 'partial' || parsed.status === 'error'
          ? parsed.status
          : null,
      error: typeof parsed.error === 'string' ? parsed.error : null,
      failedPages: Array.isArray(parsed.failedPages)
        ? parsed.failedPages.filter((p): p is number => typeof p === 'number')
        : [],
    };
  }

  async setSyncMeta(meta: SyncMeta): Promise<void> {
    await this.db.execute(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [SYNC_KEY, JSON.stringify(meta)],
    );
  }

  // ----- image cache index --------------------------------------------------

  async loadImageIndex(): Promise<ImageIndexEntry[]> {
    const rows = await this.db.execute(
      'SELECT url, variant, path, bytes, last_accessed_at FROM image_cache',
    );
    return rows.flatMap(r =>
      typeof r.url === 'string' &&
      typeof r.path === 'string' &&
      (r.variant === 'thumb' || r.variant === 'medium' || r.variant === 'large')
        ? [
            {
              url: r.url,
              variant: r.variant,
              path: r.path,
              bytes: Number(r.bytes ?? 0),
              lastAccessedAt: Number(r.last_accessed_at ?? 0),
            },
          ]
        : [],
    );
  }

  async putImageEntry(e: ImageIndexEntry): Promise<void> {
    await this.db.execute(
      `INSERT INTO image_cache (url, variant, path, bytes, last_accessed_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET variant = excluded.variant, path = excluded.path,
         bytes = excluded.bytes, last_accessed_at = excluded.last_accessed_at`,
      [e.url, e.variant, e.path, e.bytes, e.lastAccessedAt],
    );
  }

  async touchImageEntries(urls: string[], at: number): Promise<void> {
    if (urls.length === 0) return;
    await this.db.transaction(async tx => {
      for (const url of urls) {
        await tx.execute('UPDATE image_cache SET last_accessed_at = ? WHERE url = ?', [at, url]);
      }
    });
  }

  async deleteImageEntries(urls: string[]): Promise<void> {
    for (let i = 0; i < urls.length; i += DELETE_CHUNK) {
      const chunk = urls.slice(i, i + DELETE_CHUNK);
      await this.db.execute(
        `DELETE FROM image_cache WHERE url IN (${chunk.map(() => '?').join(',')})`,
        chunk,
      );
    }
  }
}
