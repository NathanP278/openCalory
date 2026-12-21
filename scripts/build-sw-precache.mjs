import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SW_APP_ROUTES = ['/', '/log', '/trends', '/recipes', '/settings'];
const SW_BASE_CORE_ASSETS = [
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

function shouldIncludeStaticFile(relPosix) {
  if (!ALLOWED_STATIC_EXT.test(relPosix)) return false;
  if (relPosix.endsWith('.map') || relPosix.includes('.hot-update.')) return false;
  if (
    relPosix.endsWith('/_buildManifest.js') ||
    relPosix.endsWith('/_ssgManifest.js') ||
    relPosix.endsWith('/_clientMiddlewareManifest.json')
  ) {
    return false;
  }
  for (const part of relPosix.split('/')) {
    if (SKIPPED_STATIC_SEGMENTS.has(part)) return false;
  }
  return true;
}

function scanNextStaticAssets(rootDir) {
  const staticRoot = path.join(rootDir, '.next', 'static');
  if (!fs.existsSync(staticRoot)) return [];
  const found = [];
  const walk = (dir, relPrefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!SKIPPED_STATIC_SEGMENTS.has(entry.name)) walk(fullPath, relPosix);
      } else if (entry.isFile() && shouldIncludeStaticFile(relPosix)) {
        found.push(`/_next/static/${relPosix}`);
      }
    }
  };
  walk(staticRoot, '');
  found.sort();
  return found;
}

function main() {
  const rootDir = process.cwd();
  const staticAssets = scanNextStaticAssets(rootDir);

  let workerHash = null;
  try {
    const bytes = fs.readFileSync(path.join(rootDir, 'public', 'wasm', 'catalog-worker.js'));
    workerHash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  } catch {
    workerHash = null;
  }

  const coreAssets = [...SW_BASE_CORE_ASSETS];
  if (workerHash) {
    coreAssets.push(`/wasm/catalog-worker.js?v=${workerHash}`);
  }

  let nextBuildId = 'dev';
  try {
    const raw = fs.readFileSync(path.join(rootDir, '.next', 'BUILD_ID'), 'utf8').trim();
    if (raw) nextBuildId = raw;
  } catch {
    // fallback
  }

  const hash = crypto
    .createHash('sha256')
    .update(nextBuildId)
    .update('|sync|')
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
  const manifest = {
    version: 2,
    buildId: `${safePrefix}-${hash}`,
    generatedAt: new Date().toISOString(),
    routes: SW_APP_ROUTES,
    coreAssets,
    staticAssets,
  };

  const outPath = path.join(rootDir, 'public', 'sw-precache-manifest.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(
    `[sw-precache] wrote public/sw-precache-manifest.json (buildId=${manifest.buildId}, routes=${manifest.routes.length}, core=${manifest.coreAssets.length}, static=${manifest.staticAssets.length})`,
  );
}

main();
