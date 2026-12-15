import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import { createClient, type Client, type Row } from '@libsql/client';
import type { FoodItem } from '@/types/nutrition';
import {
  catalogRowToFoodItem,
  type CatalogFoodRow,
  type CatalogManifest,
} from '@/lib/foods/catalog-schema';
import {
  fileExistsNonEmpty,
  getActiveCatalogGzipPath,
  getActiveCatalogManifest,
} from '@/lib/foods/catalog-paths';
import { normalizeBarcode } from '@/lib/foods/dedup';
import {
  buildFtsMatchPlan,
  FTS_CANDIDATE_QUERY_SQL,
  ftsInnerCandidateLimit,
  rankCandidates,
  rowRecordToCatalogFoodRow,
  sanitizeFtsQuery,
  tokenizeQuery,
  type CandidateRow,
} from '@/lib/foods/fts-query';
import {
  initFtsRankerWasmFromBytes,
  isFtsRankerWasmReady,
} from '@/lib/foods/fts-ranker-wasm';

export { sanitizeFtsQuery, getActiveCatalogManifest, getActiveCatalogGzipPath };

const SEARCH_CACHE_MAX = 256;
const searchResultCache = new Map<string, FoodItem[]>();

let cachedClient: Client | null = null;
let cachedEnvCatalogDir: string | undefined = undefined;
let initClientPromise: Promise<Client | null> | null = null;

const FTS_CANDIDATE_LITE_SQL = `WITH top_ids AS (
  SELECT rowid, bm25(foods_fts, 10.0, 5.0, 4.0, 1.0) AS fts_bm25
  FROM foods_fts
  WHERE foods_fts MATCH ?
  ORDER BY fts_bm25 ASC
  LIMIT ?
)
SELECT f.rowid, f.id, f.name, f.brand, f.aliases, f.region, f.accuracy_tier, f.search_rank, t.fts_bm25
FROM top_ids t
JOIN foods f ON f.rowid = t.rowid
ORDER BY (t.fts_bm25 - (f.search_rank * 0.05) + (f.accuracy_tier * 1.2)) ASC
LIMIT ?`;

