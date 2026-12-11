# Architecture

## Layers

```
 UI (screens/components)        reads only: hooks + Zustand selectors
 ───────────────────────────────────────────────────────────────────
 hooks                          useCatalog, useBreedDetail, useSyncLifecycle
 TanStack Query cache           ['catalog'], ['breed', id]  (reads SQLite)
 ───────────────────────────────────────────────────────────────────
 Repository (SQL)               loadCatalog, getBreed, upsertBreeds, prune, sync meta, image index
 SqlDriver interface            op-sqlite in the app, sql.js in tests
 ───────────────────────────────────────────────────────────────────
 SyncEngine                     the ONLY code that calls the network for list data
 DogApi + HttpClient            fetch + timeout + typed errors + parsers
```

`createServices()` (src/services/services.tsx) is the composition root. Every dependency (SQL driver, filesystem, API, connectivity probe) is injectable, which is how the same code runs on a phone and in Jest.

## Data flow: API → cache → UI

1. `SyncEngine.sync(reason)` (single-flight). Reasons: `initial`, `refresh` (pull-to-refresh), `foreground`, `reconnect`, `retry`.
2. `GET /groups` through `queryClient.fetchQuery` (retry + backoff). Failure is non-fatal.
3. `GET /breeds?page[number]=1&page[size]=48`. This tells us `meta.pagination.last` (we never hard-code 6 or 283). Page 1 is committed immediately.
4. Pages 2..last run through a small worker pool (`PAGE_CONCURRENCY`, default 3). Each page: `fetchQuery(['api','breeds-page',n])` with `retry` (only 5xx/408/429/network errors) and `retryDelay` = exponential backoff with jitter (500 ms → 8 s cap).
5. Each page is parsed (`unknown` → typed, unusable records skipped and counted) and upserted in one transaction. Records are de-duplicated by id across pages.
6. The catalog query is invalidated with a 400 ms trailing throttle, so the list fills in progressively without one re-render per page.
7. Success: prune breeds that the server no longer lists, stamp `lastSyncedAt`. Partial: keep everything, record `failedPages`, do **not** advance `lastSyncedAt`. Error (page 1 failed): keep everything, show banner.
8. Thumbnails of newly committed breeds are prefetched in batches of 12.

Reads: `useCatalog()` → `repo.loadCatalog()` returns `{ breedsById, breedIds, groupsById, groupIds }`, built from slim `list_json` rows only. `useBreedDetail(id)` returns the stored full record immediately; if online and older than 30 min it also calls `GET /breeds/:id` and writes the result back. A failed refresh never hides cached data.

## Triggers

| Trigger | Condition |
|---|---|
| Launch | DB empty, last run not `success`, or older than `SYNC_STALE_AFTER_MINUTES` (6 h) |
| Network returns (offline → online) | same condition |
| App foregrounded | same condition |
| Pull-to-refresh / banner "Retry" | always |

True OS-level background fetch (app closed) is intentionally out of scope: it needs platform-specific scheduling and its reliability is OS-controlled. "Background sync when network returns" is implemented for the running/suspended app via NetInfo + AppState.

## SQLite schema

```
breeds(id PK, name, group_id, list_json, detail_json, synced_at, detail_synced_at)
   idx_breeds_group(group_id)   idx_breeds_name(name COLLATE NOCASE)
groups(id PK, name)
meta(key PK, value)             -- 'sync_state' JSON: lastSyncedAt, lastAttemptAt, status, error, failedPages
image_cache(url PK, variant, path, bytes, last_accessed_at)
   idx_image_cache_lru(variant, last_accessed_at)
```

Migrations are an append-only array applied under `PRAGMA user_version`.

`list_json` ≈ 0.5 KB per breed (id, name, group, thumb URL, size band, coat, pre-formatted labels, 6 scores, search haystack). `detail_json` ≈ 10 KB (everything, incl. up to 9 images × 4 URLs × attribution). Filtering and search run in memory over `list_json` rows (283 items; a loop over them is microseconds), so there are no per-filter SQL queries and no extra indexes beyond group/name.

## Image cache

`ImageCache` (src/imageCache) maintains an in-memory `Map<url, entry>` mirrored in `image_cache`:

* `peek(url)` is synchronous, so cached images render on the first frame (no flicker when FlashList recycles rows).
* Downloads run through a concurrency-4 **LIFO** queue: the row you just scrolled to beats rows you scrolled past; a request is dropped if its waiter unmounts before it starts.
* After each write, if total bytes exceed `IMAGE_CACHE_MAX_MB`, entries are evicted **large → medium → thumb**, least-recently-used first within a variant; the file just written is protected.
* Failed URLs cool down for 30 s; partial files are deleted.
* Files live in the OS caches directory, which the OS may purge: that is the correct semantics for a cache, and the index tolerates it (a missing file simply re-downloads).

## Error handling

`ErrorBoundary` wraps the app root, the list feature and each detail screen (keyed by breed id). Network, parse and DB failures are values (typed errors, `Result`-like outcomes from the sync engine), not render-time throws, so boundaries are a last line of defence, not the main mechanism.
