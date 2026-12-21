// openCalory Resilient Offline-First PWA Service Worker v7
// Zero-dependency, Next.js 16 Turbopack compatible, OPFS-safe, Lie-Fi & Captive-Portal hardened
const SHELL_CACHE = 'opencalory-shell-v7';
const RSC_CACHE = 'opencalory-rsc-v7';
const WASM_CACHE = 'opencalory-wasm-v7';
const ACTIVE_CACHES = [SHELL_CACHE, RSC_CACHE, WASM_CACHE];

const MANIFEST_URL = '/sw-manifest.json';
const FALLBACK_MANIFEST_URL = '/sw-precache-manifest.json';
const META_KEY_PATH = '/__opencalory_offline_meta';

const NAV_NETWORK_TIMEOUT_MS = 1000;
const RSC_NETWORK_TIMEOUT_MS = 1000;
const MANIFEST_TIMEOUT_MS = 3000;
const WARM_CONCURRENCY = 6;

const PRECACHE_ROUTES = [
  '/',
  '/log',
  '/trends',
  '/recipes',
  '/settings',
];

const CORE_ASSETS = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/data/catalog-manifest.json',
  '/wasm/sqlite3.wasm',
  '/wasm/fts-ranker.wasm',
  '/wasm/catalog-worker.js',
];

let activeWarmPromise = null;

function toAbsoluteUrl(pathOrUrl) {
  try {
    return new URL(pathOrUrl, self.location.origin).href;
  } catch {
    return pathOrUrl;
  }
}

function normalizePathname(pathname) {
  if (!pathname || pathname === '/') return '/';
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function isBrowserOffline() {
  return typeof self.navigator !== 'undefined' && self.navigator.onLine === false;
}

function isWasmOrWorkerAsset(pathname, request) {
  return (
    pathname.endsWith('.wasm') ||
    pathname === '/wasm/catalog-worker.js' ||
    (request && request.destination === 'worker')
  );
}

function isValidHtmlResponse(res) {
  if (!res || res.status !== 200 || res.type === 'opaqueredirect') return false;
  const contentType = res.headers && res.headers.get ? res.headers.get('content-type') : null;
  if (!contentType) return true;
  return contentType.toLowerCase().includes('text/html');
}

function isValidRscResponse(res) {
  if (!res || res.status !== 200 || res.type === 'opaqueredirect') return false;
  const contentType = res.headers && res.headers.get ? res.headers.get('content-type') : null;
  if (!contentType) return false;
  return contentType.toLowerCase().includes('text/x-component');
}

function isValidAssetResponse(res, pathname) {
  if (!res || res.status !== 200 || res.type === 'opaqueredirect') return false;
  const contentType = res.headers && res.headers.get ? res.headers.get('content-type') : null;
  if (!contentType) return true;
  const ct = contentType.toLowerCase();
  if (
    /\.(js|mjs|css|json|webmanifest|woff2?|ttf|otf|png|webp|svg|ico|wasm)$/i.test(pathname) &&
    ct.includes('text/html')
  ) {
    return false;
  }
  return true;
}

function buildRscCacheKey(url, request) {
  const params = new URLSearchParams();
  params.set('p', normalizePathname(url.pathname));

  const searchEntries = [];
  url.searchParams.forEach((value, key) => {
    if (key !== '_rsc') searchEntries.push([key, value]);
  });
  searchEntries.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  if (searchEntries.length > 0) {
    params.set('q', searchEntries.map(([k, v]) => `${k}=${v}`).join('&'));
  }

  const headers = request && request.headers;
  if (headers && typeof headers.get === 'function') {
    const stateTree = headers.get('Next-Router-State-Tree');
    const prefetch = headers.get('Next-Router-Prefetch');
    const segPrefetch = headers.get('Next-Router-Segment-Prefetch');
    if (stateTree) params.set('t', stateTree);
    if (prefetch) params.set('pf', prefetch);
    if (segPrefetch) params.set('sp', segPrefetch);
  }

  return `${self.location.origin}/__opencalory_rsc?${params.toString()}`;
}

function extractStaticUrlsFromText(text) {
  if (!text || typeof text !== 'string') return [];
  const found = new Set();
  const re = /\/_next\/static\/[A-Za-z0-9._~/%+-]+/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    let candidate = match[0];
    candidate = candidate.replace(/[\\),;'"`]+$/, '');
    if (
      candidate.length > '/_next/static/'.length &&
      !candidate.endsWith('.map') &&
      !candidate.includes('.hot-update.')
    ) {
      found.add(candidate);
    }
  }
  return Array.from(found);
}

function fetchWithTimeout(input, init, timeoutMs) {
  if (!timeoutMs || timeoutMs <= 0) {
    return init ? fetch(input, init) : fetch(input);
  }
  let timerId = null;
  const isStringInput = typeof input === 'string';
  const controller =
    isStringInput && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const fetchInit = controller
    ? Object.assign({}, init || {}, { signal: controller.signal })
    : init;

  const networkPromise = (fetchInit ? fetch(input, fetchInit) : fetch(input)).finally(() => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  });

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      if (controller) {
        try {
          controller.abort();
        } catch {
          // ignore abort errors
        }
      }
      reject(new Error('Network timeout'));
    }, timeoutMs);
  });

  return Promise.race([networkPromise, timeoutPromise]);
}

