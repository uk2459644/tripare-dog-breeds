import type { SqlDriver } from './driver';

/**
 * Append-only list of migrations; `PRAGMA user_version` records how many ran.
 * Never edit a shipped migration, add a new one.
 */
export const MIGRATIONS: ReadonlyArray<readonly string[]> = [
  [
    // One row per breed. The two JSON columns are deliberate (see docs/DECISIONS.md):
    //   list_json   ~0.5 KB  slim projection, read for ALL breeds at start-up
    //   detail_json ~10 KB   full record, read for ONE breed when its screen opens
    `CREATE TABLE breeds (
       id               TEXT PRIMARY KEY NOT NULL,
       name             TEXT NOT NULL,
       group_id         TEXT,
       list_json        TEXT NOT NULL,
       detail_json      TEXT NOT NULL,
       synced_at        INTEGER NOT NULL,
       detail_synced_at INTEGER NOT NULL
     )`,
    `CREATE INDEX idx_breeds_group ON breeds (group_id)`,
    `CREATE INDEX idx_breeds_name ON breeds (name COLLATE NOCASE)`,
    `CREATE TABLE groups (
       id   TEXT PRIMARY KEY NOT NULL,
       name TEXT NOT NULL
     )`,
    // Small key/value table: sync bookkeeping ("sync_state" JSON).
    `CREATE TABLE meta (
       key   TEXT PRIMARY KEY NOT NULL,
       value TEXT NOT NULL
     )`,
    // Index of files in the on-disk image cache (bytes + recency drive LRU eviction).
    `CREATE TABLE image_cache (
       url              TEXT PRIMARY KEY NOT NULL,
       variant          TEXT NOT NULL,
       path             TEXT NOT NULL,
       bytes            INTEGER NOT NULL,
       last_accessed_at INTEGER NOT NULL
     )`,
    `CREATE INDEX idx_image_cache_lru ON image_cache (variant, last_accessed_at)`,
  ],
];

export async function migrate(db: SqlDriver): Promise<void> {
  const rows = await db.execute('PRAGMA user_version');
  const current = Number(rows[0]?.user_version ?? 0);
  for (let v = current; v < MIGRATIONS.length; v += 1) {
    const statements = MIGRATIONS[v] ?? [];
    await db.transaction(async tx => {
      for (const sql of statements) {
        await tx.execute(sql);
      }
      await tx.execute(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
