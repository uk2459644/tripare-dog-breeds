# Technical decisions

Each entry: the choice, why, and what it costs.

## 1. React Native CLI (bare), TypeScript strict
`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals/Parameters`; ESLint `no-explicit-any: error`. External data enters as `unknown` and passes through type guards (`src/api/guards.ts`, `parse.ts`), so malformed records are skipped and counted instead of crashing or silently lying to the type system. Native libraries are pinned to exact versions (see "Version pinning").

## 2. State: TanStack Query for server state, Zustand for UI state
* **Server state → TanStack Query.** I need retry with exponential backoff, in-flight de-duplication, invalidation, structural sharing (unchanged rows keep identity, so memoized rows don't re-render after a sync) and online/focus integration. All of that exists; writing it by hand would be more code and more bugs. Each API page is its own `fetchQuery`, so retry is per page rather than per sync.
* **Client state → Zustand.** Filters/search have many writers (chips, sheet, search box) and many readers (list, badge, sheet). Zustand gives selector subscriptions without providers or reducers. Redux Toolkit would be fine but heavier than ~40 lines of state need. Context+Reducer re-renders every consumer on any change.
* **Normalized cache.** The catalog is `{breedsById, breedIds, groupsById, groupIds}`; rows are looked up by id and group names resolved by id.
* Cost: two state libraries. The split is by *kind of state*, and it is the standard split.

## 3. Persistence: SQLite (op-sqlite)
* AsyncStorage stores strings; the whole dataset is ~2-3 MB. Android's default CursorWindow (~2 MB) makes single large values unreliable and every read must parse the lot.
* SQLite gives transactions (a page is all-or-nothing), a slim/heavy split (decision 5), and room to grow (prune, per-breed refresh, image index).
* op-sqlite is JSI-based (no bridge serialization) and a single dependency. The app depends only on a 2-method `SqlDriver` interface, so tests run the *real* SQL on sql.js and the driver is swappable.
* Cost: a native module; schema migrations to maintain (append-only `user_version` scheme).

## 4. Offline-first sync
* **Reads never wait on the network.** UI reads SQLite. Online/offline is the same code path.
* **Page 1 first**, so we learn `last` from the API instead of hard-coding 6/283, and the user sees 48 breeds fast. Remaining pages run with bounded concurrency (3) to be fast without hammering the API.
* **Progressive commits** (one transaction per page) with a 400 ms throttled catalog refresh.
* **Partial failure = degrade, don't discard.** Failed pages are recorded; prune and the "Last synced" stamp happen only on a fully successful run. The banner says what failed and offers Retry; Retry reuses pages that succeeded in the last minute.
* **Retry policy:** exponential backoff with equal jitter (500 ms base, 8 s cap), 4 retries; only transient errors (network, timeout, 5xx, 408, 429) are retried, never 4xx or parse errors.
* **Triggers:** launch, foreground, reconnect, pull-to-refresh, Retry; single-flight so they can't stack.
* **Freshness UI:** "Last synced 2 hours ago" is derived from the persisted stamp, so it is correct after a cold start offline.
* Not done on purpose: OS background fetch (app closed). Unreliable and platform-specific; the in-app triggers cover the brief.
* Cost: eventual consistency; a breed deleted server-side disappears after the next *complete* sync.

## 5. Heavy rows: the performance trade-off (called out as requested)
The list has only 283 rows, so row *count* is not the problem. The problem is **row richness**: each breed carries nested traits, coat, origin, temperament, up to 9 images × (thumb, medium, large, original + attribution), sources and a long description: ~10 KB of JSON each, ~3 MB in total. Three things go wrong if that payload sits on the render path: JSON parsing at startup (hurts the <3 s TTI target), memory held by objects nobody is looking at, and memoization defeated by large, deeply nested props.

What I did instead:
1. **Two representations.** At ingest, each breed is projected once into a ~0.5 KB `BreedListItem` (pre-formatted labels, thumb URL only, six scores, search haystack). Startup reads only `list_json`; the 10 KB `detail_json` is read for a single breed when its screen opens.
2. **Derive once, not per frame.** Size band, coat buckets, search text (diacritic-folded) and display strings are computed at ingest.
3. **Rows are dumb and memoized** (`React.memo` on `item` identity, fixed 92 px height, a single `Pressable`, one image). TanStack structural sharing keeps unchanged items referentially equal across syncs.
4. **Filtering is a pure loop over slim items**; no SQL per keystroke. Search is debounced 250 ms; chip toggles are immediate.
5. **FlashList** (cell recycling, `getItemType`, sticky headers) rather than FlatList, because recycling matters more than virtualization when rows are image-bearing.
6. **Thumbs only in the list** (200×200 WebP, ~5-10 KB); the image cache resolves them synchronously so recycled rows don't flash.

Trade-off accepted: ingest does a little more work (two JSON serializations per breed, ~1-2 ms each) and the DB stores ~3 MB redundantly, in exchange for a much cheaper read path. Where I'd go next if profiling showed pressure: store scores/size/coat as indexed columns and filter in SQL, or hold list items in a typed array.

## 6. Image caching
* Own LRU disk cache because the brief asks for **size limits**, and platform image caches (SDWebImage/Glide, FastImage) don't expose a hard byte budget that I can test.
* **Which variant when:** thumb in the list (prefetched for all breeds; ~2-3 MB total), medium in the detail hero and gallery pager (cached on view), large only when a photo is opened full-screen (medium shows instantly underneath while large loads: the "upgrade"). The `url` original is never fetched: it can be several MB.
* **Eviction:** large first, then medium, then thumb (least reusable first), LRU within a variant. Default budget 100 MB (`IMAGE_CACHE_MAX_MB`).
* Cost: more code than using a library; I trade that for a policy I can unit-test (8 tests).

## 7. Navigation
React Navigation native-stack with a typed `RootStackParamList` and global `RootParamList` augmentation, so `navigate('BreedDetail', {...})` is type-checked. Detail tabs (Overview/Traits/Gallery) are a light segmented control rather than a tab-navigator dependency: three static panes don't need one, and it keeps native surface area down.

## 8. Filters
OR within a facet, AND across facets. Size bands derived from the male/female weight midpoint average (<11 kg small, <25 medium, <45 large, else giant), falling back to height. Coat length is free text in the API, so the derivation returns *every* bucket mentioned ("short to medium" matches both). Hypoallergenic is a tri-state (any/yes/no). Trait thresholds: minimum score per trait for children/dogs/strangers/trainability/apartment.

## 9. Attribution
Every gallery image shows author, license and source with tappable license/source links; missing attribution says so explicitly. The data model keeps all five attribution fields end to end.

## 10. Environment config
`react-native-dotenv` (a Babel plugin) inlines `.env` at bundle time: no native module, works in Jest. Every value has a validated default in `src/config/env.ts`, so a missing `.env` still runs.

## 11. Version pinning (a lesson from this build)
`react-native-screens@4.31` failed to bundle on RN 0.83 (codegen error) even though its peer range said `react-native: *`. Native libraries are pinned to exact versions that bundled cleanly, and CI runs a release bundle so the same class of break is caught on every push.

## Assumptions and API notes
* The live docs say `page[size]` max is 1000 and that there are ~20 groups, while the brief says 48/page and 9 groups. I follow the brief (48/page) but derive page count and group list from the responses, never from constants.
* If the API returns records without `id`/`name`, they are skipped and counted; they never crash a sync.
* I could not call the API from the build environment (outbound access blocked), so the parsers were written against the documented schema and fixture-tested. **First thing to do on a device: run a real sync and check the banner reaches "Last synced just now".**