interface NodeSqliteStatement {
  all(...params: unknown[]): Array<Record<string, unknown>>;
  get(...params: unknown[]): Record<string, unknown> | undefined;
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

interface FastSearchState {
  client: Client;
  sqliteDb: NodeSqliteDatabase | null;
  ftsLiteStmt: NodeSqliteStatement | null;
  rowByRowidStmt: NodeSqliteStatement | null;
  candidateCache: Map<string, CandidateRow[]>;
  foodItemByRowid: Map<number, FoodItem>;
}

const CANDIDATE_CACHE_MAX = 256;
const FOOD_ITEM_CACHE_MAX = 1024;
let fastSearchState: FastSearchState | null = null;

function createFastSearchState(client: Client, dbPath: string | null): FastSearchState {
  let sqliteDb: NodeSqliteDatabase | null = null;
  let ftsLiteStmt: NodeSqliteStatement | null = null;
  let rowByRowidStmt: NodeSqliteStatement | null = null;

  if (dbPath) {
    try {
      const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
      const sqliteMod =
        typeof getBuiltin === 'function'
          ? (getBuiltin('node:sqlite') as {
              DatabaseSync?: new (p: string, opts?: { readOnly?: boolean }) => NodeSqliteDatabase;
            } | undefined)
          : undefined;
      if (sqliteMod?.DatabaseSync) {
        sqliteDb = new sqliteMod.DatabaseSync(dbPath, { readOnly: true });
        sqliteDb.exec('PRAGMA query_only = ON; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -64000;');
        try {
          sqliteDb.exec('PRAGMA mmap_size = 268435456;');
        } catch {
          // Ignore mmap unsupported environments
        }
        ftsLiteStmt = sqliteDb.prepare(FTS_CANDIDATE_LITE_SQL);
        rowByRowidStmt = sqliteDb.prepare('SELECT rowid, * FROM foods WHERE rowid = ? LIMIT 1');
      }
    } catch {
      try {
        sqliteDb?.close();
      } catch {
        // ignore
      }
      sqliteDb = null;
      ftsLiteStmt = null;
      rowByRowidStmt = null;
    }
  }

  return {
    client,
    sqliteDb,
    ftsLiteStmt,
    rowByRowidStmt,
    candidateCache: new Map<string, CandidateRow[]>(),
    foodItemByRowid: new Map<number, FoodItem>(),
  };
}

function toLiteCandidateRow(r: Record<string, unknown>): CandidateRow {
  return {
    bm25: Number(r.fts_bm25 ?? 0),
    row: {
      rowid: Number(r.rowid ?? 0),
      id: String(r.id ?? ''),
      barcode: null,
      source: 'catalog',
      accuracy_tier: Number(r.accuracy_tier ?? 4),
      region: String(r.region ?? 'GLOBAL'),
      category: '',
      name: String(r.name ?? ''),
      brand: String(r.brand ?? ''),
      aliases: String(r.aliases ?? ''),
      basis: 'per100g',
      serving_size: 100,
      serving_unit: 'g',
      serving_weight_grams: null,
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      micronutrients_json: '{}',
      serving_options_json: '[]',
      search_rank: Number(r.search_rank ?? 0),
    },
  };
}

function cacheRowidItem(state: FastSearchState, rowid: number, item: FoodItem): void {
  if (state.foodItemByRowid.size >= FOOD_ITEM_CACHE_MAX) {
    const oldest = state.foodItemByRowid.keys().next().value;
    if (oldest !== undefined) state.foodItemByRowid.delete(oldest);
  }
  state.foodItemByRowid.set(rowid, item);
}

async function ensureFastSearchState(client: Client): Promise<FastSearchState> {
  if (fastSearchState && fastSearchState.client === client) {
    return fastSearchState;
  }
  if (fastSearchState?.sqliteDb) {
    try {
      fastSearchState.sqliteDb.close();
    } catch {
      // ignore close errors
    }
  }
  let dbPath: string | null = null;
  try {
    const active = await getActiveCatalogGzipPath();
    if (active) {
      dbPath = await ensureDecompressedDbPath(active.path, active.manifest);
    }
  } catch {
    dbPath = null;
  }
  fastSearchState = createFastSearchState(client, dbPath);
  return fastSearchState;
}

async function computeFileSha256(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

async function ensureDecompressedDbPath(
  gzipPath: string,
  manifest: CatalogManifest | null
): Promise<string> {
  const sha256 =
    manifest?.sha256 && /^[a-f0-9]{16,64}$/i.test(manifest.sha256)
      ? manifest.sha256.toLowerCase()
      : await computeFileSha256(gzipPath);

  const targetPath = path.join(os.tmpdir(), `opencalory-food-catalog-${sha256}.db`);
  if (await fileExistsNonEmpty(targetPath)) {
    return targetPath;
  }

  const tmpPath = path.join(
    os.tmpdir(),
    `opencalory-food-catalog-${sha256}.${process.pid}.${Date.now()}.tmp`
  );

  try {
    await pipeline(
      fs.createReadStream(gzipPath),
      zlib.createGunzip(),
      fs.createWriteStream(tmpPath)
    );
    await fsp.rename(tmpPath, targetPath);
    return targetPath;
  } catch (err) {
    await fsp.unlink(tmpPath).catch(() => undefined);
    if (await fileExistsNonEmpty(targetPath)) {
      return targetPath;
    }
    throw err;
  }
}

export function resetServerCatalogCache(): void {
  if (cachedClient) {
    try {
      cachedClient.close();
    } catch {
      // Ignore close errors during reset
    }
  }
  cachedClient = null;
  cachedEnvCatalogDir = undefined;
  initClientPromise = null;
  searchResultCache.clear();
}

async function getCatalogClient(): Promise<Client | null> {
  const currentEnvDir = process.env.FOOD_CATALOG_DIR?.trim();
  if (cachedClient && cachedEnvCatalogDir === currentEnvDir) {
    return cachedClient;
  }
  if (cachedClient && cachedEnvCatalogDir !== currentEnvDir) {
    resetServerCatalogCache();
  }
  if (initClientPromise) {
    return initClientPromise;
  }

  initClientPromise = (async () => {
    const active = await getActiveCatalogGzipPath();
    if (!active) {
      return null;
    }
    const dbPath = await ensureDecompressedDbPath(active.path, active.manifest);
    const normalizedPath = dbPath.replace(/\\/g, '/');
    const client = createClient({ url: `file:${normalizedPath}` });
    await client.execute('PRAGMA query_only = ON');
    await client.execute('PRAGMA temp_store = MEMORY');
    await client.execute('PRAGMA cache_size = -64000');
    await client.execute('PRAGMA mmap_size = 268435456').catch(() => undefined);

    // Warm the Rust-WASM FTS5 candidate ranker in the background/before first search;
    // falls back transparently to TypeScript if the .wasm binary is unavailable.
    if (!isFtsRankerWasmReady()) {
      const wasmPath = path.resolve(process.cwd(), 'public', 'wasm', 'fts-ranker.wasm');
      await fsp
        .readFile(wasmPath)
        .then((buf) => initFtsRankerWasmFromBytes(buf))
        .catch(() => false);
    }

    cachedClient = client;
    cachedEnvCatalogDir = currentEnvDir;
    return client;
  })();

  try {
    const client = await initClientPromise;
    return client;
  } finally {
    initClientPromise = null;
  }
}

function toCatalogFoodRow(row: Row): CatalogFoodRow {
  return rowRecordToCatalogFoodRow(row as unknown as Record<string, unknown>);
}

async function runFtsMatchQuery(
  client: Client,
  matchExpr: string,
  fetchLimit: number
): Promise<CandidateRow[]> {
  if (!matchExpr) return [];
  try {
    const res = await client.execute({
      sql: FTS_CANDIDATE_QUERY_SQL,
      args: [matchExpr, ftsInnerCandidateLimit(fetchLimit), fetchLimit],
    });
    return res.rows.map((r) => ({
      row: toCatalogFoodRow(r),
      bm25: Number(r.fts_bm25 ?? 0),
    }));
  } catch {
    return [];
  }
}

export async function searchServerCatalog(
  query: string,
  options?: { limit?: number; region?: string }
): Promise<FoodItem[]> {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const limit = Math.max(1, Math.min(100, Math.round(options?.limit ?? 20)));
  const regionKey = options?.region ? options.region.trim().toUpperCase() : '';
  const tokensKey = tokens.join(' ');
  const cacheKey = `${tokensKey}|${limit}|${regionKey}`;

  const currentEnvDir = process.env.FOOD_CATALOG_DIR?.trim();
  if (cachedClient && cachedEnvCatalogDir === currentEnvDir) {
    const cached = searchResultCache.get(cacheKey);
    if (cached) {
      // Refresh LRU recency
      searchResultCache.delete(cacheKey);
      searchResultCache.set(cacheKey, cached);
      return cached.slice();
    }
  }

  const client = await getCatalogClient();
  if (!client) return [];

  const state = await ensureFastSearchState(client);
  const fetchLimit = Math.max(limit * 5, 80);
  const candCacheKey = `${tokensKey}|${fetchLimit}`;
  let candidateList = state.candidateCache.get(candCacheKey);

  if (candidateList) {
    state.candidateCache.delete(candCacheKey);
    state.candidateCache.set(candCacheKey, candidateList);
  } else {
    const candidates = new Map<string, CandidateRow>();
    const matchPlan = buildFtsMatchPlan(tokens);
    const innerLimit = ftsInnerCandidateLimit(fetchLimit);

    for (let i = 0; i < matchPlan.length; i++) {
      if (i > 0 && candidates.size >= 5) break;
      const expr = matchPlan[i];
      if (!expr) continue;

      if (state.ftsLiteStmt) {
        try {
          const rows = state.ftsLiteStmt.all(expr, innerLimit, fetchLimit);
          for (let j = 0; j < rows.length; j++) {
            const item = toLiteCandidateRow(rows[j]);
            const existing = candidates.get(item.row.id);
            if (!existing || item.bm25 < existing.bm25) {
              candidates.set(item.row.id, item);
            }
          }
        } catch {
          // Ignore malformed FTS expressions
        }
      } else {
        const rows = await runFtsMatchQuery(client, expr, fetchLimit);
        for (let j = 0; j < rows.length; j++) {
          const item = rows[j];
          const existing = candidates.get(item.row.id);
          if (!existing || item.bm25 < existing.bm25) {
            candidates.set(item.row.id, item);
          }
        }
      }
    }

    candidateList = Array.from(candidates.values());
    if (state.candidateCache.size >= CANDIDATE_CACHE_MAX) {
      const oldest = state.candidateCache.keys().next().value;
      if (oldest !== undefined) state.candidateCache.delete(oldest);
    }
    state.candidateCache.set(candCacheKey, candidateList);
  }

  if (candidateList.length === 0) return [];

  const ranked = rankCandidates(candidateList, tokens, {
    limit,
    region: options?.region,
  });

  let result: FoodItem[];
  if (state.rowByRowidStmt) {
    result = new Array<FoodItem>(ranked.length);
    let writeIdx = 0;
    for (let i = 0; i < ranked.length; i++) {
      const rowid = ranked[i].rowid;
      let item = state.foodItemByRowid.get(rowid);
      if (!item) {
        const fullRow = state.rowByRowidStmt.get(rowid);
        if (fullRow) {
          item = catalogRowToFoodItem(rowRecordToCatalogFoodRow(fullRow));
          cacheRowidItem(state, rowid, item);
        }
      }
      if (item) result[writeIdx++] = item;
    }
    result.length = writeIdx;
  } else {
    result = ranked.map((row) => catalogRowToFoodItem(row));
  }

  if (searchResultCache.size >= SEARCH_CACHE_MAX) {
    const oldest = searchResultCache.keys().next().value;
    if (oldest !== undefined) searchResultCache.delete(oldest);
  }
  searchResultCache.set(cacheKey, result);
  return result.slice();
}

export async function lookupServerCatalogBarcode(barcode: string): Promise<FoodItem | null> {
  if (!barcode || typeof barcode !== 'string') return null;
  const normalized = normalizeBarcode(barcode);
  const rawDigits = barcode.replace(/\D+/g, '');
  if (!normalized && rawDigits.length < 8) return null;

  const client = await getCatalogClient();
  if (!client) return null;

  const candidates = Array.from(
    new Set([normalized, rawDigits].filter((v): v is string => Boolean(v && v.length >= 8)))
  );
  if (candidates.length === 0) return null;

  const placeholders = candidates.map(() => '?').join(', ');
  const res = await client.execute({
    sql: `SELECT *
          FROM foods
          WHERE barcode IN (${placeholders})
          ORDER BY CASE WHEN barcode = ? THEN 0 ELSE 1 END,
                   accuracy_tier ASC,
                   search_rank DESC
          LIMIT 1`,
    args: [...candidates, normalized ?? candidates[0]],
  });

  if (res.rows.length > 0) {
    return catalogRowToFoodItem(toCatalogFoodRow(res.rows[0]));
  }

  try {
    const aliasRes = await client.execute({
      sql: `SELECT f.rowid, f.*
            FROM food_barcode_aliases b
            JOIN foods f ON f.id = b.canonical_id
            WHERE b.barcode IN (${placeholders})
            ORDER BY CASE WHEN b.barcode = ? THEN 0 ELSE 1 END,
                     f.accuracy_tier ASC,
                     f.search_rank DESC
            LIMIT 1`,
      args: [...candidates, normalized ?? candidates[0]],
    });
    if (aliasRes.rows.length === 0) return null;
    return catalogRowToFoodItem(toCatalogFoodRow(aliasRes.rows[0]));
  } catch {
    return null;
  }
}

export async function resolveServerLegacyIds(
  legacyIds: string[]
): Promise<Map<string, FoodItem>> {
  const result = new Map<string, FoodItem>();
  if (!Array.isArray(legacyIds) || legacyIds.length === 0) return result;

  const uniqueIds = Array.from(
    new Set(legacyIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))
  );
  if (uniqueIds.length === 0) return result;

  const client = await getCatalogClient();
  if (!client) return result;

  const CHUNK_SIZE = 500;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    const res = await client.execute({
      sql: `SELECT a.legacy_id, f.rowid, f.*
            FROM food_id_aliases a
            JOIN foods f ON f.id = a.canonical_id
            WHERE a.legacy_id IN (${placeholders})`,
      args: chunk,
    });

    for (const row of res.rows) {
      const legacyId = String(row.legacy_id ?? '');
      if (legacyId) {
        result.set(legacyId, catalogRowToFoodItem(toCatalogFoodRow(row)));
      }
    }
  }

  return result;
}
