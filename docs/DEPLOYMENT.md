# Deployment & Self-Hosting Guide

**openCalory** is **offline-first by default** — every meal log, recipe, custom food, weigh-in, and search across the bundled 130,362-food SQLite FTS5 catalog runs directly in your browser (`IndexedDB` + OPFS Web Worker) with zero mandatory accounts or backend dependencies.

Adding a server database (local SQLite or Turso) enables optional **multi-device cloud sync**, **server-proxied AI vision scanning**, **two-way Apple Health iOS Shortcuts**, and **openSuite** integration with sibling strength tracker [**openLyft**](https://github.com/NathanP278/openLyft).

---

## Hosting Matrix

| Platform | Offline PWA & 130k Catalog | Multi-Device Sync | Local SQLite Disk | AI Vision & Shortcuts | Setup Effort |
| --- | :---: | :---: | :---: | :---: | --- |
| **Vercel** (One-Click) | Yes | Yes (with Turso) | No (ephemeral `/tmp`) | Yes | ~1 min |
| **Render** (One-Click) | Yes | Yes (Turso or Paid Disk) | Optional (Starter+) | Yes | ~2 min |
| **Railway** (One-Click) | Yes | Yes (Turso or Volume) | Yes (attach `/app/data`) | Yes | ~2 min |
| **Docker Compose / GHCR** | Yes | Yes (SQLite or Turso) | Yes (`./data`) | Yes | ~2 min |
| **Local Node.js** | Yes | Yes (SQLite or Turso) | Yes (`./opencalory.db`) | Yes | ~2 min |

---

## 1. Vercel (One-Click Cloud Deploy)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNathanP278%2FopenCalory&project-name=opencalory&repository-name=opencalory)

1. Click **Deploy with Vercel** above (or import `NathanP278/openCalory` in your Vercel dashboard).
2. **Offline-only mode (fastest):** Leave all environment variables blank (or set `LOCAL_ONLY=true`) and click **Deploy**. Your instance is live immediately over HTTPS and installable as a PWA on iOS, Android, and desktop.
3. **With multi-device cloud sync (recommended):**
   - Create a free database on [Turso](https://turso.tech/) (`turso db create opencalory`) and generate an auth token (`turso db tokens create opencalory`).
   - Add these environment variables in Vercel Project Settings:
     - `TURSO_DATABASE_URL` — `libsql://<your-db>.turso.io`
     - `TURSO_AUTH_TOKEN` — your Turso read/write token
     - `SYNC_ACCESS_KEY` — a strong passphrase protecting `/api/db/sync` and `/api/ai/*` on new devices
   - Optionally add `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `USDA_API_KEY`, `SHORTCUT_API_KEY`, and `OPENSUITE_BRIDGE_KEY`.
4. Redeploy and verify under **Settings → Cloud Sync & Storage** (`Turso Cloud (libSQL)`).

> **Note on Vercel:** Serverless functions have an ephemeral filesystem, so local SQLite cannot persist across invocations. Configure `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` for persistent sync on Vercel, or host via Docker / Railway / Render to use a local SQLite disk file.

---

## 2. Render (One-Click Blueprint)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/NathanP278/openCalory)

openCalory ships with [`render.yaml`](../render.yaml) configured for Docker deployment on Render's free tier:

1. Click **Deploy to Render** above.
2. Optionally supply `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `SYNC_ACCESS_KEY`, and AI/openSuite variables during setup (or leave blank for pure offline PWA mode).
3. To use **local SQLite** instead of Turso on Render, upgrade the service to Starter+ and attach a Persistent Disk mounted at `/app/data` with `TURSO_DATABASE_URL=file:/app/data/opencalory.db`.

---

## 3. Railway (One-Click Docker Deploy)

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/template?referralCode=&url=https://github.com/NathanP278/openCalory)

openCalory ships with [`railway.json`](../railway.json) and a multi-stage [`Dockerfile`](../Dockerfile):

1. Click **Deploy on Railway** (or **New Project → Deploy from GitHub Repo → `NathanP278/openCalory`**).
2. Choose your sync storage:
   - **Local SQLite:** Attach a Railway Volume mounted at `/app/data` and set `TURSO_DATABASE_URL=file:/app/data/opencalory.db`.
   - **Turso Cloud:** Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
3. Set `SYNC_ACCESS_KEY` to protect your sync and AI endpoints on public URLs.

---

## 4. Self-Hosting with Docker Compose & GHCR

### Pre-Built Multi-Arch Image (GHCR — Fastest)

Official multi-architecture images (`linux/amd64` and `linux/arm64`) are published automatically to GitHub Container Registry on every `main` commit and release tag:

```bash
docker run -d \
  --name opencalory \
  --restart unless-stopped \
  -p 3000:3000 \
  -v ./data:/app/data \
  -e TURSO_DATABASE_URL=file:/app/data/opencalory.db \
  ghcr.io/nathanp278/opencalory:latest
```

Add `-e LOCAL_ONLY=true` for strict server-enforced Local-Only Mode.

### Build Locally with Docker Compose

```bash
git clone https://github.com/NathanP278/openCalory.git
cd openCalory
cp .env.example .env
# Edit .env to set SYNC_ACCESS_KEY (and optional Turso / AI / openSuite / Shortcut variables)
docker compose up -d --build
```

- openCalory listens on `http://localhost:3000` (override host port via `PORT` in `.env`).
- SQLite persists on the host at `./data/opencalory.db` via `./data:/app/data`.
- To update later:
  ```bash
  git pull
  docker compose up -d --build
  ```

### Running Behind HTTPS (Required for Camera Barcode Scanner & PWA)

Browsers require **HTTPS** (or `localhost`) for Service Worker installation and camera access (`html5-qrcode`). Place openCalory behind Caddy, Nginx Proxy Manager, Traefik, or Tailscale Serve:

**Caddyfile example:**
```caddyfile
calory.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

When running behind an HTTPS reverse proxy, set:
```env
OPENCALORY_PUBLIC_ORIGIN=https://calory.example.com
```
This locks Origin/Referer CSRF validation and `Secure` cookie attributes on `/api/auth/sync-session` to your canonical domain.

---

## 5. Self-Hosting with Node.js

Requires **Node.js 20+** (Node.js 22 LTS recommended).

```bash
git clone https://github.com/NathanP278/openCalory.git
cd openCalory
npm ci
cp .env.example .env.local
npm run build
npm start
```

By default, server sync persists to `./opencalory.db`.

---

## 6. Optional AI Vision & Apple Health iOS Shortcuts

### AI Vision Providers (OpenAI-Compatible)

Configure any `/chat/completions` vision endpoint (secrets stay strictly server-side):

- **OpenRouter:** `AI_BASE_URL=https://openrouter.ai/api/v1`, `AI_MODEL=google/gemini-2.5-flash`
- **OpenAI:** `AI_BASE_URL=https://api.openai.com/v1`, `AI_MODEL=gpt-4o-mini`
- **Google Gemini (OpenAI compatibility endpoint):** `AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, `AI_MODEL=gemini-2.5-flash`
- **Local Ollama / vLLM:** `AI_BASE_URL=http://localhost:11434/v1`, `AI_API_KEY=ollama`, `AI_MODEL=llama3.2-vision`

Add comma-separated `AI_FALLBACK_API_KEYS` and `AI_FALLBACK_MODELS` for automatic health-checked failover.

### Two-Way Apple Health iOS Shortcuts

Set `SHORTCUT_API_KEY` and open **Settings → Apple Health iOS Shortcut** in the app for copy-paste **Export** and **Import** personal automations prefilled with your IANA timezone:

```http
# Export today's latest manual weigh-in (excludes imported apple_health rows to prevent echo loops)
GET /api/weight/latest?tz=America/New_York
Authorization: Bearer <SHORTCUT_API_KEY>

# Import a weigh-in from Apple Health (idempotent daily upsert; accepts weight_kg or weight_lb)
POST /api/weight/import
Authorization: Bearer <SHORTCUT_API_KEY>
Content-Type: application/json

{"weight_kg": 78.8, "tz": "America/New_York"}
```

---

## 7. Connecting openSuite (openCalory + openLyft)

openCalory pairs cleanly with its sibling strength PWA, [**openLyft**](https://github.com/NathanP278/openLyft), across three progressive tiers:

| Tier | Setup | What Syncs |
| --- | --- | --- |
| **Tier 1 — Shared Turso DB** *(Recommended)* | Point both openCalory and openLyft at the **same** `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`. | Automatic bidirectional bodyweight sync (`source: "openlyft"` auto-advertised via `server_metadata`), `training_days` Diary badges, opt-in Training-Day macro cycling, and onboarding hints. |
| **Tier 2 — REST Bridge** | Separate databases: set `OPENSUITE_BRIDGE_KEY` (or reuse `SHORTCUT_API_KEY`) in openCalory; set `OPENCALORY_URL` + matching `OPENCALORY_BRIDGE_KEY` in openLyft (plus `OPENCALORY_ALLOW_PRIVATE_URL=1` for Docker/LAN/Tailscale). | Server-to-server weight and `training_days` sync over `POST /api/suite/bridge`. |
| **Tier 3 — Offline Handoff** | Zero server config required. | Merge-safe JSON/CSV weight handoff in **Settings → openSuite Link (openLyft)** and confirmation-gated deep-link weight handoff (`/?suiteImport=weight&kg=...&date=...`). |

---

## 8. Complete Environment Variable Reference

All variables are optional. See [`.env.example`](../.env.example) for a copy-ready template.

| Variable | Default | Description |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | Local SQLite (`file:./opencalory.db` or `file:/app/data/opencalory.db`) | LibSQL / Turso URL (`libsql://...`) or local SQLite file URL (`file:...`). `DATABASE_URL` also accepted. |
| `TURSO_AUTH_TOKEN` | *(unset)* | Auth token for Turso Cloud (`DATABASE_AUTH_TOKEN` also accepted). |
| `SYNC_ACCESS_KEY` | *(unset)* | Passphrase protecting `/api/db/sync` and `/api/ai/*` on public deployments. |
| `OPENCALORY_PUBLIC_ORIGIN` | *(auto-detected)* | Strict public HTTPS origin (no path or trailing slash) for reverse-proxy CSRF and `Secure` cookie checks. |
| `LOCAL_ONLY` / `NEXT_PUBLIC_LOCAL_ONLY` | `false` | Set to `true` to enforce Local-Only Mode server-wide (`403 Forbidden` on sync, AI, shortcut, and bridge routes). |
| `OPENSUITE_BRIDGE_KEY` | *(falls back to `SHORTCUT_API_KEY`)* | Shared Bearer secret authenticating `POST /api/suite/bridge` for Tier 2 openSuite REST sync. |
| `SHORTCUT_API_KEY` | *(unset)* | Bearer token enabling two-way Apple Health iOS Shortcut sync (`GET /api/weight/latest` and `POST /api/weight/import`). |
| `AI_BASE_URL` | *(unset)* | Base URL of any OpenAI-compatible `/chat/completions` vision endpoint. |
| `AI_API_KEY` | *(unset)* | Primary API key for your AI provider. |
| `AI_MODEL` | *(unset)* | Primary vision-capable model ID. |
| `AI_FALLBACK_API_KEYS` | *(unset)* | Comma-separated backup AI API keys tried in priority order. |
| `AI_FALLBACK_MODELS` | *(unset)* | Comma-separated backup AI model IDs tried in priority order. |
| `AI_CUSTOM_HEADERS` | `{}` | JSON object of extra headers forwarded to your AI provider. |
| `AI_OVERALL_TIMEOUT_MS` | `240000` | Max AI request duration in milliseconds (min `5000`). |
| `AI_INACTIVITY_TIMEOUT_MS` | `55000` | Max SSE stream inactivity gap in milliseconds (min `5000`). |
| `FOOD_CATALOG_DIR` | `./data/catalog`, `/app/data/catalog`, `./public/data` | Override directory containing custom `food-catalog.db.gz` and `catalog-manifest.json`. |
| `USDA_API_KEY` | `DEMO_KEY` | Free USDA FoodData Central key for higher live whole-food query rate limits. |
| `FATSECRET_CLIENT_ID` / `FATSECRET_CLIENT_SECRET` | *(unset)* | Opt-in live-only FatSecret OAuth2 credentials. |
| `EDAMAM_APP_ID` / `EDAMAM_APP_KEY` | *(unset)* | Opt-in live-only Edamam Food Database API credentials. |
| `NUTRITIONIX_APP_ID` / `NUTRITIONIX_APP_KEY` | *(unset)* | Opt-in live-only Nutritionix API credentials. |
| `OPENCALORY_LOG_FILE` | *(unset)* | Optional path for rotating metadata-only JSONL server diagnostics (`1 MiB × 3`). |
| `PORT` | `3000` | Host port exposed by `docker-compose.yml` and Node server. |
