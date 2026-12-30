<div align="center">

<img src="public/icons/icon-192.png" alt="openCalory logo" width="84" height="84" />

# openCalory

**100% free, open-source, offline-first calorie, macronutrient, and micronutrient tracking PWA.**

Zero subscriptions · Zero paywalls · Zero mandatory accounts · Full data ownership

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PWA Offline-First](https://img.shields.io/badge/PWA-Offline--First-4caf79)](#offline-first-pwa--obsidian-precision-ergonomics)

[Features](#features) · [Screenshots](#screenshots) · [One-Click Deploy](#one-click-deployment) · [Run Locally](#how-to-run-locally) · [Self-Hosting](docs/DEPLOYMENT.md) · [openSuite](#opensuite-integration-openlyft) · [Contributing](CONTRIBUTING.md)

<br />

<img src="docs/images/home-desktop.png" alt="openCalory Dashboard in Obsidian Precision Dark Mode" width="100%" />

</div>

---

## Why openCalory?

Most nutrition trackers lock barcode scanning, custom macro targets, adaptive TDEE coaching, micronutrient tracking, or data exports behind recurring subscriptions and guilt-driven diet UI. **openCalory** gives you the entire nutrition stack for free under the **MIT License**:

- **Instant & Offline-First:** Boots directly from local IndexedDB (`openCaloryDB`) alongside a built-in **130,362-food SQLite FTS5 + Rust-WASM catalog** running on-device in an OPFS Web Worker—sub-10ms food and barcode search even with zero signal.
- **Adherence-Neutral Telemetry:** Calm, scientific dashboards with 240° calorie progress, macro/micronutrient targets, weight EMA smoothing, and rolling 21-day observed TDEE—surplus intake stays neutral without punitive red alerts.
- **Human-in-the-Loop AI (100% Optional):** Plug in any OpenAI-compatible vision API (OpenRouter, OpenAI, Gemini, or local Ollama) for streaming meal photo scans, nutrition label OCR, and macro-fitting meal ideas—always editable before logging.
- **Self-Hostable & openSuite-Ready:** Run purely in-browser forever, deploy on Vercel, Render, Railway, or Docker with local SQLite or Turso Cloud sync, and connect seamlessly with sibling strength tracker [**openLyft**](https://github.com/NathanP278/openLyft).

---

## Screenshots

### Trends, Weight EMA & Observed Adaptive TDEE
*Smoothed body-weight EMA trend, rolling 21-day observed expenditure, weekly adaptive target check-ins, weekly calorie bank, and daily macro split.*

<img src="docs/images/trends-desktop.png" alt="openCalory Trends with Weekly Check-In, Weight EMA, and Observed TDEE" width="100%" />

### Food Log & Daily Macro Breakdown
*Chronological Timeline or grouped Meal Slots (`Breakfast`, `Lunch`, `Dinner`, `Snack`), multi-select bulk actions, Copy Yesterday / Copy From Date, and live daily macro progress.*

<img src="docs/images/log-desktop.png" alt="openCalory Food Log with daily macro breakdown and meal timeline" width="100%" />

### Daylight Light Mode Parity & Recipes Library

| Daylight Light Mode Parity | Custom Recipes, Cooked Yield & Custom Foods |
| :---: | :---: |
| <img src="docs/images/home-light-desktop.png" alt="openCalory Dashboard in Obsidian Precision Light Mode" width="100%" /> | <img src="docs/images/recipes-desktop.png" alt="openCalory Custom Recipes and Cooked Yield Manager" width="100%" /> |

### Goals Calculator, Weekly Cycling & Self-Hosting Controls

<img src="docs/images/settings-desktop.png" alt="openCalory Settings, Mifflin-St Jeor Goals Calculator, Cloud Sync, and openSuite configuration" width="100%" />

### Built for One-Handed Mobile Logging

| Dashboard | Food Log | Trends & Check-In |
| :---: | :---: | :---: |
| <img src="docs/images/mobile-home.png" alt="openCalory Mobile Dashboard" width="260" /> | <img src="docs/images/mobile-log.png" alt="openCalory Mobile Food Log" width="260" /> | <img src="docs/images/mobile-trends.png" alt="openCalory Mobile Trends and Weekly Check-In" width="260" /> |

---

## Features

### Daily Nutrition & Adherence-Neutral Telemetry
- **Daily & 7-Day Hero Cockpit:** Interactive 240° calorie progress arc (`Consumed` / `Remaining` toggle), Protein/Fat/Carbs/Fiber progress bars, 7-day stacked macro chart, 30-day logging consistency heatmap, and adherence-neutral surplus display.
- **Micronutrient Targets & Contributor Drill-Down:** Track 12 Adult RDAs + 4 extended reference bounds across Today and 7-Day averages, and tap any micronutrient to inspect top contributing foods.
- **Flexible Diary & Units:** Switch seamlessly between **Timeline** and grouped **Meals** views on Home and Food Log, bulk-select entries to copy/delete/convert to a recipe, and toggle **Metric** (`kg`/`cm`) or **Imperial** (`lb`/`ft·in`) units anywhere.
- **Guided Onboarding & Weekly Cycling:** Animated 5-step guided setup wizard, Mifflin-St Jeor calculator or custom overrides, Mon–Sun weekly calorie cycling presets, and opt-in automatic **Training-Day macro targets** driven by `openLyft`.

### 130,362-Food Offline SQLite FTS5 + Rust-WASM Catalog
- **Sub-10ms On-Device Search:** Ships with **130,362 deeply deduplicated foods** compiled from USDA Foundation, SR Legacy, FNDDS & Branded, Health Canada CNF, 24-country Open Food Facts branded products, and curated international cuisine packs compressed into `20.17 MiB` (`public/data/food-catalog.db.gz`), powered by SQLite-WASM + a **Rust-WASM FTS5 ranker** (`public/wasm/fts-ranker.wasm`) in an OPFS Web Worker with transparent server and JS fallback.
- **Household Serving Units & Barcode Scanner:** Natural serving portions (`pc`, `cup`, `slice`, `pack`, `g`, `ml`), zero-loss barcode aliasing (`food_barcode_aliases`), live camera barcode scanning (`html5-qrcode`), and custom barcode product creation.
- **Live External Fallback & Custom Importer:** Optional live search proxies for **USDA FoodData Central** and **Open Food Facts**, opt-in live-only providers (**FatSecret**, **Edamam**, **Nutritionix**), plus an in-app `.csv` / `.json` nutrition table importer.
- **Custom Foods & Recipe Builder:** Build multi-ingredient recipes with raw-to-cooked yield overrides, portion pickers, and pinned frequent foods.

### Optional Human-in-the-Loop AI Vision & Meal Assistant
- **Streaming Meal Photo & Text Scan:** Real-time SSE progress (`connecting` → `analyzing` → live chunks + cancel) that breaks meals into editable ingredients so you can adjust gram weights or swap items against verified catalog entries before logging.
- **Nutrition Label OCR & Meal Ideas:** Scan packaged nutrition facts labels into custom foods, or generate macro-fitting meal ideas tailored to your remaining daily macros, dietary preferences, and allergies.
- **Provider-Agnostic Failover:** Works with any OpenAI-compatible `/chat/completions` endpoint (OpenRouter, OpenAI, Gemini OpenAI-compat, local Ollama/vLLM) with automatic multi-key and multi-model health failover.

### Trends, Weight EMA & Adaptive TDEE
- **Smoothed Weight & Observed Expenditure:** Exponential Moving Average (EMA) body-weight trend smoothing, rolling 21-day observed TDEE calculation, weekly calorie bank, protein-per-kg density, and fiber-per-1,000-kcal telemetry.
- **Weekly Adaptive Check-Ins:** Non-intrusive target adjustment proposals based on your actual intake and smoothed weight rate, preserving weekly calorie cycling schedules with one-click Accept or Dismiss (plus instant Undo).

### Offline-First PWA & Obsidian Precision Ergonomics
- **Obsidian Precision Design System:** Clean matte dark (`#09090b`) and daylight light (`#f6f7f9`) surfaces, docked `232px` desktop navigation rail, sticky `h-14` top utility bar, floating `rounded-2xl` mobile capsule dock, and crisp `tabular-nums` alignment (see [DESIGN.md](DESIGN.md)).
- **Keyboard, Undo & Accessibility:** WCAG 2.1 Level AA target, `⌘K` / `Ctrl+K` Command Palette with instant staple food search, `UndoToast` (`Ctrl/⌘+Z`) on destructive actions, pinch-to-zoom enabled, and full `prefers-reduced-motion` support.
- **Local-Only Privacy Mode:** Toggle strict on-device mode per browser in Settings or enforce server-wide via `LOCAL_ONLY=true` (returning HTTP `403` on sync, AI, and shortcut routes).

### Import, Export, Sync & Apple Health Shortcuts
- **Hybrid IndexedDB + SQLite/Turso Sync:** Instant offline IndexedDB writes paired with optional local SQLite (`opencalory.db`) or [Turso Cloud](https://turso.tech) libSQL sync, 90-day tombstone deletion tracking, and optional `SYNC_ACCESS_KEY` passphrase lock.
- **Two-Way Apple Health iOS Shortcuts:** Authenticated `GET /api/weight/latest` and `POST /api/weight/import` endpoints with echo-loop prevention and copy-paste iOS Personal Automation guides in Settings.
- **Full Data Portability:** Export/import versioned JSON backups (`opencalory-backup.json`) in Merge or Replace mode, and formula-safe CSV nutrition exports anytime.

---

## One-Click Deployment

openCalory runs **100% offline-first out of the box** on any host with zero required environment variables. Add optional **Turso**, **AI vision**, or **openSuite** credentials anytime to unlock cloud sync, AI scanning, and cross-app sync with `openLyft`.

| Platform | Deploy | Notes |
| --- | --- | --- |
| **Vercel** | [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNathanP278%2FopenCalory&project-name=opencalory&repository-name=opencalory) | Instant HTTPS PWA. Add `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` for multi-device sync (serverless; ephemeral `/tmp` without Turso). |
| **Render** | [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/NathanP278/openCalory) | Uses [`render.yaml`](render.yaml) + `Dockerfile` on Render's free tier. Supports Turso sync or persistent disk (`/app/data`). |
| **Railway** | [![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/template?referralCode=&url=https://github.com/NathanP278/openCalory) | Uses [`railway.json`](railway.json) + `Dockerfile`. Attach a Volume at `/app/data` for local SQLite or connect Turso Cloud. |
| **Docker Compose** | `docker compose up -d --build` | Recommended self-hosted setup with persistent `./data/opencalory.db` SQLite volume (or pre-built GHCR multi-arch image). |

> See the complete **[Deployment & Self-Hosting Guide](docs/DEPLOYMENT.md)** for Caddy/Nginx HTTPS reverse proxies, GHCR multi-arch images, Turso Cloud setup, AI vision providers, Apple Health Shortcuts, and openSuite configuration.

---

## How to Run Locally

### Prerequisites
- **Node.js 20+** (Node.js 22 LTS recommended) and **npm**
- **Git** (or **Docker** for containerized self-hosting)

### 1. Local Development

```bash
git clone https://github.com/NathanP278/openCalory.git
cd openCalory
npm install
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser. No `.env` file or database setup is required—everything runs locally in IndexedDB with the bundled 130,362-food offline catalog immediately.

### 2. Production Build (Node.js)

```bash
npm ci
npm run build
npm start
```

### 3. Self-Host with Docker Compose (or Pre-Built GHCR Image)

```bash
git clone https://github.com/NathanP278/openCalory.git
cd openCalory
cp .env.example .env
# Optional: edit .env to configure SYNC_ACCESS_KEY, Turso, AI_*, OPENSUITE_BRIDGE_KEY, or PORT
docker compose up -d --build
```

Or run the official multi-architecture GHCR image (`linux/amd64` and `linux/arm64`) directly:

```bash
docker run -d \
  --name opencalory \
  --restart unless-stopped \
  -p 3000:3000 \
  -v ./data:/app/data \
  -e TURSO_DATABASE_URL=file:/app/data/opencalory.db \
  ghcr.io/nathanp278/opencalory:latest
```

### 4. Installing as a Mobile / Desktop PWA

Once hosted over **HTTPS** (or `localhost`):
- **iOS (Safari):** Tap **Share → Add to Home Screen**.
- **Android (Chrome / Brave):** Tap **Menu → Install app** (or the install banner).
- **Desktop (Chrome / Edge):** Click the **Install** icon in the address bar.

---

## Configuration (Environment Variables)

All environment variables are **optional**. Copy [`.env.example`](.env.example) to `.env.local` (Node.js) or `.env` (Docker) to enable cloud sync, passphrase protection, AI scanning, Apple Health shortcuts, or openSuite integration:

| Variable | Description |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso `libsql://...` URL or local SQLite file path (e.g. `file:/app/data/opencalory.db`). `DATABASE_URL` is also supported. |
| `TURSO_AUTH_TOKEN` | Auth token for Turso Cloud (`DATABASE_AUTH_TOKEN` also supported). |
| `SYNC_ACCESS_KEY` | Optional passphrase protecting `/api/db/sync` and `/api/ai/*` via HMAC-SHA256 `HttpOnly` cookie or Bearer token. |
| `OPENCALORY_PUBLIC_ORIGIN` | Canonical HTTPS origin (e.g. `https://calory.example.com`) for strict Origin/Referer checks and `Secure` cookies behind reverse proxies. |
| `LOCAL_ONLY` / `NEXT_PUBLIC_LOCAL_ONLY` | Set to `true` to disable sync, AI, and shortcut routes server-wide (`403 Forbidden`) and lock pure on-device mode. |
| `OPENSUITE_BRIDGE_KEY` | Shared secret authenticating Tier 2 openSuite REST bridge requests (`POST /api/suite/bridge`); falls back to `SHORTCUT_API_KEY` if unset. |
| `SHORTCUT_API_KEY` | Bearer token enabling two-way Apple Health iOS Shortcut sync (`GET /api/weight/latest` & `POST /api/weight/import`). |
| `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL` | Any OpenAI-compatible vision endpoint (OpenRouter, OpenAI, Gemini OpenAI-compat, Ollama) for Meal Scan, Label OCR, and Meal Ideas. |
| `AI_FALLBACK_API_KEYS` / `AI_FALLBACK_MODELS` | Comma-separated backup keys and models tried automatically after a fast parallel health probe. |
| `AI_CUSTOM_HEADERS` | Optional JSON object of extra headers sent to your AI provider. |
| `AI_OVERALL_TIMEOUT_MS` / `AI_INACTIVITY_TIMEOUT_MS` | Optional timeout overrides in ms (defaults: `240000` overall / `55000` stream inactivity). |
| `USDA_API_KEY` | Optional free [USDA FoodData Central](https://fdc.nal.usda.gov/api-key-signup.html) key (defaults to `DEMO_KEY`). |
| `FATSECRET_*` / `EDAMAM_*` / `NUTRITIONIX_*` | Strictly opt-in live-only external nutrition provider credentials. |
| `FOOD_CATALOG_DIR` | Optional override directory containing a custom `food-catalog.db.gz` and `catalog-manifest.json`. |
| `OPENCALORY_LOG_FILE` | Optional file path for rotating metadata-only JSONL server diagnostics (`1 MiB × 3`). Zero file I/O when unset. |

---

## MCP Server (AI Assistants)

[`mcp/`](mcp/README.md) is a small [Model Context Protocol](https://modelcontextprotocol.io) server that lets Claude, Cursor or another MCP client read and write your synced tracker: day summaries, food search and logging, weigh-ins and goals. It needs server sync (Turso or local SQLite). See [mcp/README.md](mcp/README.md).

---

## openSuite Integration (`openLyft`)

openCalory stays focused on nutrition, micronutrients, and adaptive TDEE, while strength, hypertrophy, and muscle recovery live in its sibling open-source PWA, [**openLyft**](https://github.com/NathanP278/openLyft). They integrate seamlessly across three optional tiers:

1. **Tier 1 — Shared Turso Database *(Recommended)*:** Point both apps at the same `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`. openCalory automatically advertises `opensuite_weight_source_openlyft = '1'` in `server_metadata`, syncs `weight_logs` bidirectionally, and reads `training_days` to power opt-in Training-Day macro cycling.
2. **Tier 2 — SSRF-Guarded REST Bridge:** Connect separate databases by setting `OPENSUITE_BRIDGE_KEY` (or `SHORTCUT_API_KEY`) in openCalory and pointing `openLyft`'s `OPENCALORY_URL` + `OPENCALORY_BRIDGE_KEY` at `POST /api/suite/bridge`.
3. **Tier 3 — Offline Handoff:** Zero-server JSON/CSV weight import/export in **Settings → openSuite Link (openLyft)** plus confirmation-gated deep-link weight handoff (`/?suiteImport=weight&kg=...&date=...`).

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#7-connecting-opensuite-opencalory--openlyft) for step-by-step setup instructions.

---

## Tech Stack & Scripts

- **Framework:** Next.js 16 (App Router, Turbopack) & React 19
- **Language:** TypeScript 5 (strict) + Rust (`wasm32-unknown-unknown` FTS5 ranker & native dedup CLI)
- **Styling & UI:** Tailwind CSS v4, `@base-ui/react`, Lucide Icons, Motion (**Obsidian Precision** — see [DESIGN.md](DESIGN.md))
- **Local-First Storage & Search:** Dexie v4 (IndexedDB), OPFS SQLite-WASM (`@sqlite.org/sqlite-wasm`), Rust-WASM ranker, Zustand, Zod v4
- **Optional Sync Backend:** `@libsql/client` (local SQLite or Turso Cloud)
- **Testing:** Vitest, Testing Library, fast-check, fake-indexeddb

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server (`http://localhost:3000`, auto-bundles OPFS worker) |
| `npm run build` | Build the optimized production bundle and verify WASM & worker assets |
| `npm start` | Start the production Next.js server |
| `npm run lint` | Run ESLint across the codebase |
| `npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm run typecheck:strict` | Run strict-indexing typecheck (`noUncheckedIndexedAccess`) across all production `src/**` |
| `npm run check:licenses` | Audit all production dependency licenses against the permissive allowlist |
| `npm test` | Run the full Vitest unit, component, migration, and property-based test suite |
| `npm run test:e2e` | Run Playwright E2E suite across desktop & mobile viewports (install `@playwright/test` first) |
| `npm run test:watch` | Run Vitest in interactive watch mode |
| `npm run food-db:build` | Rebuild the built-in 130,362-food SQLite FTS5 catalog (`public/data/food-catalog.db.gz`) |
| `npm run rust:fts-ranker` | Rebuild `public/wasm/fts-ranker.wasm` from `tools/fts-ranker` (optional; prebuilt binary committed) |

---

## Documentation & Community

- [Deployment & Self-Hosting Guide](docs/DEPLOYMENT.md) — Vercel, Render, Railway, Docker Compose, GHCR, HTTPS, Turso, AI, Apple Health, and openSuite
- [System Architecture](docs/ARCHITECTURE.md) — Static shell, Dexie v4, OPFS SQLite-WASM, SW v8, and ACID sync diagram
- [STRIDE Threat Model](docs/THREAT_MODEL.md) — Single-owner self-hosted threat analysis and mitigations
- [Operations & Incident Runbooks](docs/RUNBOOKS.md) — SW kill-switch, key rotation, IndexedDB recovery, and SQLite/Turso backup/restore drills
- [Changelog](CHANGELOG.md) — Release history
- [Design System](DESIGN.md) — Obsidian Precision tokens, typography, nutrition palette, and component architecture
- [Product Principles](PRODUCT.md) — Product scope, adherence neutrality, and openSuite boundaries
- [Contributing Guide](CONTRIBUTING.md) — Local dev workflow, core principles, and verification checklist
- [Code of Conduct](CODE_OF_CONDUCT.md) — Community standards
- [Security Policy](SECURITY.md) — Private vulnerability reporting and access-control architecture
- [Accessibility Statement](ACCESSIBILITY.md) — WCAG 2.1 Level AA commitments
- [Third-Party Notices](NOTICE) & [Food Data Licenses](DATA_LICENSES.md) — Upstream nutrition dataset attributions and ODbL-1.0 notices

---

## License & Attribution

- **Source Code:** Licensed under the **[MIT License](LICENSE)**.
- **Built-In Food Catalog:** The compiled food catalog artifacts (`public/data/food-catalog.db.gz`) combine open nutrition datasets (USDA FoodData Central, Health Canada CNF, Open Food Facts, OpenNutrition, and curated packs) and are distributed under the **Open Database License (`ODbL-1.0`)**. See [DATA_LICENSES.md](DATA_LICENSES.md) for full attributions and commercial API policies.