async function runBoundedPool(items, concurrency, worker) {
  if (!items.length) return;
  let index = 0;
  const count = Math.min(concurrency, items.length);
  const runners = [];
  for (let i = 0; i < count; i += 1) {
    runners.push(
      (async () => {
        while (index < items.length) {
          const current = items[index++];
          await worker(current);
        }
      })()
    );
  }
  await Promise.all(runners);
}

async function fetchLiveManifest() {
  const tryUrl = async (path) => {
    try {
      const res = await fetchWithTimeout(
        toAbsoluteUrl(path),
        { cache: 'no-store', credentials: 'same-origin' },
        MANIFEST_TIMEOUT_MS
      );
      if (!res || res.status !== 200) return null;
      const data = await res.json();
      if (data && Array.isArray(data.routes)) return data;
    } catch {
      return null;
    }
    return null;
  };

  const primary = await tryUrl(MANIFEST_URL);
  if (primary && Array.isArray(primary.staticAssets) && primary.staticAssets.length > 0) {
    return primary;
  }

  const fallback = await tryUrl(FALLBACK_MANIFEST_URL);
  if (primary && fallback && Array.isArray(fallback.staticAssets) && fallback.staticAssets.length > 0) {
    return Object.assign({}, primary, {
      staticAssets: fallback.staticAssets,
    });
  }

  return primary || fallback || {
    version: 2,
    buildId: null,
    routes: PRECACHE_ROUTES.slice(),
    coreAssets: CORE_ASSETS.slice(),
    staticAssets: [],
  };
}

