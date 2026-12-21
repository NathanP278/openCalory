import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import manifest from '../manifest';
import { PwaRegister } from '@/components/shell/pwa-register';
import {
  buildPrecacheManifest,
  SW_APP_ROUTES,
  SW_BASE_CORE_ASSETS,
} from '@/lib/pwa/precache-manifest';

interface MockCacheStore {
  map: Map<string, Response>;
  put: ReturnType<typeof vi.fn>;
  match: ReturnType<typeof vi.fn>;
  keys: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
}

function createInMemoryCaches() {
  const stores = new Map<string, MockCacheStore>();

  const getStore = (name: string): MockCacheStore => {
    let store = stores.get(name);
    if (!store) {
      const map = new Map<string, Response>();
      store = {
        map,
        put: vi.fn(async (req: RequestInfo | URL, res: Response) => {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          map.set(key, res.clone());
        }),
        match: vi.fn(async (req: RequestInfo | URL) => {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          const hit = map.get(key);
          return hit ? hit.clone() : undefined;
        }),
        keys: vi.fn(async () => Array.from(map.keys()).map((url) => ({ url }))),
        delete: vi.fn(async (req: RequestInfo | URL | { url: string }) => {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          return map.delete(key);
        }),
      };
      stores.set(name, store);
    }
    return store;
  };

  const mockCaches = {
    open: vi.fn(async (name: string) => getStore(name)),
    keys: vi.fn(async () => Array.from(stores.keys())),
    delete: vi.fn(async (name: string) => stores.delete(name)),
  };

  return { stores, getStore, mockCaches };
}

function bootServiceWorker(opts?: {
  onLine?: boolean;
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}) {
  const swPath = path.resolve(process.cwd(), 'public/sw.js');
  const sw = fs.readFileSync(swPath, 'utf-8');
  const listeners = new Map<string, (event: unknown) => void>();
  const { stores, getStore, mockCaches } = createInMemoryCaches();
  const mockFetch = vi.fn(
    opts?.fetchImpl ?? (async () => new Response('ok', { status: 200 }))
  );
  const mockNavigator = { onLine: opts?.onLine ?? true };
  const mockSelf = {
    location: { origin: 'https://opencalory.test' },
    navigator: mockNavigator,
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    clients: {
      claim: vi.fn().mockResolvedValue(undefined),
      matchAll: vi.fn().mockResolvedValue([]),
    },
  };

  const runner = new Function(
    'self',
    'caches',
    'fetch',
    'Response',
    'URL',
    'URLSearchParams',
    'AbortController',
    sw
  );
  runner(mockSelf, mockCaches, mockFetch, Response, URL, URLSearchParams, AbortController);

  const dispatchLifecycle = async (type: 'install' | 'activate') => {
    const handler = listeners.get(type);
    expect(handler).toBeDefined();
    const waitPromises: Promise<unknown>[] = [];
    handler!({ waitUntil: (p: Promise<unknown>) => waitPromises.push(p) });
    await Promise.all(waitPromises);
  };

  const dispatchMessage = async (data: unknown): Promise<unknown> => {
    const handler = listeners.get('message');
    expect(handler).toBeDefined();
    const waitPromises: Promise<unknown>[] = [];
    let reply: unknown = null;
    const port = { postMessage: (msg: unknown) => { reply = msg; } };
    handler!({
      data,
      ports: [port],
      waitUntil: (p: Promise<unknown>) => waitPromises.push(p),
    });
    await Promise.all(waitPromises);
    return reply;
  };

  const dispatchFetch = async (
    url: string,
    fetchOpts?: { mode?: string; destination?: string; headers?: Record<string, string> }
  ): Promise<Response | undefined> => {
    const handler = listeners.get('fetch');
    expect(handler).toBeDefined();
    const state: { responded: Promise<Response> | null } = { responded: null };
    const waitPromises: Promise<unknown>[] = [];
    let dispatched = false;
    const headers = new Headers(fetchOpts?.headers);
    const event = {
      request: {
        method: 'GET',
        url,
        mode: fetchOpts?.mode ?? 'cors',
        destination: fetchOpts?.destination ?? '',
        headers,
      },
      respondWith: (p: Promise<Response>) => {
        state.responded = p;
      },
      waitUntil: (p: Promise<unknown>) => {
        if (dispatched) {
          throw new DOMException('Async waitUntil() is disallowed', 'InvalidStateError');
        }
        waitPromises.push(p);
      },
    };
    handler!(event);
    dispatched = true;
    const response = state.responded ? await state.responded : undefined;
    await Promise.all(waitPromises);
    return response;
  };

  return {
    stores,
    getStore,
    mockCaches,
    mockFetch,
    mockSelf,
    mockNavigator,
    dispatchLifecycle,
    dispatchMessage,
    dispatchFetch,
  };
}

