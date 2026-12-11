# Tripare Dog Breeds

Offline-first **Dog Breed Explorer**: React Native CLI (bare, no Expo) + TypeScript strict.
Browse every breed from the [Dog API v2](https://dogapi.dog/docs/api-v2), with or without a network.

| | |
|---|---|
| Server state / sync | TanStack Query v5 |
| Client (UI) state | Zustand |
| Persistence | SQLite (`@op-engineering/op-sqlite`) |
| List | `@shopify/flash-list` v2 (sticky group headers) |
| Navigation | React Navigation 7 native-stack, typed routes |
| Images | own disk cache with a byte budget (`@dr.pogodin/react-native-fs`) |

## Quick start

```bash
npm install
cp .env.example .env
npm run ios        # or: npm run android
```

Requirements: Node 20+, and the usual [React Native environment setup](https://reactnative.dev/docs/set-up-your-development-environment) (Xcode + CocoaPods for iOS, Android Studio + JDK 17 for Android).

> **iOS first run:** install the pods once: `cd ios && bundle install && bundle exec pod install && cd ..` (macOS only). `npm run ios` does not do this for you.
> `npm install` prints a harmless peer-dependency warning from `test-renderer`.

Other scripts: `npm test` · `npm run typecheck` · `npm run lint` · `npm run bundle:size` · `maestro test e2e/breed-explorer.yaml`.

## Architecture overview

The UI never talks to the network. A **sync engine** pulls the API into **SQLite**, and the UI reads **only from SQLite** (through TanStack Query, which gives it caching, structural sharing and invalidation). That single rule is what makes the app work fully offline: "offline" is not a special mode, it is the normal read path with the sync step skipped.

On launch the slim list projection of every breed is read from SQLite (tens of ms), so the list is interactive before any request is made. The sync engine then (if the data is stale, last sync was partial, or the DB is empty) fetches `/groups`, then page 1 of `/breeds` (48/page), which reveals the page count; the remaining pages are fetched with bounded parallelism. Each page is its own TanStack Query with its own retry and exponential backoff, committed to SQLite in a transaction as it lands, so the list fills progressively and one bad page cannot poison the rest. Only a fully successful run prunes deleted breeds and stamps "Last synced"; a partial run keeps all cached data and shows a banner with Retry.

Images are cached on disk by our own LRU cache with a hard byte budget (default 100 MB). Thumbnails (200 px) are prefetched for the whole list, medium (600 px) is cached when a detail screen or gallery shows it, and large (1200 px) is fetched only when a photo is opened full-screen.

```mermaid
flowchart LR
  API[(Dog API v2)] -- "pages 1..N, retry + backoff" --> SE[Sync engine<br/>TanStack fetchQuery]
  SE -- "transactional upsert" --> DB[(SQLite)]
  DB -- "list_json (slim)" --> RQ[TanStack Query<br/>catalog cache]
  DB -- "detail_json (full)" --> RQ2[TanStack Query<br/>breed/:id]
  RQ --> Z[Zustand filters] --> UI[FlashList + detail tabs]
  RQ2 --> UI
  NET[NetInfo / AppState] -- "reconnect, foreground" --> SE
  UI -- "pull to refresh / Retry" --> SE
  IMG[(Disk image cache<br/>LRU, byte budget)] --> UI
  API -- thumb / medium / large --> IMG
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Key technical decisions

* **State management: TanStack Query + Zustand.** Breeds/groups are *server state*: TanStack Query owns caching, invalidation, retry/backoff and de-duplication. Filters and search text are tiny *client state* with many writers: Zustand (selector subscriptions, no provider). Server data is exposed as a normalized `{byId, ids}` catalog.
* **Database: SQLite**, not AsyncStorage. 283 breeds with nested data are ~2-3 MB of JSON. AsyncStorage on Android cannot reliably read a value that large in one go, and it forces parsing everything to show anything. SQLite lets us store a slim list row and a heavy detail row separately and write one page transactionally.
* **Offline sync:** local-first reads; sync on first launch, pull-to-refresh, app foreground (if older than 6 h), and network reconnect; single-flight; progressive commits; partial failures keep data and surface a banner.

Full rationale and trade-offs (including the "heavy rows" call-out): [docs/DECISIONS.md](docs/DECISIONS.md).

## Performance report

Measured here (release bundle, Android target): minified JS **1.59 MB**, Hermes bytecode **2.45 MB**; app code is ~64 KB of that. Breakdown by package, how to profile, and the budgets I designed for are in [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

Measured on an Infinix HOT 9 (Android 12), release build: total memory **130.8 MB** after scrolling the list (target < 150 MB; single reading, peak with gallery still to confirm), and a system trace of the scroll is in [`docs/screenshots/profiler-list.png`](docs/screenshots/profiler-list.png). Cold-start time and a jank percentage are **not yet measured** and are marked TBD in PERFORMANCE.md; no figures were estimated.

## Screenshots

| List (light) | List (dark) | Filters applied |
|---|---|---|
| ![List light](docs/screenshots/list-light.png) | ![List dark](docs/screenshots/list-dark.png) | ![Filters applied](docs/screenshots/filters-applied.png) |

| Detail: traits | Detail: gallery | Offline banner |
|---|---|---|
| ![Traits](docs/screenshots/detail-traits.png) | ![Gallery](docs/screenshots/detail-gallery.png) | ![Offline banner](docs/screenshots/offline-banner.png) |

Profiler (system trace while scrolling the list): [`docs/screenshots/profiler-list.png`](docs/screenshots/profiler-list.png)

## Tests

`npm test` runs 52 tests: the repository SQL against a real SQLite engine (sql.js), the sync engine (6-page merge, partial failure, single-flight, prune rules), image-cache eviction, filters, parsing and a few component tests. CI: `.github/workflows/ci.yml`. E2E: Maestro flow in `e2e/`.

## Project layout

```
src/
  api/          HTTP client, response parsers (unknown -> typed), retry policy
  db/           driver interface, op-sqlite adapter, migrations, repository
  domain/       size/coat derivation, filtering, sectioning, time formatting
  sync/         sync engine, query client + NetInfo/AppState wiring
  imageCache/   LRU disk cache, RNFS adapter
  state/        Zustand stores (filters, sync status)
  hooks/  components/  screens/  navigation/  theme/  services/
  __tests__/
docs/           ARCHITECTURE.md  DECISIONS.md  PERFORMANCE.md
```"# tripare-dog-breeds" 
