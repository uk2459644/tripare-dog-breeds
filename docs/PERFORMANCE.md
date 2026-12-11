# Performance

Targets (from the brief): list 60 fps sustained, TTI < 3 s with cached data, memory < 150 MB, document bundle size, provide profiler + memory screenshots.

> **Status.** Bundle size was measured on the build machine. Memory and the system trace were captured on a physical device (below). **Not yet measured:** cold-start time to interactive, a frame-time/jank percentage, and peak memory with the gallery open. Those rows say _TBD_ and no figure has been estimated. Sections 2 and 3 separate what is a design expectation from what is a result.

## 1. Bundle size (measured)

`npm run bundle:size` → Metro release bundle (`--dev false --minify true`, Android) → Hermes bytecode → per-package attribution (source-map-explorer). Raw output: `docs/bundle-report.json`.

| Artifact | Size |
|---|---|
| Minified JS bundle | **1,629 KB** |
| Hermes bytecode (`.hbc`, what ships) | **2,507 KB** |

Top contributors (share of minified JS):

| Package | Size | Share |
|---|---|---|
| react-native | 792 KB | 48.7 % |
| @react-navigation/core | 104 KB | 6.4 % |
| (unmapped) | 94 KB | 5.8 % |
| @shopify/flash-list | 77 KB | 4.7 % |
| @tanstack/query-core | 68 KB | 4.2 % |
| **app code (src/)** | **64 KB** | **3.9 %** |
| @react-native/virtualized-lists | 56 KB | 3.5 % |
| react-native-screens | 41 KB | 2.5 % |
| @react-navigation/elements | 40 KB | 2.5 % |
| (no source) | 32 KB | 2.0 % |
| @react-navigation/native | 28 KB | 1.7 % |
| buffer | 25 KB | 1.5 % |
| @react-navigation/routers | 23 KB | 1.4 % |
| @react-navigation/native-stack | 20 KB | 1.3 % |
| http-status-codes | 14 KB | 0.8 % |

Reading: the framework dominates; our code is ~4 %. `@react-native/virtualized-lists` is pulled by the React Native core (RN's own FlatList used for the gallery pager), not by FlashList.

## 2. Why the design should hit the runtime targets (expectations)

| Target | Mechanism |
|---|---|
| TTI < 3 s with cache | Start-up reads only slim `list_json` rows (~0.5 KB × 283 ≈ 140 KB) from SQLite; no network on the critical path; sync runs after first render. |
| 60 fps list | FlashList recycling, fixed row height, memoized rows keyed on item identity, one image per row, thumbs (200 px) decoded from local files, LIFO image queue that cancels off-screen requests, no JSON parsing or string building in render. |
| Memory < 150 MB | Rows never hold the 10 KB detail payload; thumbs are small; `resizeMethod="resize"` on Android; disk (not memory) holds the image cache, budgeted at 100 MB. Large images are only decoded in the full-screen viewer. |
| Search/filter latency | Pure loop over 283 slim items, 250 ms debounce on typing. |

## 3. Device measurements

**Device:** Infinix HOT 9, Android 12 (as reported by the tester). **Build type:** release (`npm run android -- --mode release`).

### 3a. Memory (measured: `adb shell dumpsys meminfo com.triparedogbreeds`)

One reading before scrolling the list and one after scrolling it.

| Region (PSS, MB) | Before scroll | After scroll | Change |
|---|---|---|---|
| **Total** | **102.6** | **130.8** | +28.2 |
| Native heap | 22.1 | 38.5 | +16.4 |
| Graphics (GL + EGL) | 15.1 | 26.0 | +10.9 |
| Java heap | 10.0 | 14.2 | +4.2 |
| Code | 31.2 | 28.5 | -2.7 |

* **Result: 130.8 MB, under the 150 MB target** (about 19 MB headroom).
* The growth is mostly decoded thumbnails (native heap and GPU textures) plus FlashList's recycled views (146 -> 165 views). Activities stayed at 1.
* **Caveat:** this is a single post-scroll reading, not a confirmed peak. Still to do: repeat the scroll 2-3 more times to confirm total PSS plateaus (rules out a leak), and take a reading with the gallery open on a full-screen photo (decodes the 1200 px variant).

### 3b. System trace while scrolling the list (Android Studio Profiler)

Screenshot: [`docs/screenshots/profiler-list.PNG`](screenshots/profiler-list.PNG) (Capture System Activities / System Trace; ~21 s capture, ~3.7 s window expanded, `VSync guide` enabled).

What the trace shows:
* `VSYNC` is regular, with `SurfaceFlinger` and `BufferQueue` active across the scroll window.
* The **Frames** track is mostly normal frames with intermittent red (slow) frames spread across the ~3.7 s window, not a sustained run of them.
* Under **Threads (35)**, the app's main/render activity is continuous and aligned with vsync without saturating CPU usage (`CPU cores (8)`).
* **Process Memory (RSS)** is collapsed in this capture; memory numbers were captured separately via `dumpsys meminfo` (see 3a). No separate memory profiler screenshot is in `docs/screenshots/`.

What it does **not** give is a number: I did not count slow frames from the image, so no jank percentage is claimed here. 

### 3c. Still to capture

- [ ] **Jank %:** `adb shell dumpsys gfxinfo com.triparedogbreeds reset`, scroll the full list, then `adb shell dumpsys gfxinfo com.triparedogbreeds` and record "Janky frames" and the 90th/95th percentile frame time.
- [ ] **TTI with cache:** airplane mode, force-stop, relaunch; record time until list rows are visible (screen recording, count frames).
- [ ] **Plateau + gallery peak memory** (see 3a caveat).

| Metric | Target | Result | Device / build |
|---|---|---|---|
| Cold start -> interactive (cached) | < 3 s | _TBD_ | Infinix HOT 9, Android 12 |
| List scroll FPS | 60 sustained | _TBD_ (trace captured, see 3b; no jank % yet) | Infinix HOT 9, Android 12 |
| Memory after list scroll (total PSS) | < 150 MB | **130.8 MB** (single reading) | Infinix HOT 9, Android 12, release |
| Peak memory incl. gallery | < 150 MB | _TBD_ | |