async function readStoredMeta(shellCache) {
  try {
    const res = await shellCache.match(toAbsoluteUrl(META_KEY_PATH));
    if (!res) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function cacheStaticAssetAndSubresources(shellCache, assetPath, queuedSet, pendingCssFonts) {
  const absUrl = toAbsoluteUrl(assetPath);
  const existing = await shellCache.match(absUrl);
  if (existing) {
    if (assetPath.endsWith('.css') && pendingCssFonts) {
      try {
        const cssText = await existing.clone().text();
        for (const nested of extractStaticUrlsFromText(cssText)) {
          if (!queuedSet.has(nested)) {
            queuedSet.add(nested);
            pendingCssFonts.push(nested);
          }
        }
      } catch {
        // ignore CSS parse errors
      }
    }
    return true;
  }

  try {
    const res = await fetch(absUrl, { credentials: 'same-origin' });
    if (!isValidAssetResponse(res, assetPath)) return false;
    const toStore = res.clone();
    await shellCache.put(absUrl, toStore).catch(() => undefined);

    if (assetPath.endsWith('.css') && pendingCssFonts) {
      try {
        const cssText = await res.text();
        for (const nested of extractStaticUrlsFromText(cssText)) {
          if (!queuedSet.has(nested)) {
            queuedSet.add(nested);
            pendingCssFonts.push(nested);
          }
        }
      } catch {
        // ignore CSS parse errors
      }
    }
    return true;
  } catch {
    return false;
  }
}

async function discoverAndCacheFromHtml(shellCache, htmlText) {
  const urls = extractStaticUrlsFromText(htmlText);
  if (!urls.length) return;
  const queued = new Set(urls);
  const extraFonts = [];
  await runBoundedPool(urls, WARM_CONCURRENCY, (assetPath) =>
    cacheStaticAssetAndSubresources(shellCache, assetPath, queued, extraFonts)
  );
  if (extraFonts.length > 0) {
    await runBoundedPool(extraFonts, WARM_CONCURRENCY, (fontPath) =>
      cacheStaticAssetAndSubresources(shellCache, fontPath, queued, null)
    );
  }
}

async function computeOfflineStatus() {
  const [shellCache, wasmCache] = await Promise.all([
    caches.open(SHELL_CACHE),
    caches.open(WASM_CACHE),
  ]);
  const meta = await readStoredMeta(shellCache);
  const routes = Array.isArray(meta && meta.routes) && meta.routes.length > 0
    ? meta.routes
    : PRECACHE_ROUTES;
  const coreAssets = Array.isArray(meta && meta.coreAssets) && meta.coreAssets.length > 0
    ? meta.coreAssets
    : CORE_ASSETS;
  const staticAssets = Array.isArray(meta && meta.staticAssets) ? meta.staticAssets : [];

  let cachedRoutes = 0;
  const missingRoutes = [];
  for (const route of routes) {
    const key = toAbsoluteUrl(normalizePathname(route));
    const hit = await shellCache.match(key);
    if (hit) cachedRoutes += 1;
    else missingRoutes.push(route);
  }

  let cachedCore = 0;
  const missingAssets = [];
  for (const asset of coreAssets) {
    const abs = toAbsoluteUrl(asset);
    const parsedPath = new URL(abs).pathname;
    const targetCache = isWasmOrWorkerAsset(parsedPath, null) ? wasmCache : shellCache;
    const hit = (await targetCache.match(abs)) || (await shellCache.match(abs));
    if (hit) cachedCore += 1;
    else missingAssets.push(asset);
  }

  let cachedStatic = 0;
  for (const asset of staticAssets) {
    const hit = await shellCache.match(toAbsoluteUrl(asset));
    if (hit) cachedStatic += 1;
    else missingAssets.push(asset);
  }

  const totalAssets = coreAssets.length + staticAssets.length;
  const cachedAssets = cachedCore + cachedStatic;

  return {
    ready: routes.length > 0 && cachedRoutes === routes.length && missingAssets.length === 0,
    buildId: (meta && meta.buildId) || null,
    cachedAt: (meta && meta.cachedAt) || null,
    totalRoutes: routes.length,
    cachedRoutes,
    missingRoutes,
    totalAssets,
    cachedAssets,
    missingAssetsCount: missingAssets.length,
    staticAssetsCount: staticAssets.length,
  };
}

async function broadcastOfflineStatus(status) {
  if (!self.clients || typeof self.clients.matchAll !== 'function') return;
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if (client && typeof client.postMessage === 'function') {
        client.postMessage({ type: 'OFFLINE_CACHE_STATUS', status });
      }
    }
  } catch {
    // ignore broadcast failures
  }
}

