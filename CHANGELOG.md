# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [v0.5.1] - 2026-12-22

### Added
- **iPhone Duo Right Safe-Area Side-Rail Navigation (`src/components/shell/side-rail-nav.tsx`, `src/lib/layout/side-rail.ts`, `src/hooks/use-side-rail-layout.ts`, `src/app/globals.css`, [#19](https://github.com/NathanP278/openCalory/pull/19) by @neswartz):**
  - Added an adaptive compact right-hand navigation rail (`SideRailNav`) driven purely by reported `env(safe-area-inset-*)` and viewport geometry (no device sniffing), keeping ordinary phones on `BottomNav` and desktop (`>= 1024px`) on `DesktopSidebar`.
  - Placed quick actions (`Search`, `Barcode`, `AI Scan`, `+`) and primary tabs inside the right status column below a `240px` status clearance (`--side-rail-status-clearance`), with automatic edge-dock fallback (`html.side-rail-edge`) when the status column is reported but hidden from the visual viewport.
  - Added transparent-border overlay framing (`.modal-viewport-overlay`, `.side-rail-overlay`), usable-range popover clamping (`getUsableViewportRange` for `InfoPopover` and `DatePickerPopover`), and `side-rail-edge` clearance across main content, `UndoToast`, `PwaRegister`, and popovers.
  - Added stuck-keyboard collapsed-viewport recovery (`src/lib/layout/keyboard-resize-mode.ts`), compact keyboard-open food search sheet rules, and an iOS modal touch scroll guard (`src/lib/layout/modal-touch-guard.ts`).

### Fixed
- **Duo Side-Rail Touch Guard, Viewport Sync & Modal Portaling Hardening ([#19](https://github.com/NathanP278/openCalory/pull/19)):**
  - Exempted `<input type="range">` sliders (e.g. `HitlIngredientRow` inside `AiMealScannerSheet`) and horizontal text-entry drags from `modal-touch-guard` `preventDefault()`, dynamically attached the non-passive `touchmove` listener only while a modal is open to preserve iOS passive compositor scrolling, and stopped active flings immediately on modal unmount.
  - Bounded `VisualViewportSync` collapsed-viewport settle timers to a single pass, preserved `maxViewportHeight` when unfolding mid-typing under `interactive-widget=resizes-content`, and unified `layoutWidth` evaluation across `shouldUseSideRail` and `isStatusColumnHidden`.
  - Portaled `CopyFromDateDrawer` and `BackupPanel` replace-confirmation modals into `document.body` so animated card ancestors cannot confine fixed overlays, and added cross-platform CRLF normalization + regression coverage (796 tests across 78 files).

## [v0.5.0] - 2026-12-22

### Added
- **100% Offline-First PWA Architecture (`public/sw.js`, `scripts/build-sw-precache.mjs`, `src/lib/pwa/precache-manifest.ts`, `src/app/sw-manifest.json/route.ts`):**
  - Added a zero-dependency post-build precache manifest generator (`public/sw-precache-manifest.json`, gitignored) and dynamic `GET /sw-manifest.json` route covering all 5 routes, core assets, static Next.js build chunks, and hashed `/wasm/catalog-worker.js?v=<hash>` + SQLite/FTS WASM assets (while keeping the 21 MB compressed food catalog in OPFS instead of duplicating it in Cache Storage).
  - Upgraded Service Worker to `v7` with isolated versioned caches (`opencalory-shell-v7`, `opencalory-rsc-v7`, `opencalory-wasm-v7`), atomic build-version swaps, captive-portal HTML/asset poisoning guards, cache-first WASM/worker serving with pathname offline fallback, and `WARM_OFFLINE_CACHE` / `GET_OFFLINE_STATUS` messaging.
  - Upgraded `src/app/manifest.ts` and `next.config.ts` with `id`, `scope`, `display_override`, maskable 512px icon, app shortcuts, and `Cache-Control: no-cache` headers for PWA control files.
- **Offline App Vault & Readiness Engine (`src/lib/pwa/offline-readiness.ts`, `src/components/settings/offline-vault-card.tsx`, `src/components/shell/pwa-register.tsx`):**
  - Added persistent storage requests (`navigator.storage.persist()`), Service Worker cache inspection, iOS Add-to-Home-Screen guidance, automatic chunk-error recovery, and a new **Offline App Vault** card in Settings above the Food Catalog card.

### Changed
- **Instant `0ms` Boot Screen, SWR Navigation & Snappier Motion (`src/components/shell/app-boot-gate.tsx`, `src/app/globals.css`, `src/components/motion/motion-primitives.tsx`, `public/sw.js`):**
  - Eliminated artificial boot splash hold (`0ms` hold, `35ms` confirm, `120ms` exit, `1200ms` fetch timeout) with optimistic `0ms` startup for returning, offline, and Local-Only devices.
  - Switched Service Worker HTML navigations to `0ms` stale-while-revalidate with `1000ms` Lie-Fi network timeouts, tightened `PageTransitionStage` / `PageStagger` / `ScrollReveal` motion timings, and shortened idle OPFS warm-up delay in `AppShell` to `200ms`.
- **Batched Dashboard IndexedDB Query (`src/app/page.tsx`):**
  - Collapsed 4 separate `useLiveQuery` subscriptions and extra hydration state flips on Home into a single parallel `Promise.all` `useLiveQuery`.
- **Native-App UI Feel (`src/app/globals.css`):**
  - Disabled accidental UI text selection globally (`user-select: none` on `html, body`) while preserving text selection inside inputs, textareas, `[contenteditable]`, `pre`, and `code`.

### Fixed
- **0ms Offline OPFS Catalog Boot & Lie-Fi Hardening (`src/lib/foods/client-catalog.ts`, `src/lib/foods/catalog-worker.ts`, `src/hooks/use-barcode-lookup.ts`, `src/components/logging/food-search-drawer.tsx`):**
  - Enabled instant `0ms` OPFS manifest boot when offline, parallelized online manifest + OPFS checks with a `3s` Lie-Fi timeout, returned instant `offline-miss` for offline barcode lookups (`6s` timeout online), and added an `8s` timeout on online food search.
- **Offline Cloud Sync & Settings Resilience (`src/components/shell/app-shell.tsx`, `src/lib/db/cloud-sync.ts`, `src/components/settings/ai-health-status-card.tsx`, `apple-health-shortcut-card.tsx`, `suite-bridge-panel.tsx`):**
  - Eliminated offline `Central DB sync warning` console noise, added `8s`/`10s`/`15s` sync timeouts with dirty-flag preservation on failed POSTs, added automatic `online` reconnect sync with a `3s` cooldown, and guarded Settings health/bridge probes with offline checks and `5s` timeouts.

## [v0.4.6] - 2026-12-15

### Added
- **Deterministic Performance Benchmark Suite (`fast.toml` & `scripts/bench/`)**:
  - Added reproducible benchmark workloads covering live 130,362-food catalog search (`catalog-search`), food normalization/deduplication/import pipelines (`food-pipeline`), nutrition analytics/TDEE/CSV export (`nutrition-engine`), and central SQLite sync (`server-sync`), wired for Fast Anything V3 profiling and per-call replay verification.

### Changed
- **Food Catalog Search, SQLite, Rust-WASM & OPFS Worker Overhaul**:
  - Upgraded `src/lib/foods/server-catalog.ts` to use Node's built-in synchronous `node:sqlite` (`DatabaseSync`) with pre-compiled prepared statements (transparently falling back to `@libsql/client`), two-stage lightweight FTS5 candidate hydration (skipping JSON blobs for discarded candidates), and bounded LRU caches for FTS5 candidate lists and hydrated `FoodItem`s by `rowid` (**3.91×** verified end-to-end speedup with **25.8%** lower peak memory; **4.12 ms** cold median and **5.3 µs** warm median across 20 real queries).
  - Applied the same two-stage lightweight candidate fetch and `rowid`/candidate LRU caching to the browser OPFS SQLite-WASM worker (`src/lib/foods/catalog-worker.ts`) and added `'{}'`/`'[]'` fast paths + single-pass alias parsing in `src/lib/foods/catalog-schema.ts`.
  - Optimized the Rust-WASM FTS5 ranker (`tools/fts-ranker/src/lib.rs`, rebuilt `public/wasm/fts-ranker.wasm`) with `O(N + K log K)` partial selection (`select_nth_unstable_by` + deterministic tie-breaking with full `NaN` comparator parity), prefix/suffix-trimmed width-5 banded Damerau-Levenshtein, linear query-token checks without `HashSet` hashing, ASCII byte-buffer normalization, and short-circuited alias/brand scans; added 4× unrolled ASCII copy and cached `Uint32Array` output view in `src/lib/foods/fts-ranker-wasm.ts`.
- **Food Matching, Deduplication, Normalization & Import Pipeline**:
  - Added prefix/suffix trimming and width-5 diagonal banding to `damerauLevenshteinCore` (`src/lib/foods/fts-query.ts`), plus banded edit distance and bounded two-level `(queryToken -> token)` LRU memoization in `src/lib/foods/staples-search.ts`.
  - Replaced linear scans across 40 portion rules (`src/lib/foods/portion-enrichment.ts`) and 35 multilingual alias rules (`src/lib/foods/name-normalizer.ts`) with single-pass word scanners dispatching via `Map` + 64-bit bitmasks, alongside allocation-free `titleCaseSegment`, `cleanFoodDisplayName`, `tokenizeNormalized`, `singularizeToken`, `buildCanonicalFoodKey`, `dedup.ts` priority/prep helpers, and fast structural validation in `parseFoodJson` (`src/lib/foods/csv-food-parser.ts`).
- **Nutrition Engine, Central DB Sync & React Hot Paths**:
  - Eliminated per-day `Date` formatting and `UserGoals` object cloning in `computeRangeAnalytics`, pre-computed standard micronutrient metadata with `Float64Array` accumulation in `aggregateDailySummary`, replaced `Object.entries` + closure allocations in `scaleNutrition`, and replaced `.split('-')` / `Date.UTC` with charCode + Hinnant civil-to-days integer math across `parseIsoDay`, `parseIsoDateMs`, and `getWeekdayKey`.
  - Optimized `buildFoodLogsCsv` and `escapeCsvCell` (`src/lib/db/csv-export.ts`) with charCode escaping, pre-sorted fast path, and day-prefix cached ISO timestamp formatting; updated `syncCentralTables` (`src/lib/db/server-db.ts`) to eliminate double Zod validation, diff-skip unchanged rows/tombstones, and short-circuit no-op merge syncs (**1.58×** verified speedup with **29.7%** lower peak memory).
  - Removed redundant double deduplication on offline/catalog keystrokes in `FoodSearchDrawer`, replaced weekly log cloning with single-pass accumulation in `computeRollingWeeklySummary`, and replaced per-render `toLocaleDateString` calls on Dashboard with zero-allocation Sakamoto lookup tables.

## [v0.4.5] - 2026-12-15

### Changed
- **Dashboard & Daily Nutrition Hero Refinement**:
  - Tightened the 240° calorie arc geometry (`MacroBentoGrid`) and replaced the 3-bar + inline fiber layout with a balanced 2×2 recessed macro progress grid (`Protein`, `Carbs`, `Fat`, `Fiber`) with percentage readouts, container-query responsive horizontal cockpit layout (`>= 540px`), and a goal-percentage footer alongside `Consumed / Remaining`.
  - Upgraded `HabitsAnalyticsGrid` with a calorie goal percentage badge and live P/C/F calorie-share readout, 7-day day-letter labels and logged-day counter on the Macros card, and a `Less … More` intensity legend + logged-day subtitle on the 30-day Food Logging heatmap.
  - Added `columns="auto"` to `MicronutrientPanel`, switched the Dashboard bento to `xl` responsive columns, and added a 7-day average summary on the weigh-in tile in Local-Only mode.
- **Streamlined Single-Row Headers & Food Log Polish**:
  - Unified Dashboard and Food Log headers into a single row pairing the page title with an inline `< [Date] >` date-picker stepper and removed the redundant header `TrainingDayBadge` (while preserving silent `openLyft` training-day macro cycling).
  - Realigned `MealSlotsView` (`lg:col-span-4` / `lg:col-span-8`), added daily target percentage and entry count summary, aligned `Timeline | Meals` alongside the Logged Entries heading, and tightened mobile toolbar labels (`Copy`, `Yesterday`).
- **Trends Charts, Recipes & Settings Polish**:
  - Upgraded `WeightTrendChart` and `TdeeChart` with crisp external HTML Y-axis labels, non-scaling hairline gridlines, inline chart legends (`EMA trend` / `Scale`, `Observed` / `Formula estimate`), and balanced 6/6 desktop columns, plus a tighter 2-column mobile telemetry strip in `WeeklyCheckInCard` and Obsidian Precision tokens in `WeightHistoryList`.
  - Rebalanced the two-column desktop Settings layout (grouping `GoalsCalculatorForm`, `BackupPanel`, and `FoodCatalogCard` in the primary column), stretched `ThemeSwitcher` to full width, and standardized `border-border`, `rounded-lg`, and `h-9` controls across Settings cards and Recipes.
  - Compacted the mobile `AppShell` header (`h-12`) and top page padding (`pt-3.5`).
  - Refreshed all desktop dark, daylight light, and mobile README screenshots (`docs/images/`) and updated `DESIGN.md`.

## [v0.4.0] - 2026-12-14

### Added
- **Full 3-Tier `openSuite` Integration with [`openLyft`](https://github.com/NathanP278/openLyft)**:
  - Expanded `WeightLogEntry.source` to `'manual' | 'apple_health' | 'openlyft'` and advertised `opensuite_weight_source_openlyft = '1'` in `server_metadata` on schema initialization for zero-config Tier 1 shared Turso DB compatibility.
  - Added the shared `training_days` table (SQLite/Turso + Dexie `v3` read-only hydration in central sync), `POST /api/suite/bridge` (authenticated via `OPENSUITE_BRIDGE_KEY` with fallback to `SHORTCUT_API_KEY`), and `GET /api/suite/status`.
  - Added confirmation-gated deep-link weight handoff (`/?suiteImport=weight&kg=...&date=...`), subtle Diary/Dashboard **Trained today** badges (`TrainingDayBadge`), opt-in automatic **Training-Day macro cycling** in Weekly Cycling settings, and **Settings → openSuite Link (openLyft)** with Tier 1/2 status and Tier 3 JSON/CSV weight handoff.
- **One-Click Deploy Blueprints & Documentation Parity**:
  - Added [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md), [`render.yaml`](render.yaml), [`railway.json`](railway.json), [`PRODUCT.md`](PRODUCT.md), and [`DESIGN.md`](DESIGN.md) (with `.impeccable/design.json`) aligned to `openLyft`'s documentation structure and flow.

### Changed
- **Obsidian Precision UI Redesign (replacing legacy Liquid Glass)**:
  - Migrated `src/app/globals.css`, `layout.tsx`, `manifest.ts`, `ThemeProvider`, the application shell (`DesktopSidebar`, `DesktopTopBar`, `BottomNav`, `CommandPalette`, `UndoToast`, `QuickActionDock`, `BootSplashOverlay`, `PwaRegister`, `SegmentedControl`), and all five routes (`/`, `/log`, `/trends`, `/recipes`, `/settings`) plus drawers/modals to `openLyft`'s **Obsidian Precision** design system (`#09090b` dark / `#f6f7f9` light matte surfaces, flat `rounded-xl` cards with crisp `1px` hairlines, full-height `232px` docked sidebar + `h-14` sticky top bar, zero 3D bevels or ambient glow blobs).
  - Preserved openCalory's 5-color semantic nutrient palette, adherence-neutral principles, and Tier 1/Tier 2 blur hygiene while restoring pinch-to-zoom (`userScalable` unrestricted) and full `:focus-visible` keyboard focus rings across all inputs and controls.
  - Refreshed `README.md` with live Obsidian Precision dark, light, and mobile screenshots (`docs/images/`).

## [v0.3.2] - 2026-12-04

### Added
- **Property-Based Regression & Invariant Test Suites (`fast-check`, 24 new tests)**:
  - Added [src/lib/foods/__tests__/invariants.property.test.ts](src/lib/foods/__tests__/invariants.property.test.ts) covering FTS5 query operator/punctuation injection safety, Rust-WASM vs. JS candidate ranker parity (including `NaN` BM25 tie-breaking), Damerau-Levenshtein metric laws, barcode normalization, deduplication uniqueness & `custom_food` preservation, and large-batch `legacyAliases` integrity.
  - Added [src/lib/nutrition/__tests__/invariants.property.test.ts](src/lib/nutrition/__tests__/invariants.property.test.ts) covering `scaleNutrition` monotonicity, `scaleFoodByOption` `perServing` gram accuracy, Sakamoto `getWeekdayKey` calendar parity across leap years, adherence-neutral analytics conservation, EMA weight bounds, and adaptive TDEE / weekly check-in clamping.
  - Added [src/lib/db/__tests__/invariants.property.test.ts](src/lib/db/__tests__/invariants.property.test.ts) covering RFC-4180 CSV roundtrip fidelity, spreadsheet formula-injection neutralization, and backup snapshot schema validation.

### Performance
- **SQLite FTS5 Search & Candidate Ranking (`3.9×` median / `12.4×` tail-latency speedup)**:
  - Replaced full-table FTS5 joins with a 2-stage `WITH top_ids AS (...) JOIN foods` CTE (`src/lib/foods/fts-query.ts`), tuned read-only SQLite PRAGMAs, and added bounded LRU query caches (256-entry server / 128-entry OPFS worker), dropping real 20-query catalog benchmark median latency from `13.45 ms` to **`3.47 ms`** (max `89.17 ms` → **`7.19 ms`**) and 100 repeated server queries from `977.33 ms` to **`0.23 ms`**.
  - Eliminated per-call matrix allocations in JS Damerau-Levenshtein using reusable 3-row rolling `Int32Array` scratch buffers with bounded-2 early exit (`7.5×` faster, `43 KB` heap Δ across 50k calls), added fast ASCII normalization, and cached WASM linear-memory views (`rankCandidatesJs` **`11.2×`** faster; `rankCandidatesWasm` **`2.1×`** faster).
- **Nutrition, Analytics, Dedup & CSV Hot Paths (`7×–24×` speedups)**:
  - Replaced $O(W \cdot F)$ re-scans in `computeAdaptiveTdee` with an $O(W + F)$ monotonic two-pointer sliding window and integer epoch days (**`24.4×`** faster: `14.93 ms` → `0.611 ms`), and replaced `Date` allocation in `getWeekdayKey` with pure-integer Sakamoto calendar math.
  - Converted `computeRangeAnalytics` to single-pass macro accumulation (**`17.2×`** faster: `3.19 ms` → `0.185 ms`).
  - Replaced set-based food-group checks with 16-bit bitmasks and $O(1)$ cluster merging in `dedup.ts` (**`11.3×`** faster catalog dedup; **`9.1×`** faster search dedup).
  - Upgraded `parseFoodCsv` to slice-based RFC-4180 parsing (**`8.2×`** faster) and `csv-export.ts` to single-pass row serialization with `Float64Array` daily buckets (**`7.3×`** faster).

### Changed
- **Codebase-Wide Simplification (`-31.4%` net production LOC: `59,900` → `41,099` lines)**:
  - Extracted shared diary row/snapshot helpers (`DiaryLogEntryRow`, `EmptyDiaryPlateIcon`, `cloneEntrySnapshot`) in `src/components/log/diary-entries-view.tsx` across Home `/` and `/log`.
  - Consolidated USDA/OFF nutrient mapping tables, catalog compiler CSV streamers, `globals.css` rules (preserving all Tier-1/Tier-2 Liquid Glass invariants), React modal/drawer/settings components, and Rust `fts-ranker` / `catalog-dedup` generics and helpers with zero behavioral changes (69/69 Vitest suites / 698 tests + 8/8 Rust tests passing).

## [v0.3.1] - 2026-12-02

### Added
- **Rust-WASM FTS5 Candidate Ranker (`tools/fts-ranker` → `public/wasm/fts-ranker.wasm`)**:
  - Profiled openCalory end-to-end with `fast-anything` (`v0.9.0`), identifying `src/lib/foods/fts-query.ts` (`rankCandidates` / `scoreCandidate` / `bestTokenMatchScore` / `damerauLevenshtein` / `normalizeForScoring`) as the primary JavaScript CPU hotspot (**75.2%** of the cross-app compute suite and **16.0%** of total wall time — >80% of user-space JS — across 500 real 130,362-food SQLite searches).
  - Ported candidate scoring, NFKD Unicode normalization, 3-row bounded Optimal String Alignment (Damerau-Levenshtein), and stable tie-breaking to a portable zero-dependency Rust WebAssembly crate (`tools/fts-ranker`, `wasm32-unknown-unknown`) compiled to `public/wasm/fts-ranker.wasm` (~199 KB).
  - Added an environment-agnostic binary linear-memory bridge (`src/lib/foods/fts-ranker-wasm.ts`) with zero `node:*` imports, encoding only the 7 scoring fields directly into WASM memory and returning original `CatalogFoodRow` references—delivering **8.08× faster `rankCandidates`** (`10.47 ms → 1.30 ms/call`) and **15.1% faster end-to-end 130k-food search** (`8.50 ms → 7.22 ms/query`) on Node.js V8 (**6.65×** on Bun JSC), with **100% parity** across 120 recorded real calls and transparent automatic fallback to `rankCandidatesJs`.
  - Added `scripts/build-fts-ranker-wasm.mjs` (`npm run rust:fts-ranker`), Rust unit tests (`cargo test --manifest-path tools/fts-ranker/Cargo.toml`), and a Vitest parity & edge-case suite (`src/lib/foods/__tests__/fts-ranker-wasm.test.ts`).

### Fixed
- **AI Streaming & Timeout Watchdog Overhaul ([#10](https://github.com/NathanP278/openCalory/pull/10))**:
  - Implemented a two-limit timeout watchdog with env overrides, raised AI route `maxDuration` to 240s with `X-AI-Timeout-Ms` headers and keepalive events, aligned client meal-scan timeouts with server deadlines (stopping redundant retries on HTTP `504`), and mapped buffered timeouts to `504` with a shared overall deadline across fallbacks.

### Changed
- **Unified Browser Worker + Server Acceleration**:
  - Wired `fts-ranker.wasm` initialization into both the browser OPFS Web Worker (`src/lib/foods/catalog-worker.ts`) and Next.js server catalog (`src/lib/foods/server-catalog.ts`), and materialized candidate arrays at both call sites.
  - Updated `next.config.ts` (`outputFileTracingIncludes`) to trace `./public/wasm/fts-ranker.wasm` into `/api/foods/search` for Vercel serverless deployments (zero native toolchain required on Vercel or multi-arch Alpine Docker).
  - Bumped PWA Service Worker (`public/sw.js`) to `opencalory-v6`, precaching `/wasm/fts-ranker.wasm` Cache-first alongside `/wasm/sqlite3.wasm` and `/wasm/catalog-worker.js` for zero-network offline reloads, and extended `scripts/verify-catalog-worker-build.mjs` to verify `fts-ranker.wasm` on every production build.

### Documentation
- Added the `v0.3.1` Rust-WASM FTS ranker design specification (`docs/superpowers/specs/2026-12-02-rust-wasm-fts-ranker-design.md`) and crate documentation (`tools/fts-ranker/README.md`).
- Updated `README.md`, `CONTRIBUTING.md`, `package.json` (`0.3.1`), `package-lock.json`, and `CHANGELOG.md` with profiling findings, Rust-WASM architecture, and build/test workflows.

## [v0.3.0] - 2026-12-01

### Added
- **Animated 5-Step Guided Onboarding Wizard**:
  - Added a beginner-friendly, interactive onboarding flow (`OnboardingWizard` + `OnboardingWizardGate`) covering Units & Privacy Mode, Goal & Pace, Everyday Snapshot, Food Style & Allergies, and a celebratory Daily Plan reveal with optional Quick Tweak.
  - Protects existing `v0.2.x` upgraders from interruption via multi-table data detection (`foodLogs`, `weightLogs`, `customRecipes`, or customized `userGoals`), reconciles the Home first-run banner, and adds a **Redo Guided Setup** action in Settings.
- **First-Class Local-Only Privacy Mode**:
  - Added reactive per-device Local-Only Mode in Settings and Step 1 of Onboarding, plus runtime server enforcement via `LOCAL_ONLY=true` (Docker/Node.js) or `NEXT_PUBLIC_LOCAL_ONLY=true` (build-time).
  - Enforces HTTP `403` with `Cache-Control: no-store` across `/api/db/sync`, `/api/ai/*`, and `/api/weight/*` when server Local-Only is enabled, hides cloud/AI chrome cleanly, bypasses the passphrase boot gate, and provides an opt-in **Allow online food search (Open Food Facts / USDA)** toggle.
- **Full Metric & Imperial Unit System**:
  - Added canonical unit conversion (`src/lib/nutrition/unit-conversion.ts`) supporting Metric (`kg` / `cm`) and Imperial (`lb` / `ft·in`) across the Goals Calculator, Weigh-In Drawer, Trends Charts, Home, and Onboarding while keeping canonical metric storage (`weightKg`, `heightCm`) and full `v0.2.x` backup compatibility.
- **Diary `Timeline | Meals` Toggle & Meal Categories**:
  - Added a shared `DiaryEntriesView` (`Timeline | Meals` segmented toggle persisted across Home `/` and `/log`), compact meal pills (`Breakfast`, `Lunch`, `Dinner`, `Snack`), per-meal calorie subtotals, `+` quick-add buttons per meal section, and meal assignment across all logging drawers.
- **Two-Way Apple Health iOS Shortcut Sync**:
  - Added `POST /api/weight/import` (accepting `weight_kg` or `weight_lb`, optional `date`/`recorded_at`/`tz`, and idempotent daily upserts) alongside echo-loop prevention on `GET /api/weight/latest` (excluding imported `apple_health` rows by default), automatic browser timezone prefill, and copy-paste setup guides in Settings.
- **Live AI Streaming Progress & Latency Optimization**:
  - Added bounded SSE streaming (`readCompletionStream` with 1 MiB ceiling and stall-only watchdog) and NDJSON progress events (`connecting` → `analyzing` → `receiving_output` with live chunk counts + cancel button) for Meal Scan and Meal Ideas.
  - Added Gemini `reasoning_effort: 'low'` tuning for faster vision/JSON turnaround, dietary/allergy profile injection into Meal Ideas prompts, and a fast-fail 20s `noRetry` AI health probe.
- **Pre-Built Multi-Arch GHCR Docker Images & Optional Diagnostics Logging**:
  - Added `.github/workflows/publish-image.yml` publishing multi-platform (`linux/amd64`, `linux/arm64`) images to `ghcr.io/nathanp278/opencalory`.
  - Added opt-in rotating metadata-only JSONL server diagnostics (`OPENCALORY_LOG_FILE`, disabled with zero I/O when unset) with strict secret/payload exclusion.

### Fixed
- **UTF-8 Encoding Hygiene**: Repaired double-encoded mojibake punctuation across 17 source/test files and added an automated regression test (`src/__tests__/encoding-hygiene.test.ts`).
- **Cloud Sync Ephemeral Guard & Sanitized Error Logging**: Blocked accidental writes to ephemeral `/tmp` storage on Vercel when Turso is unconfigured, and upgraded `/api/db/sync` error logs with sanitized libSQL cause chains, `err.code`, and redacted `ZodError` summaries.
- **Reverse-Proxy Session Auth Hardening**: Added `OPENCALORY_PUBLIC_ORIGIN` validation and proxy-aware `Secure` cookie detection (`hasValidRequestOrigin`, `shouldUseSecureCookie`) on `/api/auth/sync-session`.
- **Open Food Facts Resilience**: Added automatic fallback on legacy OFF 5xx/timeout errors to the `search.openfoodfacts.org` Search-a-licious index (with Lucene query escaping) followed by bounded `v2/product` detail lookups (up to 6 valid non-obsolete barcodes) and clean empty-result handling.
- **React 19 Hook Purity & Lint Compliance**: Eliminated all `react-hooks/set-state-in-effect` and `react-hooks/refs` errors across `TrendsPage`, `ThemeProvider`, `InfoPopover`, and `AnimatedNumber`.

### Changed
- **Whole-Codebase Cleanup & Consolidation**:
  - Decomposed `OnboardingWizard` into focused step subcomponents (`onboarding-steps.tsx`), extracted `AiServiceError` into a leaf module to break the circular AI import, and split `requireNotServerLocalOnly` into `src/lib/config/server-local-only.ts` so client bundles never import `next/server`.
  - Consolidated weight conversion constants (`KG_TO_LB`) across charts and CSV export, pushed `excludeSources` filtering into SQL for `getLatestWeightLog`, extracted shared `MealScanProgressPill` and `CopySnippetButton` UI components, and deduplicated RFC-4180 CSV/number helpers across `scripts/catalog-adapters/`.

## [v0.2.7] - 2026-12-01

### Fixed
- **Offline Food Catalog Worker Startup on Production & Vercel Builds ([#5](https://github.com/NathanP278/openCalory/issues/5))**:
  - Replaced the `typeof window === 'undefined'` worker guard in `src/lib/foods/catalog-worker.ts` with a `DedicatedWorkerGlobalScope`/`WorkerGlobalScope` check so bundlers never dead-code-eliminate the worker runtime.
  - Added a dedicated `esbuild` worker prebundle (`scripts/bundle-catalog-worker.mjs` → `/wasm/catalog-worker.js`) with content-hash cache busting (`NEXT_PUBLIC_CATALOG_WORKER_HASH`) and automated post-build verification (`scripts/verify-catalog-worker-build.mjs`), bypassing Next.js 16 Turbopack's dynamic URL failure inside `@sqlite.org/sqlite-wasm` (thanks to `@pyrater` for sharing `58e2e9a`!).
- **Safari / iOS `< 26` OPFS Persistence**:
  - Updated OPFS manifest and file writers in `catalog-worker.ts` to prefer `FileSystemFileHandle.createSyncAccessHandle()` (with guaranteed `close()` in `finally`) and fall back to `createWritable()`, fixing WebKit crashes on Safari/iOS 16–18.
  - Added gzip magic-byte (`0x1f 0x8b`) stream auto-detection with 0-byte-chunk safety so proxy/CDN auto-decompression never double-gunzips or stalls downloads.
- **Fallback Metadata, Worker Cleanup & Server Search Resilience**:
  - Preserved catalog `tier`, `foodCount`, and `version` across worker fallback/timeout states, terminated timed-out and fallback workers cleanly to release `OpfsSAHPool` locks, and added a resettable `15s → 30s` stall watchdog.
  - Wrapped `/api/foods/search` server catalog queries in `try/catch` so cold-start or disk errors degrade gracefully with HTTP 200 instead of returning 500.

### Added
- **True Zero-Network Offline Reload**:
  - Added OPFS `catalog-manifest.json` fallback in `client-catalog.ts` (skipping the `2×` download-headroom quota gate when reopening an already-cached matching database) so offline PWA reloads boot directly into `Offline Ready (OPFS)`.
- **Settings Retry Button**:
  - Added a **Retry Offline Sync** button in Settings → Data & Theme → Food Database Catalog whenever the catalog is in `Server Fallback` mode.

### Changed
- **Static Edge CDN Delivery & Leaner Serverless Traces**:
  - Extracted pure filesystem path resolution into `src/lib/foods/catalog-paths.ts` (zero `@libsql/client` imports), exposed `manifest.catalogUrl` (`/data/food-catalog.db.gz?v=<sha12>` for bundled deployments, `/api/foods/catalog` for custom `FOOD_CATALOG_DIR` overrides), and excluded both `@libsql/client` and the 21 MB `.db.gz` archive from `/api/foods/manifest`'s serverless trace.
- **Service Worker `opencalory-v5`**:
  - Removed the duplicate 21.15 MB `/data/food-catalog.db.gz` precache (evicting legacy `opencalory-v4` on activate to reclaim iOS origin storage quota), routed `.db.gz` Network-only, and precached `/wasm/sqlite3.wasm` and `/wasm/catalog-worker.js` Cache-first for offline reloads.

## [v0.2.6] - 2026-11-25

### Added
- **Rust `catalog-dedup` CLI & Deep Catalog Auditing**:
  - Built a dedicated native Rust deduplication and hygiene engine (`tools/catalog-dedup`) featuring multi-stage clustering, deep normalization, nutrition merging, and automated quality auditing across 100k+ food records.
- **Zero-Loss Barcode Aliasing (`food_barcode_aliases`)**:
  - Added a dedicated `food_barcode_aliases` schema table and fallback barcode lookup path so merged and deduplicated products retain 100% of their regional and packaging barcodes during camera scans.

### Changed
- **Leaner, Cleaner 130,362-Food Offline Database**:
  - Deep-compacted the built-in SQLite FTS5 catalog via the new Rust deduplication pipeline, consolidating 147,674 raw entries into **130,362 cleaner, higher-signal foods** and trimming the compressed download footprint to **20.17 MiB** (83.39 MiB uncompressed) with zero loss of barcode or regional coverage.
- **Snappier Search, Shell & Tiered Liquid Glass Performance**:
  - Decomposed `FoodSearchDrawer` into memoized subcomponents with CSS containment, decoupled history memos, debounced search transitions, and eliminated full-table Dexie scans and UI flicker while typing.
  - Accelerated app startup and navigation with lazy-loaded heavy drawers, debounced scroll persistence, warm-only OPFS preloading, and non-blocking route transitions.
  - Introduced tiered liquid glass rendering and removed nested modal backdrop blurs for smoother 60fps animations across desktop and mobile.
  - Optimized mobile `VisualViewportSync` by diffing DOM writes, dropping redundant scroll listeners, and coalescing focus timers.

### Fixed
- **UI & Keyboard Navigation**: Resolved scroll-position resets, cold-load opacity flashes, and clamped `ArrowUp` keyboard navigation in search results.
- **Portion Panel Typing**: Aligned `FoodPortionPanel` typing with `ReturnType<typeof scaleFoodByOption>`.

### Documentation
- Synced `README.md`, `CONTRIBUTING.md`, and `DATA_LICENSES.md` with the expanded built-in food catalog and updated compiler/auditing workflows.

## [v0.2.5] - 2026-11-25

### Added
- **147,674 Verified Foods — 14× Offline Database Mega-Expansion**:
  - **~150k Multi-Source Built-In Catalog**: Scaled from 10,500+ to **147,674 deduplicated foods** compiled directly into the app (`public/data/food-catalog.db.gz`) with zero runtime external downloads required on Vercel or user devices.
  - **Balanced Global & Whole-Food Coverage**: Unifies **USDA FoodData Central** (Foundation, SR Legacy, FNDDS, plus a 25,000-item high-completeness USDA Branded slice), **Health Canada's Canadian Nutrient File (CNF)**, **24-country region-balanced Open Food Facts** (125,551 packaged products across SEA, East Asia, Europe, Oceania, India, LatAm, Canada, and US), and curated regional & restaurant packs.
  - **Blazing Sub-10ms Search at 15× Scale**: Upgraded FTS5 ranking and prefix filtering delivers a **6.98 ms median query latency** across 147,674 foods completely offline in OPFS SQLite-WASM—preserving whole-food top rankings and natural household serving units (`pc`, `cup`, `bowl`, `slice`, `oz`, `g`).
  - **21.31 MB Compressed Footprint**: Streaming multi-source compilation, exact Jaccard Pass C deduplication, and gzip compression pack 91.04 MB of indexed nutrition data into just **21.31 MB** over the wire.
- **Streaming Compiler & National Table Auto-Downloaders**:
  - Added bounded 3-pass streaming CSV ingestion for USDA Branded Foods (`25,000` cap) and automatic open-data downloaders/parsers for Health Canada CNF and France ANSES-Ciqual with HTML error-page protection and `NutrientID` collision guards.

### Changed
- **Upgraded Deduplication & Ranking for 150k Scale**: Replaced quadratic Pass C candidate scanning with an exact Jaccard prefix filter (`floor(0.25 * |A|) + 1`), eliminated V8 spread call-stack limits on 125k+ record merges, and tuned FTS5 name-precision scoring so concise whole foods outrank verbose branded variants.
- **Unified Zero-Fetch Deployment**: Committed the full 147,674-food database directly in the repository for instant zero-config Vercel deployments and offline PWA sync.

### Fixed
- **Mobile Search Ergonomics**: Pinned the food search drawer input cleanly above the on-screen keyboard on mobile viewports.

## [v0.2.0] - 2026-11-24

### Added
- **10,500+ Verified Foods — 4x+ Offline Database Expansion**:
  - **Massive Multi-Source Catalog**: Expanded from the legacy 2,500-item list to **over 10,500+ verified foods**, unifying USDA SR Legacy & Foundation, MenuStat restaurant nutrition (global chains & fast food), national food composition tables, Open Food Facts, and curated international cuisine packs (Japanese, Korean, Thai, Vietnamese, Filipino, Italian, and more).
  - **Blazing Fast On-Device Search (<25ms)**: Powered by client-side SQLite-WASM running in an Origin Private File System (OPFS) Web Worker. Search across 10,500+ items completely offline with sub-25ms median query latencies.
  - **Ultra-Compact 2.1 MB Footprint**: Advanced compile-time deduplication and column compression packages an 11.5 MB database into an over-the-wire download of just ~2.1 MB.
  - **Typo Tolerance & Multilingual Aliases**: Native full-text search (FTS5) with phonetic matching, typo tolerance (e.g., `"chiken brest"` resolves instantly to Chicken Breast), canonical name normalization, and rich culinary serving units (cups, bowls, slices, pieces, grams).
  - **Bring Your Own Foods (CSV & JSON Importer)**: Full support for importing custom food datasets and restaurant menus directly through Settings with instant schema validation and on-device indexing.
  - **Server-Side Fallback & Streaming Delivery**: Added server-side SQLite FTS5 streaming endpoints and opt-in live external provider fallbacks for unified `/api/foods/search` and `/api/foods/barcode` resolution.
- **Catalog Management & Open Data Transparency**:
  - Live food catalog status and database health monitor in Settings.
  - Open Database License (ODbL) and transparent data source attribution.

### Changed
- **Replaced Legacy Search with SQLite FTS5**: Fully deprecated static JSON files (`staples-2500.json` & `ph-foods.json`), eliminating UI thread search lag and enabling unified, zero-latency autocomplete in food search and barcode scanner drawers.
- **Enhanced Portion Resolution**: Integrated intelligent serving size pickers with fractional amounts across the entire 10,500+ food catalog.

### Fixed
- **AI Scanning & Recognition**:
  - Added bounded retry logic with exponential backoff for transient meal scan network and provider failures.
  - Enforced micronutrient estimation requirements in meal scan outputs with automatic fallback enrichment.
  - Normalized meal scan and label OCR API responses, added fallback candidate retries, and properly surfaced OCR parsing errors.
- **Logging & Entry Editing**:
  - Added bidirectional recalculation of calories and macronutrients when modifying portions and serving sizes in logged entry edit drawers.
  - Improved mixed fraction quantity parsing (e.g. `1 1/2`), unit singularization, and search ranking for common staples.
- **Offline Storage & OPFS Workers**:
  - Hardened OPFS SQLite-WASM worker initialization with watchdog monitoring, asset path resolution, and catalog pre-persistence integrity verification.
  - Upgraded service worker caching (SW v4) for catalog manifests and navigation routes.
  - Resolved Open Food Facts streaming ID collisions and national CSV parsing discrepancies.
- **UI & Mobile Ergonomics**:
  - Synchronized mobile `visualViewport` metrics to prevent on-screen keyboards from displacing bottom navigation and drawers on iOS Safari and mobile Chrome.
  - Improved Apple Health integration status tracking to require verified incoming iOS Shortcut calls before displaying "Connected".

### Documentation
- Updated Apple Health integration guide to a streamlined 5-step iOS Personal Automation setup.

## [v0.1.0] - 2026-11-22

### Added
- **AI-Powered Nutrition & Scanning**:
  - Multimodal and text-only meal scanning with human-in-the-loop (HITL) review sheet and micronutrient estimates.
  - "Fill My Remaining Macros" AI meal ideas generator feeding directly into staging review.
  - Camera-based barcode scanner drawer with native-resolution ROI decoding and missing-barcode manual / AI OCR label creator.
  - Multi-key and model fallback for Gemini and OpenAI-compatible AI endpoints with parallel health checks and strict Zod validation.
- **Nutrition Tracking & Food Database**:
  - Comprehensive food search with 2,500+ offline Philippine/global staples dataset, USDA API proxy, and Open Food Facts offline-first waterfall.
  - Extended nutrient tracking including 6 micronutrients, Net Carbs, and Potassium-to-Sodium (K:Na) ratio across food sources.
  - Recents, Frequent, and Pinned food tabs with 1-tap quick-logging and multi-item staging.
  - Custom recipe builder with portion picker, cooked-weight overrides, full database ingredient search, and custom food creation.
  - Quick Add calorie and macro drawer with instant logging.
- **Coaching & Analytics**:
  - Dynamic coaching engine featuring Exponential Moving Average (EMA) trend weight, observed TDEE solver, and weekly calorie cycling.
  - Dedicated `/trends` analytics workspace with Weekly Check-In card, 30-day interactive shaded heatmap, and zero-dependency SVG trend charts.
  - Weigh-in drawer with Apple Health Shortcuts sync endpoint (`/api/weight/latest`) and guided setup.
  - 7-day pace telemetry card and Top Contributors breakdown sheets on the dashboard.
- **Storage, Sync & Offline Support**:
  - Local-first IndexedDB storage via Dexie schema v2.
  - Central Turso (libSQL) cloud database with tombstone-aware offline synchronization and `SYNC_ACCESS_KEY` authentication.
  - Versioned JSON backup (`openCalory-backup.json`) with transactional export/import and formula-safe CSV exports.
  - Progressive Web App (PWA) manifest and offline service worker caching.
- **UI & Motion Design**:
  - Volumetric liquid glass and Smoked Apple Liquid Glass design system with semantic dark tokens and capsule controls.
  - Responsive layout system supporting desktop sidebar rail, tablet split view, and mobile bottom navigation.
  - Spring physics motion architecture with staggered card cascades, morphing tabs, number rolling, and interactive drawer gestures.
  - Self-hosting infrastructure with multi-platform Docker configuration and production compose setup.
  - Integration with Vercel Web Analytics and Speed Insights.

### Changed
- Modernized app shell and navigation: promoted Trends to bottom navigation, relocated Settings to header action, and added quick Weigh-In dock shortcut.
- Flattened diary entries into a unified, slot-free food diary timeline with portion scaling, date moving, and notes drawer.
- Redesigned daily nutrition progress arc, telemetry density, and responsive multi-day bento cards.
- Streamlined recipe management cards, protected tab pill sizing, and unified recipe toolbars.
- Optimized mobile settings into a compact scrollable layout with deduplicated 7-day pace metrics.
- Elevated search modal on desktop viewports and unified ambient light gradient transitions.

### Fixed
- **Scanner & OCR**: Resolved barcode scanner reliability and performance with native-resolution ROI decoding; fixed duplicate scan callbacks, scanner lock resets, and per-100g metric serving sizes in custom food OCR.
- **PWA & Layout**: Centered offline banner and undo toasts across desktop and mobile; fixed mobile notch clipping and decoupled modal entrance animation from horizontal centering.
- **Data & Synchronization**: Aligned weight logs index ordering, fixed tombstone sync on replaced offline entries, and secured API route headers against stale caching.
- **Calculations & Rounding**: Prevented recipe rounding drift, aligned `recordedAt` timestamps during backfilled weigh-ins, and resolved custom food macro scaling.
- **Performance**: Statically scoped search paths to eliminate whole-project build tracing and reduce build cache uploads.

### Documentation
- Added comprehensive project README with openCalory features, architecture, and retina device previews.
- Added GitHub community health files: Code of Conduct, Contributing guide, Issue templates, Pull Request template, and Security Policy.
- Added self-hosting setup guide and environment variable documentation.

[v0.2.6]: https://github.com/NathanP278/openCalory/compare/v0.2.5...v0.2.6
[v0.2.5]: https://github.com/NathanP278/openCalory/compare/v0.2.0...v0.2.5
[v0.2.0]: https://github.com/NathanP278/openCalory/compare/v0.1.0...v0.2.0
[v0.1.0]: https://github.com/NathanP278/openCalory/releases/tag/v0.1.0
