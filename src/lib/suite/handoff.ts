import { db } from '@/lib/db/opencalory-db';
import { lbToKg } from '@/lib/nutrition/unit-conversion';
import type { WeightLogEntry, WeightLogSource } from '@/types/nutrition';

const MIN_WEIGHT_KG = 20;
const MAX_WEIGHT_KG = 400;

export interface ParsedSuiteWeightDeepLink {
  weightKg: number;
  date: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

export function parseSuiteWeightDeepLink(search: string): ParsedSuiteWeightDeepLink | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (params.get('suiteImport') !== 'weight') return null;

  const rawKg = params.get('kg')?.trim() ?? '';
  const date = params.get('date')?.trim() ?? '';
  if (!rawKg || !isValidIsoCalendarDate(date)) return null;

  const weightKg = Number(rawKg);
  if (!Number.isFinite(weightKg) || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) {
    return null;
  }

  return { weightKg: round2(weightKg), date };
}

export function buildOpenLyftUrl(origin: string): string {
  const parsed = new URL(origin.trim());
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.origin === 'null') {
    throw new Error('openLyft URL must start with https:// or http://.');
  }
  return parsed.origin;
}

export function exportWeightHandoffJson(weightLogs: WeightLogEntry[]): string {
  const mapped = weightLogs
    .filter((w) => Number.isFinite(w.weightKg) && w.weightKg >= MIN_WEIGHT_KG && w.weightKg <= MAX_WEIGHT_KG)
    .map((w) => ({
      id: w.id,
      date: w.date,
      weightKg: round2(w.weightKg),
      ...(w.note ? { note: w.note } : {}),
      source: w.source,
      recordedAt: w.recordedAt,
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
    }));

  return JSON.stringify(
    {
      version: 2,
      exportedAt: Date.now(),
      tables: {
        foodLogs: [],
        foodsCache: [],
        customRecipes: [],
        userGoals: [],
        weightLogs: mapped,
        pinnedFoods: [],
      },
    },
    null,
    2
  );
}

function normalizeSource(raw: unknown): WeightLogSource {
  if (raw === 'apple_health' || raw === 'openlyft' || raw === 'manual') return raw;
  return 'openlyft';
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

function parseJsonWeightEntries(rawText: string): WeightLogEntry[] {
  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid openSuite JSON payload.');
  }
  const doc = parsed as Record<string, unknown>;
  const rawList =
    doc.tables && typeof doc.tables === 'object' && Array.isArray((doc.tables as Record<string, unknown>).weightLogs)
      ? ((doc.tables as Record<string, unknown>).weightLogs as unknown[])
      : Array.isArray(doc.weightLogs)
        ? doc.weightLogs
        : null;

  if (!rawList) {
    throw new Error('JSON file does not contain weightLogs.');
  }

  const now = Date.now();
  const out: WeightLogEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const date = typeof r.date === 'string' ? r.date.trim() : '';
    const weightKg = typeof r.weightKg === 'number' ? r.weightKg : Number(r.weight_kg ?? NaN);
    if (!isValidIsoCalendarDate(date) || !Number.isFinite(weightKg)) continue;
    if (weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) continue;

    const recordedAt =
      typeof r.recordedAt === 'string' && r.recordedAt.trim()
        ? r.recordedAt.trim()
        : typeof r.recorded_at === 'string' && r.recorded_at.trim()
          ? r.recorded_at.trim()
          : `${date}T12:00:00.000Z`;
    const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : now;
    const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : createdAt;

    out.push({
      id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `w_ol_${date}_${Math.round(weightKg * 100)}`,
      date,
      weightKg: round2(weightKg),
      ...(typeof r.note === 'string' && r.note.trim() ? { note: r.note.trim().slice(0, 280) } : {}),
      source: normalizeSource(r.source),
      recordedAt,
      createdAt,
      updatedAt,
    });
  }
  return out;
}

function parseCsvWeightEntries(rawText: string): WeightLogEntry[] {
  const rows = parseCsvLines(rawText);
  if (rows.length < 2) throw new Error('Weight CSV is empty.');
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const dateCol = headers.indexOf('date');
  const recordedCol = headers.findIndex((h) => h === 'recordedat' || h === 'recorded_at');
  const idCol = headers.indexOf('id');
  const kgCol = headers.findIndex((h) => h === 'weightkg' || h === 'weight_kg' || h === 'weight (kg)');
  const lbCol = headers.findIndex((h) => h === 'weightlb' || h === 'weight_lb' || h === 'weight (lb)' || h === 'weight (lbs)');
  const srcCol = headers.indexOf('source');
  const noteCol = headers.indexOf('note');

  if (dateCol < 0 || (kgCol < 0 && lbCol < 0)) {
    throw new Error('Unsupported weigh-in CSV: expected date and weightKg/weightLb columns.');
  }

  const now = Date.now();
  const out: WeightLogEntry[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const date = (r[dateCol] ?? '').trim().slice(0, 10);
    if (!isValidIsoCalendarDate(date)) continue;
    const rawKg = kgCol >= 0 ? Number((r[kgCol] ?? '').trim()) : NaN;
    const rawLb = lbCol >= 0 ? Number((r[lbCol] ?? '').trim()) : NaN;
    const weightKg = Number.isFinite(rawKg) && rawKg > 0 ? rawKg : Number.isFinite(rawLb) && rawLb > 0 ? lbToKg(rawLb) : NaN;
    if (!Number.isFinite(weightKg) || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) continue;

    const recordedAt = (recordedCol >= 0 ? (r[recordedCol] ?? '').trim() : '') || `${date}T12:00:00.000Z`;
    const parsedTs = Date.parse(recordedAt);
    const ts = Number.isFinite(parsedTs) ? parsedTs : now;
    const idRaw = idCol >= 0 ? (r[idCol] ?? '').trim() : '';
    const noteRaw = noteCol >= 0 ? (r[noteCol] ?? '').trim() : '';

    out.push({
      id: idRaw || `w_ol_${date}_${Math.round(weightKg * 100)}`,
      date,
      weightKg: round2(weightKg),
      ...(noteRaw ? { note: noteRaw.slice(0, 280) } : {}),
      source: normalizeSource(srcCol >= 0 ? r[srcCol]?.trim() : 'openlyft'),
      recordedAt,
      createdAt: ts,
      updatedAt: ts,
    });
  }
  return out;
}

export async function importOpenLyftWeights(
  rawJsonOrCsv: string
): Promise<{ imported: number; updated: number }> {
  const trimmed = rawJsonOrCsv.trim();
  if (!trimmed) throw new Error('Empty openSuite weight handoff payload.');

  const incoming = trimmed.startsWith('{')
    ? parseJsonWeightEntries(trimmed)
    : parseCsvWeightEntries(trimmed);

  let imported = 0;
  let updated = 0;
  await db.transaction('rw', [db.weightLogs], async () => {
    for (const entry of incoming) {
      const existing = await db.weightLogs.get(entry.id);
      if (!existing) {
        await db.weightLogs.put(entry);
        imported += 1;
      } else if (entry.updatedAt > existing.updatedAt) {
        await db.weightLogs.put(entry);
        updated += 1;
      }
    }
  });

  return { imported, updated };
}