async function warmOfflineCache(options) {
  const force = Boolean(options && options.force);
  if (activeWarmPromise && !force) {
    return activeWarmPromise;
  }

  const run = (async () => {
    const [shellCache, wasmCache] = await Promise.all([
      caches.open(SHELL_CACHE),
      caches.open(WASM_CACHE),
    ]);

    if (isBrowserOffline()) {
      return computeOfflineStatus();
    }

    const prevMeta = await readStoredMeta(shellCache);
    const manifest = await fetchLiveManifest();
    const routes = Array.isArray(manifest.routes) && manifest.routes.length > 0
      ? manifest.routes
      : PRECACHE_ROUTES.slice();
    const coreAssets = Array.isArray(manifest.coreAssets) && manifest.coreAssets.length > 0
      ? manifest.coreAssets
      : CORE_ASSETS.slice();
    const staticSet = new Set(Array.isArray(manifest.staticAssets) ? manifest.staticAssets : []);

    const isNewBuild = Boolean(
      manifest.buildId && prevMeta && prevMeta.buildId && prevMeta.buildId !== manifest.buildId
    );
    const mustRefreshRoutes = force || isNewBuild || !prevMeta;

    // 1. Stage route HTML shells in memory first & discover static chunks (true atomic build swap:
    //    never overwrite working cached HTML on a new build until all new static chunks are cached!)
    let allRoutesOk = true;
    const pendingRoutes = new Map();
    await runBoundedPool(routes, 4, async (route) => {
      const normalized = normalizePathname(route);
      const absUrl = toAbsoluteUrl(normalized);
      const existing = await shellCache.match(absUrl);
      if (!mustRefreshRoutes && existing) {
        if (staticSet.size === 0) {
          try {
            const html = await existing.clone().text();
            for (const u of extractStaticUrlsFromText(html)) staticSet.add(u);
          } catch {
            // ignore
          }
        }
        return;
      }
      try {
        const res = await fetch(absUrl, { cache: 'no-store', credentials: 'same-origin' });
        if (!isValidHtmlResponse(res)) {
          allRoutesOk = false;
          return;
        }
        pendingRoutes.set(absUrl, { response: res.clone(), hadExisting: Boolean(existing) });
        try {
          const html = await res.text();
          for (const u of extractStaticUrlsFromText(html)) staticSet.add(u);
        } catch {
          // ignore HTML scan errors
        }
      } catch {
        allRoutesOk = false;
      }
    });

    // 2. Cache core assets (manifest, icons, catalog-manifest, SQLite/FTS WASM, catalog-worker.js)
    await runBoundedPool(coreAssets, WARM_CONCURRENCY, async (asset) => {
      const absUrl = toAbsoluteUrl(asset);
      const parsedPath = new URL(absUrl).pathname;
      const targetCache = isWasmOrWorkerAsset(parsedPath, null) ? wasmCache : shellCache;
      if (!force && !isNewBuild) {
        const existing = await targetCache.match(absUrl);
        if (existing) return;
      }
      try {
        const res = await fetch(absUrl, { credentials: 'same-origin' });
        if (isValidAssetResponse(res, parsedPath)) {
          await targetCache.put(absUrl, res.clone()).catch(() => undefined);
        }
      } catch {
        // non-fatal, reported in computeOfflineStatus()
      }
    });

    // 3. Cache all Next.js static bundles (JS, CSS, WOFF2 fonts) + CSS-referenced fonts BEFORE committing new HTML
    const staticQueue = Array.from(staticSet);
    const cssDiscoveredFonts = [];
    let allStaticOk = true;
    await runBoundedPool(staticQueue, WARM_CONCURRENCY, async (assetPath) => {
      const ok = await cacheStaticAssetAndSubresources(
        shellCache,
        assetPath,
        staticSet,
        cssDiscoveredFonts
      );
      if (!ok) allStaticOk = false;
    });

    if (cssDiscoveredFonts.length > 0) {
      await runBoundedPool(cssDiscoveredFonts, WARM_CONCURRENCY, async (fontPath) => {
        const ok = await cacheStaticAssetAndSubresources(shellCache, fontPath, staticSet, null);
        if (!ok) allStaticOk = false;
      });
    }

    // 3b. Atomically commit staged route HTML shells once all new static chunks are safely cached
    const canCommitUpgrade = !isNewBuild || allStaticOk;
    for (const [absUrl, entry] of pendingRoutes.entries()) {
      if (canCommitUpgrade || !entry.hadExisting) {
        await shellCache.put(absUrl, entry.response).catch(() => undefined);
      }
    }

    const finalStaticList = Array.from(staticSet).sort();

    // 4. On complete build upgrade, prune stale /_next/static/* chunks and clear old RSC cache atomically
    if (isNewBuild && allRoutesOk && allStaticOk) {
      const keepStaticUrls = new Set(finalStaticList.map(toAbsoluteUrl));
      try {
        if (typeof shellCache.keys === 'function' && typeof shellCache.delete === 'function') {
          const keys = await shellCache.keys();
          await Promise.all(
            keys
              .filter((req) => {
                try {
                  const u = new URL(req.url);
                  return u.pathname.startsWith('/_next/static/') && !keepStaticUrls.has(req.url);
                } catch {
                  return false;
                }
              })
              .map((req) => shellCache.delete(req).catch(() => false))
          );
        }
      } catch {
        // ignore prune errors
      }
      await caches.delete(RSC_CACHE).catch(() => false);
    }

    // 5. Persist manifest snapshot + offline metadata (preserve previous buildId if an upgrade failed mid-flight)
    const committedBuildId =
      canCommitUpgrade
        ? manifest.buildId || (prevMeta && prevMeta.buildId) || 'local'
        : (prevMeta && prevMeta.buildId) || manifest.buildId || 'local';
    const storedManifest = {
      version: 2,
      buildId: committedBuildId,
      generatedAt: manifest.generatedAt || new Date().toISOString(),
      routes,
      coreAssets,
      staticAssets: canCommitUpgrade ? finalStaticList : ((prevMeta && prevMeta.staticAssets) || finalStaticList),
    };

    const metaPayload = {
      buildId: storedManifest.buildId,
      cachedAt: Date.now(),
      routes,
      coreAssets,
      staticAssets: storedManifest.staticAssets,
    };

    await Promise.all([
      shellCache
        .put(
          toAbsoluteUrl(MANIFEST_URL),
          new Response(JSON.stringify(storedManifest), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        )
        .catch(() => undefined),
      shellCache
        .put(
          toAbsoluteUrl(META_KEY_PATH),
          new Response(JSON.stringify(metaPayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        )
        .catch(() => undefined),
    ]);

    const status = await computeOfflineStatus();
    await broadcastOfflineStatus(status);
    return status;
  })().finally(() => {
    activeWarmPromise = null;
  });

  activeWarmPromise = run;
  return run;
}

// Install: precache full app shell, all routes, WASM/worker assets, and Next.js static bundles, then activate
self.addEventListener('install', (event) => {
  event.waitUntil(
    warmOfflineCache({ force: false })
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

// Activate: remove legacy/obsolete caches (including opencalory-v4..v6) and claim active clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Client messaging: on-demand cache warming, offline status inspection, and skipWaiting
self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data || typeof data !== 'object') return;
  const replyPort = event.ports && event.ports[0];

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'WARM_OFFLINE_CACHE') {
    const promise = warmOfflineCache({ force: Boolean(data.force) })
      .then((status) => {
        if (replyPort) replyPort.postMessage({ ok: true, status });
      })
      .catch((err) => {
        if (replyPort) {
          replyPort.postMessage({
            ok: false,
            error: err && err.message ? err.message : 'Warm failed',
          });
        }
      });
    event.waitUntil(promise);
    return;
  }

  if (data.type === 'GET_OFFLINE_STATUS') {
    const promise = computeOfflineStatus()
      .then((status) => {
        if (replyPort) replyPort.postMessage({ ok: true, status });
      })
      .catch(() => {
        if (replyPort) replyPort.postMessage({ ok: false, status: null });
      });
    event.waitUntil(promise);
  }
});

// Fetch: resilient same-origin GET strategy routing
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // 1. /api/* and the 21MB compressed catalog archive: strictly Network-only
  //    (OPFS persists the unpacked SQLite DB; never duplicate 21MB into Cache Storage)
  if (url.pathname.startsWith('/api/') || url.pathname === '/data/food-catalog.db.gz') {
    event.respondWith(fetch(event.request));
    return;
  }

  // 2. Precache manifest endpoint: Network-first with cached fallback for offline inspection
  if (url.pathname === MANIFEST_URL || url.pathname === FALLBACK_MANIFEST_URL) {
    let cacheWrite = Promise.resolve();
    const responsePromise = caches.open(SHELL_CACHE).then((cache) => {
      if (isBrowserOffline()) {
        return cache.match(toAbsoluteUrl(url.pathname)).then((hit) => hit || Response.error());
      }
      return fetchWithTimeout(event.request.url, { cache: 'no-store' }, MANIFEST_TIMEOUT_MS)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const cloned = networkResponse.clone();
            cacheWrite = cache.put(toAbsoluteUrl(url.pathname), cloned).catch(() => undefined);
          }
          return networkResponse;
        })
        .catch(() =>
          cache.match(toAbsoluteUrl(url.pathname)).then((hit) => hit || Response.error())
        );
    });
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => cacheWrite, () => undefined));
    return;
  }

  // 3. Next.js App Router RSC payloads: Isolated RSC_CACHE, Network-first with Lie-Fi timeout
  const isRscRequest =
    (event.request.headers && event.request.headers.get('RSC') === '1') ||
    url.searchParams.has('_rsc');
  if (isRscRequest) {
    const rscKey = buildRscCacheKey(url, event.request);
    let cacheWrite = Promise.resolve();
    const responsePromise = caches.open(RSC_CACHE).then((rscCache) => {
      if (isBrowserOffline()) {
        return rscCache.match(rscKey).then((cached) => cached || Response.error());
      }
      return fetchWithTimeout(event.request, undefined, RSC_NETWORK_TIMEOUT_MS)
        .then((networkResponse) => {
          if (isValidRscResponse(networkResponse)) {
            const cloned = networkResponse.clone();
            cacheWrite = rscCache.put(rscKey, cloned).catch(() => undefined);
          }
          return networkResponse;
        })
        .catch(() => rscCache.match(rscKey).then((cached) => cached || Response.error()));
    });
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => cacheWrite, () => undefined));
    return;
  }

  // 4. HTML navigations: Instant Stale-While-Revalidate from precached shell (0ms boot!)
  //    with background refresh & captive-portal / Lie-Fi defense on uncached first visits
  if (event.request.mode === 'navigate') {
    const normalizedPath = normalizePathname(url.pathname);
    const normalizedUrl = toAbsoluteUrl(normalizedPath);
    const rootUrl = toAbsoluteUrl('/');
    let bgWork = Promise.resolve();

    const fetchAndCacheHtml = (cache) =>
      fetchWithTimeout(
        event.request.url,
        { credentials: 'same-origin', headers: { Accept: 'text/html,application/xhtml+xml' } },
        NAV_NETWORK_TIMEOUT_MS
      ).then((networkResponse) => {
        if (isValidHtmlResponse(networkResponse)) {
          const forCache = networkResponse.clone();
          const forScan = networkResponse.clone();
          const savePromise = Promise.all([
            cache.put(normalizedUrl, forCache).catch(() => undefined),
            forScan
              .text()
              .then((html) => discoverAndCacheFromHtml(cache, html))
              .catch(() => undefined),
          ]).then(() => undefined);
          return { response: networkResponse, savePromise };
        }
        return { response: null, rawResponse: networkResponse, savePromise: Promise.resolve() };
      });

    const responsePromise = caches.open(SHELL_CACHE).then((cache) =>
      cache.match(normalizedUrl).then((exactHit) => {
        if (exactHit) {
          if (!isBrowserOffline()) {
            bgWork = fetchAndCacheHtml(cache)
              .then((res) => res.savePromise)
              .catch(() => undefined);
          }
          return exactHit;
        }
        const serveFallback = () =>
          cache
            .match(event.request)
            .then((hit) => hit || cache.match(rootUrl))
            .then((hit) => hit || Response.error());

        if (isBrowserOffline()) {
          return serveFallback();
        }
        return fetchAndCacheHtml(cache)
          .then((res) => {
            if (res.response) {
              bgWork = res.savePromise;
              return res.response;
            }
            return serveFallback().then((fallback) =>
              fallback && fallback.type !== 'error' ? fallback : res.rawResponse
            );
          })
          .catch(() => serveFallback());
      })
    );

    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => bgWork, () => undefined));
    return;
  }

  // 5. WASM binaries and versioned/hashed Web Worker scripts: Cache-First in WASM_CACHE
  //    Matched by exact URL (including ?v=hash) first, falling back to precached pathname offline
  if (isWasmOrWorkerAsset(url.pathname, event.request)) {
    let cacheWrite = Promise.resolve();
    const exactKey = toAbsoluteUrl(url.pathname + url.search);
    const pathKey = toAbsoluteUrl(url.pathname);
    const responsePromise = caches.open(WASM_CACHE).then((cache) =>
      cache.match(exactKey).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        if (isBrowserOffline()) {
          return cache.match(pathKey).then((fallback) => fallback || Response.error());
        }
        return fetch(event.request)
          .then((networkResponse) => {
            if (isValidAssetResponse(networkResponse, url.pathname)) {
              const cloned = networkResponse.clone();
              cacheWrite = cache.put(exactKey, cloned).catch(() => undefined);
            }
            return networkResponse;
          })
          .catch(() => cache.match(pathKey).then((fallback) => fallback || Response.error()));
      })
    );
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => cacheWrite, () => undefined));
    return;
  }

  // 6. Immutable Next.js static bundles (/_next/static/*): Cache-First for 0ms offline/Lie-Fi loads
  if (url.pathname.startsWith('/_next/static/')) {
    let cacheWrite = Promise.resolve();
    const assetKey = toAbsoluteUrl(url.pathname);
    const responsePromise = caches.open(SHELL_CACHE).then((cache) =>
      cache.match(assetKey).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request)
          .then((networkResponse) => {
            if (isValidAssetResponse(networkResponse, url.pathname)) {
              const cloned = networkResponse.clone();
              cacheWrite = cache.put(assetKey, cloned).catch(() => undefined);
            }
            return networkResponse;
          })
          .catch(() => Response.error());
      })
    );
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => cacheWrite, () => undefined));
    return;
  }

  // 7. All other same-origin static assets: Stale-While-Revalidate in SHELL_CACHE
  let bgWork = Promise.resolve();
  const assetKey = toAbsoluteUrl(url.pathname + url.search);
  const responsePromise = caches.open(SHELL_CACHE).then((cache) =>
    cache.match(assetKey).then((cachedResponse) => {
      if (isBrowserOffline()) {
        return cachedResponse || Response.error();
      }
      let cachePut = Promise.resolve();
      const networkUpdate = fetch(event.request)
        .then((networkResponse) => {
          if (isValidAssetResponse(networkResponse, url.pathname)) {
            const cloned = networkResponse.clone();
            cachePut = cache.put(assetKey, cloned).catch(() => undefined);
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || Response.error());

      bgWork = networkUpdate.then(() => cachePut, () => undefined);
      return cachedResponse || networkUpdate;
    })
  );
  event.respondWith(responsePromise);
  event.waitUntil(responsePromise.then(() => bgWork, () => undefined));
});