describe('Task 13: Manifest, Service Worker v7 & PwaRegister', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('manifest.ts', () => {
    it('returns standalone PWA manifest for openCalory', () => {
      const m = manifest();
      expect(m.name).toBe('openCalory');
      expect(m.short_name).toBe('openCalory');
      expect(m.description).toBe('Offline-first, adherence-neutral calorie & macro tracking PWA');
      expect(m.start_url).toBe('/');
      expect(m.display).toBe('standalone');
      expect(m.background_color).toBe('#09090b');
      expect(m.theme_color).toBe('#09090b');
      expect(m.icons?.length).toBeGreaterThanOrEqual(2);

      const icon192 = m.icons?.find((i) => i.sizes === '192x192');
      const icon512 = m.icons?.find((i) => i.sizes === '512x512');
      expect(icon192).toBeDefined();
      expect(icon192?.src).toBe('/icons/icon-192.png');
      expect(icon192?.type).toBe('image/png');

      expect(icon512).toBeDefined();
      expect(icon512?.src).toBe('/icons/icon-512.png');
      expect(icon512?.type).toBe('image/png');
    });
  });

  describe('PWA Icons on disk', () => {
    function readPngHeader(relPath: string) {
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      const expectedSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(buf.subarray(0, 8).equals(expectedSig)).toBe(true);

      const ihdrChunkType = buf.subarray(12, 16).toString('ascii');
      expect(ihdrChunkType).toBe('IHDR');

      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      return { width, height };
    }

    it('has valid 192x192 PNG icon', () => {
      const { width, height } = readPngHeader('public/icons/icon-192.png');
      expect(width).toBe(192);
      expect(height).toBe(192);
    });

    it('has valid 512x512 PNG icon', () => {
      const { width, height } = readPngHeader('public/icons/icon-512.png');
      expect(width).toBe(512);
      expect(height).toBe(512);
    });
  });

  describe('public/sw.js Service Worker v7', () => {
    it('precaches all 5 routes, WASM/worker assets, Next.js static chunks, and CSS fonts while excluding 21MB catalog archive', async () => {
      const swPath = path.resolve(process.cwd(), 'public/sw.js');
      expect(fs.existsSync(swPath)).toBe(true);
      const sw = fs.readFileSync(swPath, 'utf-8');

      expect(sw).toContain("SHELL_CACHE = 'opencalory-shell-v7'");
      expect(sw).toContain("RSC_CACHE = 'opencalory-rsc-v7'");
      expect(sw).toContain("WASM_CACHE = 'opencalory-wasm-v7'");
      expect(sw).not.toContain("'/data/food-catalog.db.gz',");
      expect(sw).toContain("'/data/food-catalog.db.gz'");
      expect(sw).toContain("'/wasm/sqlite3.wasm'");
      expect(sw).toContain("'/wasm/fts-ranker.wasm'");
      expect(sw).toContain("'/wasm/catalog-worker.js'");

      // Every cache.put() must be guarded with .catch()
      const putCalls = sw.match(/cache\.put\([^\n]+/g) ?? [];
      expect(putCalls.length).toBeGreaterThanOrEqual(4);
      for (const call of putCalls) {
        expect(call).toContain('.catch(');
      }

      const env = bootServiceWorker({
        fetchImpl: async (input) => {
          const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (u.endsWith('/sw-manifest.json')) {
            return new Response(
              JSON.stringify({
                version: 2,
                buildId: 'calory-v1',
                routes: [...SW_APP_ROUTES],
                coreAssets: [...SW_BASE_CORE_ASSETS, '/wasm/catalog-worker.js?v=abc123'],
                staticAssets: ['/_next/static/chunks/main.js', '/_next/static/css/app.css'],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (u.endsWith('/_next/static/css/app.css')) {
            return new Response(
              '@font-face{src:url(/_next/static/media/geist.woff2) format("woff2")}',
              { status: 200, headers: { 'Content-Type': 'text/css' } }
            );
          }
          if (SW_APP_ROUTES.some((r) => u === `https://opencalory.test${r}`)) {
            return new Response(
              `<!doctype html><html><script src="/_next/static/chunks/inline.js"></script><body>${u}</body></html>`,
              { status: 200, headers: { 'Content-Type': 'text/html' } }
            );
          }
          return new Response('ok', { status: 200 });
        },
      });

      await env.dispatchLifecycle('install');
      expect(env.mockSelf.skipWaiting).toHaveBeenCalledTimes(1);

      const shell = env.getStore('opencalory-shell-v7');
      const wasm = env.getStore('opencalory-wasm-v7');
      for (const route of SW_APP_ROUTES) {
        expect(shell.map.has(`https://opencalory.test${route}`)).toBe(true);
      }
      expect(shell.map.has('https://opencalory.test/_next/static/chunks/main.js')).toBe(true);
      expect(shell.map.has('https://opencalory.test/_next/static/chunks/inline.js')).toBe(true);
      expect(shell.map.has('https://opencalory.test/_next/static/media/geist.woff2')).toBe(true);
      expect(wasm.map.has('https://opencalory.test/wasm/sqlite3.wasm')).toBe(true);
      expect(wasm.map.has('https://opencalory.test/wasm/fts-ranker.wasm')).toBe(true);
      expect(wasm.map.has('https://opencalory.test/wasm/catalog-worker.js')).toBe(true);
      expect(wasm.map.has('https://opencalory.test/wasm/catalog-worker.js?v=abc123')).toBe(true);

      // Activate cleans up legacy opencalory-v6 cache
      env.getStore('opencalory-v6');
      await env.dispatchLifecycle('activate');
      expect(env.stores.has('opencalory-v6')).toBe(false);
      expect(env.mockSelf.clients.claim).toHaveBeenCalledTimes(1);

      // Offline cache-first serves /wasm/sqlite3.wasm and falls back to /wasm/catalog-worker.js when query hash differs
      env.mockNavigator.onLine = false;
      env.mockFetch.mockClear();
      env.mockFetch.mockRejectedValue(new TypeError('Offline'));

      const wasmRes = await env.dispatchFetch('https://opencalory.test/wasm/sqlite3.wasm');
      expect(wasmRes?.status).toBe(200);
      expect(env.mockFetch).not.toHaveBeenCalled();

      const workerFallback = await env.dispatchFetch(
        'https://opencalory.test/wasm/catalog-worker.js?v=differenthash',
        { destination: 'worker' }
      );
      expect(workerFallback?.status).toBe(200);
    });

    it('normalizes query params offline, isolates RSC cache, resists Lie-Fi/captive portals, and bypasses /api/* + .db.gz', async () => {
      const env = bootServiceWorker({
        fetchImpl: async (input) => {
          const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (u.endsWith('/trends')) {
            return new Response('<html><body>Trends Shell</body></html>', {
              status: 200,
              headers: { 'Content-Type': 'text/html' },
            });
          }
          if (u.includes('/log')) {
            return new Response('0:["$","div",null,{"children":"Log RSC"}]', {
              status: 200,
              headers: { 'Content-Type': 'text/x-component' },
            });
          }
          return new Response('<html><body>Home Shell</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        },
      });

      await env.dispatchFetch('https://opencalory.test/', { mode: 'navigate' });
      await env.dispatchFetch('https://opencalory.test/trends', { mode: 'navigate' });
      await env.dispatchFetch('https://opencalory.test/log?_rsc=123', {
        headers: { RSC: '1', 'Next-Router-State-Tree': '%5B%22%22%5D' },
      });

      // /api/* and /data/food-catalog.db.gz bypass Cache Storage completely
      for (const url of [
        'https://opencalory.test/api/db/sync',
        'https://opencalory.test/data/food-catalog.db.gz',
      ]) {
        env.mockCaches.open.mockClear();
        env.mockFetch.mockClear();
        await env.dispatchFetch(url);
        expect(env.mockCaches.open).not.toHaveBeenCalled();
        expect(env.mockFetch).toHaveBeenCalledTimes(1);
      }

      // Captive portal non-HTML response does NOT poison /trends
      env.mockFetch.mockResolvedValueOnce(
        new Response('{"portal":true}', { status: 200, headers: { 'Content-Type': 'application/json' } })
      );
      const captiveRes = await env.dispatchFetch('https://opencalory.test/trends', { mode: 'navigate' });
      expect(await captiveRes?.text()).toContain('Trends Shell');

      // Lie-Fi hang times out at 1000ms and serves cached shell
      vi.useFakeTimers();
      env.mockFetch.mockImplementationOnce(() => new Promise<Response>(() => {}));
      const lieFiPromise = env.dispatchFetch('https://opencalory.test/trends?range=30d', {
        mode: 'navigate',
      });
      await vi.advanceTimersByTimeAsync(1100);
      const lieFiRes = await lieFiPromise;
      expect(await lieFiRes?.text()).toContain('Trends Shell');

      // Captive portal returning text/html for .wasm or .js must NEVER poison Cache Storage
      vi.useRealTimers();
      env.mockFetch.mockResolvedValueOnce(
        new Response('<html>Wi-Fi Portal</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      );
      await env.dispatchFetch('https://opencalory.test/wasm/portal.wasm');
      expect(env.getStore('opencalory-wasm-v7').map.has('https://opencalory.test/wasm/portal.wasm')).toBe(false);

      // Airplane mode checks
      vi.useRealTimers();
      env.mockNavigator.onLine = false;
      env.mockFetch.mockRejectedValue(new TypeError('Offline'));

      const rscHit = await env.dispatchFetch('https://opencalory.test/log?_rsc=other', {
        headers: { RSC: '1', 'Next-Router-State-Tree': '%5B%22%22%5D' },
      });
      expect(await rscHit?.text()).toContain('Log RSC');

      const rscMiss = await env.dispatchFetch('https://opencalory.test/recipes?_rsc=other', {
        headers: { RSC: '1', 'Next-Router-State-Tree': '%5B%22%22%5D' },
      });
      expect(rscMiss?.type).toBe('error');
    });

    it('builds deterministic precache manifests including hashed catalog-worker.js', () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'opencalory-sw-manifest-'));
      try {
        fs.mkdirSync(path.join(tmpRoot, '.next', 'static', 'chunks'), { recursive: true });
        fs.mkdirSync(path.join(tmpRoot, 'public', 'wasm'), { recursive: true });
        fs.writeFileSync(path.join(tmpRoot, '.next', 'BUILD_ID'), 'calorybuild1');
        fs.writeFileSync(path.join(tmpRoot, '.next', 'static', 'chunks', 'app.js'), 'console.log(1)');
        fs.writeFileSync(path.join(tmpRoot, 'public', 'wasm', 'catalog-worker.js'), 'self.onmessage=()=>{}');

        const syncManifest = buildPrecacheManifest(tmpRoot, { localOnly: false });
        const localManifest = buildPrecacheManifest(tmpRoot, { localOnly: true });

        expect(syncManifest.routes).toEqual([...SW_APP_ROUTES]);
        expect(syncManifest.staticAssets).toEqual(['/_next/static/chunks/app.js']);
        expect(syncManifest.coreAssets.some((a) => a.startsWith('/wasm/catalog-worker.js?v='))).toBe(true);
        expect(syncManifest.buildId).not.toBe(localManifest.buildId);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });
  });

  describe('PwaRegister component', () => {
    const originalNavigator = window.navigator;

    beforeEach(() => {
      vi.restoreAllMocks();
    });

    afterEach(() => {
      Object.defineProperty(window, 'navigator', {
        value: originalNavigator,
        configurable: true,
        writable: true,
      });
    });

    it('registers service worker with scope and updateViaCache: none when supported', () => {
      const registerMock = vi.fn().mockResolvedValue({});
      Object.defineProperty(window, 'navigator', {
        value: {
          ...originalNavigator,
          serviceWorker: { register: registerMock },
          onLine: true,
        },
        configurable: true,
        writable: true,
      });

      render(React.createElement(PwaRegister));
      expect(registerMock).toHaveBeenCalledWith('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
    });

    it('does not display offline banner when online', () => {
      Object.defineProperty(window, 'navigator', {
        value: {
          ...originalNavigator,
          serviceWorker: { register: vi.fn().mockResolvedValue({}) },
          onLine: true,
        },
        configurable: true,
        writable: true,
      });

      render(React.createElement(PwaRegister));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('displays adherence-neutral offline banner when offline', () => {
      Object.defineProperty(window, 'navigator', {
        value: {
          ...originalNavigator,
          serviceWorker: { register: vi.fn().mockResolvedValue({}) },
          onLine: false,
        },
        configurable: true,
        writable: true,
      });

      render(React.createElement(PwaRegister));
      const banner = screen.getByRole('status');
      expect(banner).toBeInTheDocument();
      expect(banner.textContent?.toLowerCase()).toMatch(/offline/i);
      expect(banner.textContent?.toLowerCase()).toMatch(/staples/i);
    });

    it('updates status when online and offline window events fire', () => {
      let isOnline = true;
      Object.defineProperty(window, 'navigator', {
        get: () => ({
          ...originalNavigator,
          serviceWorker: { register: vi.fn().mockResolvedValue({}) },
          onLine: isOnline,
        }),
        configurable: true,
      });

      render(React.createElement(PwaRegister));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();

      act(() => {
        isOnline = false;
        window.dispatchEvent(new Event('offline'));
      });
      expect(screen.getByRole('status')).toBeInTheDocument();

      act(() => {
        isOnline = true;
        window.dispatchEvent(new Event('online'));
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });
});
