# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** Health-conscious lifters, athletes, and everyday nutrition trackers logging meals quickly throughout the day on mobile (one-handed PWA) and reviewing trends, micronutrients, and adaptive TDEE on desktop or tablet.
- **Secondary users:** Privacy-first self-hosters who want zero subscriptions, zero third-party account lock-in, and full local/SQLite/Turso ownership, as well as **openSuite** users pairing openCalory with its sibling strength tracker [**openLyft**](https://github.com/NathanP278/openLyft).

## Product Purpose

openCalory is a 100% free, open-source, self-hostable, offline-first calorie, macronutrient, and micronutrient tracking PWA. It exists to deliver instant food logging from a bundled 130,362-food offline catalog, adherence-neutral analytics (adaptive TDEE, weight EMA smoothing, weekly check-ins), optional human-in-the-loop AI vision scanning, and complete user data ownership with zero subscriptions or punitive diet culture UI.

Success means a user can log any meal in seconds offline (search, barcode, quick-add, recipe, or optional AI photo/label scan), understand their intake and weight trends calmly without red-alert guilt, seamlessly share bodyweight and training-day context with **openLyft**, and export or self-host their entire dataset anytime.

## Positioning

Unlike commercial calorie trackers that paywall barcode scanning, macro targets, adaptive TDEE, or cloud exports behind subscriptions, openCalory ships a compiled 130,362-food offline SQLite FTS5 + Rust-WASM catalog directly in the app for sub-10ms offline search, adheres strictly to adherence-neutral telemetry, supports any OpenAI-compatible vision provider (including local Ollama) with human-in-the-loop verification, and integrates natively with **openLyft** via the 3-tier **openSuite** protocol—completely free under the MIT license.

## Operating Context

- **Daily mobile logging (primary scene):** Quick one-handed food search, camera barcode scans, meal photo scans, and weigh-ins throughout the day (kitchen, restaurants, gym, offline/poor signal).
- **Review & planning (desktop & tablet):** Multi-column dashboard telemetry, 7-day macro pace, 30-day logging heatmap, micronutrient contributor drill-downs, adaptive TDEE & weight EMA trends, custom recipe building, weekly/training-day macro cycling, and database/catalog management.
- **Self-hosted & companion ecosystem:** Instant local IndexedDB (`openCaloryDB`), optional SQLite / Turso Cloud sync with passphrase lock (`SYNC_ACCESS_KEY`), strict `LOCAL_ONLY` mode, two-way Apple Health iOS Shortcuts, and 3-tier **openSuite** bidirectional sync with **openLyft** (shared Turso DB, SSRF-guarded REST bridge, or offline file/deep-link handoff).

## Capabilities and Constraints

- **Core routes:** Dashboard (`/`), Food Log (`/log`), Trends & Adaptive TDEE (`/trends`), Recipes & Custom Foods (`/recipes`), and Settings (`/settings`).
- **Offline-first storage & zero network boot gate:** Primary data lives in local IndexedDB (`openCaloryDB` via Dexie v4) with an installable PWA service worker and an OPFS SQLite-WASM + Rust-WASM FTS5 food catalog worker. Sync, AI vision, and openSuite bridge calls are strictly optional and never block boot or logging.
- **Adherence-neutral telemetry:** Surplus calories/macros are shown neutrally (`--neutral-over`) without punitive red warnings or guilt mechanics.
- **openSuite integration:** Native sibling of **openLyft** sharing `weight_logs` (`source: 'openlyft'`, capability flag `opensuite_weight_source_openlyft`) and `training_days` across Tier 1 (shared Turso DB), Tier 2 (`/api/suite/bridge` REST bridge), and Tier 3 (JSON/CSV + `/?suiteImport=weight` confirmation-gated deep-link handoff), plus subtle Diary training-day badges and opt-in Training-Day macro cycling.
- **Binding scope boundaries (non-goals):**
  - **Web PWA primary:** No separate native iOS/Android rewrite planned.
  - **No workout logging engine:** Strength, routines, sets, and muscle recovery stay strictly in sibling **openLyft**; openCalory consumes `training_days` context and shares bodyweight.
  - **No subscriptions, paywalls, or punitive alerts:** Zero ads, zero mandatory accounts, zero guilt streaks.
- **Licensing & attribution constraints:** Application source code is licensed under **MIT** (`LICENSE`). Compiled built-in food catalog artifacts (`public/data/food-catalog.db.gz`) are distributed under **ODbL-1.0** (`DATA_LICENSES.md`).

## Brand Commitments

- **Name:** `openCalory` (monogram `oC`, sibling app to `openLyft` in the openSuite family).
- **Visual family:** Explicitly shares **openLyft**'s **Obsidian Precision** design system (matte `#09090b` dark / `#f6f7f9` light canvas, flat `#111216` / `#ffffff` cards with crisp `1px` hairlines, full-height `232px` docked desktop sidebar + `h-14` sticky top bar, zero 3D bevels or ambient glow blobs) while preserving openCalory's 5-color semantic nutrient palette (Cobalt calories, Coral protein, Emerald carbs, Amber fat, Violet fiber).
- **Voice:** Calm, scientific, adherence-neutral precision—clear action labels, plain-language settings, no diet hype or judgmental copy.

## Evidence on Hand

- **Live runnable web application:** Next.js 16 App Router (`src/app/`), verified by Vitest unit/component tests (`npm test`), ESLint (`npm run lint`), TypeScript (`npx tsc --noEmit`), and production build (`npm run build`).
- **Bundled offline datasets & assets:**
  - Unified 130,362-food SQLite FTS5 catalog (`public/data/food-catalog.db.gz`, `public/data/catalog-manifest.json`)
  - SQLite-WASM + Rust-WASM FTS5 ranker (`public/wasm/sqlite3.wasm`, `public/wasm/fts-ranker.wasm`)
  - PWA icons (`public/icons/icon-192.png`, `public/icons/icon-512.png`) and service worker (`public/sw.js`)
  - Live-captured product screenshots (`docs/images/`)
- **Explicit absences (do not fabricate):** No customer testimonials, user counts, press quotes, App Store/Play Store listings, or paid tiers exist.

## Product Principles

1. **Adherence-neutral telemetry:** Inform clearly without judgment—never punish surplus intake with red alarms or guilt loops.
2. **Offline-first, sub-10ms logging:** Core food search, barcode lookup, and diary writes run instantaneously on-device with zero network gate.
3. **Human-in-the-loop AI:** AI meal scanning and meal ideas are strictly optional, transparent, and editable before logging.
4. **Full user data ownership:** Local IndexedDB, self-hosted SQLite/Turso, JSON/CSV backups, and MIT source licensing guarantee zero lock-in.
5. **Seamless openSuite interoperability:** Own nutrition, micronutrients, and adaptive TDEE; exchange bodyweight and training-day context cleanly with **openLyft**.

## Accessibility & Inclusion

- **Target standard:** **WCAG 2.1 Level AA** across all core flows (documented in [ACCESSIBILITY.md](ACCESSIBILITY.md)).
- **Product-specific requirements:**
  - Pinch-to-zoom enabled (never `userScalable: false`), readable text contrast (`>= 4.5:1` body/muted text) in both dark and light themes, and never rely on color alone for nutrient status.
  - Full keyboard operability (`Tab`/`Shift+Tab`, `Escape`, `Enter`/`Space`, `⌘K`/`Ctrl+K`) with focus trapping in modals and visible `:focus-visible` rings everywhere.
  - Generous one-handed touch targets (`>= 44px` on coarse pointers), `tabular-nums` across all calorie/macro/weight readouts, and full `prefers-reduced-motion` support.
