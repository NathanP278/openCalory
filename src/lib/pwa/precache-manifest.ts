import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface SwPrecacheManifest {
  version: 2;
  buildId: string;
  generatedAt: string;
  routes: string[];
  coreAssets: string[];
  staticAssets: string[];
}

export const SW_APP_ROUTES: readonly string[] = [
  '/',
  '/log',
  '/trends',
  '/recipes',
  '/settings',
];

export const SW_BASE_CORE_ASSETS: readonly string[] = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/data/catalog-manifest.json',
  '/wasm/sqlite3.wasm',
  '/wasm/fts-ranker.wasm',
  '/wasm/catalog-worker.js',
];

const ALLOWED_STATIC_EXT = /\.(js|mjs|css|woff2|woff|ttf|otf|svg|png|webp|ico)$/i;
const SKIPPED_STATIC_SEGMENTS = new Set(['development', 'trace']);

function shouldIncludeStaticFile(relPosix: string): boolean {
  if (!ALLOWED_STATIC_EXT.test(relPosix)) return false;
  if (relPosix.endsWith('.map') || relPosix.includes('.hot-update.')) return false;
  if (
    relPosix.endsWith('/_buildManifest.js') ||
    relPosix.endsWith('/_ssgManifest.js') ||
    relPosix.endsWith('/_clientMiddlewareManifest.json')
  ) {
    return false;
  }
  const parts = relPosix.split('/');
  for (const part of parts) {
    if (SKIPPED_STATIC_SEGMENTS.has(part)) return false;
  }
  return true;
}

export function computeCatalogWorkerHash(rootDir: string): string | null {
  const workerPath = path.join(rootDir, 'public', 'wasm', 'catalog-worker.js');
  try {
    const bytes = fs.readFileSync(workerPath);
    return crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  } catch {
    return null;
  }
}

export function scanNextStaticAssets(rootDir: string): string[] {
  const staticRoot = path.join(rootDir, '.next', 'static');
  if (!fs.existsSync(staticRoot)) return [];

  const found: string[] = [];
  const walk = (dir: string, relPrefix: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!SKIPPED_STATIC_SEGMENTS.has(entry.name)) {
          walk(fullPath, relPosix);
        }
      } else if (entry.isFile() && shouldIncludeStaticFile(relPosix)) {
        found.push(`/_next/static/${relPosix}`);
      }
    }
  };

  walk(staticRoot, '');
  found.sort();
  return found;
}

export function readNextBuildId(rootDir: string): string | null {
  const buildIdPath = path.join(rootDir, '.next', 'BUILD_ID');
  try {
    const raw = fs.readFileSync(buildIdPath, 'utf8').trim();
    return raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}

export function readPrebuiltPrecacheManifest(rootDir: string): SwPrecacheManifest | null {
  const manifestPath = path.join(rootDir, 'public', 'sw-precache-manifest.json');
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SwPrecacheManifest>;
    if (
      parsed &&
      parsed.version === 2 &&
      typeof parsed.buildId === 'string' &&
      Array.isArray(parsed.routes) &&
      Array.isArray(parsed.coreAssets) &&
      Array.isArray(parsed.staticAssets)
    ) {
      return {
        version: 2,
        buildId: parsed.buildId,
        generatedAt:
          typeof parsed.generatedAt === 'string' ? parsed.generatedAt : new Date(0).toISOString(),
        routes: parsed.routes.filter((x): x is string => typeof x === 'string'),
        coreAssets: parsed.coreAssets.filter((x): x is string => typeof x === 'string'),
        staticAssets: parsed.staticAssets.filter((x): x is string => typeof x === 'string'),
      };
    }
  } catch {
    // No prebuilt manifest on disk yet
  }
  return null;
}

export function buildPrecacheManifest(
  rootDir: string,
  options?: { localOnly?: boolean },
): SwPrecacheManifest {
  const liveStatic = scanNextStaticAssets(rootDir);
  const prebuilt = liveStatic.length === 0 ? readPrebuiltPrecacheManifest(rootDir) : null;
  const staticAssets = liveStatic.length > 0 ? liveStatic : (prebuilt?.staticAssets ?? []);

  const workerHash = computeCatalogWorkerHash(rootDir);
  const coreAssets = [...SW_BASE_CORE_ASSETS];
  if (workerHash) {
    coreAssets.push(`/wasm/catalog-worker.js?v=${workerHash}`);
  }

  const nextBuildId = readNextBuildId(rootDir) ?? prebuilt?.buildId ?? 'dev';
  const modeTag = options?.localOnly ? 'local' : 'sync';

  const hash = crypto
    .createHash('sha256')
    .update(nextBuildId)
    .update('|')
    .update(modeTag)
    .update('|')
    .update(workerHash ?? '')
    .update('|')
    .update(SW_APP_ROUTES.join(','))
    .update('|')
    .update(coreAssets.join(','))
    .update('|')
    .update(staticAssets.join(','))
    .digest('hex')
    .slice(0, 16);

  const safePrefix = nextBuildId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'build';

  return {
    version: 2,
    buildId: `${safePrefix}-${hash}`,
    generatedAt: prebuilt?.generatedAt ?? new Date().toISOString(),
    routes: [...SW_APP_ROUTES],
    coreAssets,
    staticAssets,
  };
}
