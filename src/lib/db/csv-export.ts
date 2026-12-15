import { resolveGoalsForDate } from '@/lib/nutrition/goals';
import { KG_TO_LB } from '@/lib/nutrition/unit-conversion';
import type { FoodLogEntry, UserGoals, WeightLogEntry } from '@/types/nutrition';

const EXTENDED_MICRO_KEYS = [
  'sugarG',
  'addedSugarG',
  'saturatedFatG',
  'cholesterolMg',
  'caffeineMg',
  'alcoholG',
] as const;

const RDA_MICRO_KEYS = [
  'sodiumMg',
  'potassiumMg',
  'calciumMg',
  'ironMg',
  'magnesiumMg',
  'zincMg',
  'vitaminAMcg',
  'vitaminCMg',
  'vitaminDMcg',
  'vitaminB6Mg',
  'vitaminB12Mcg',
  'folateMcg',
] as const;

const REMAINING_RDA_MICRO_KEYS = RDA_MICRO_KEYS.filter(
  (key) => key !== 'sodiumMg' && key !== 'potassiumMg'
);

const FOOD_LOGS_HEADERS = [
  'date',
  'recordedAt',
  'id',
  'name',
  'source',
  'amount',
  'unit',
  'calories',
  'proteinG',
  'carbsG',
  'fatG',
  'fiberG',
  'netCarbsG',
  ...EXTENDED_MICRO_KEYS,
  ...RDA_MICRO_KEYS,
  'note',
] as const;

const DAILY_SUMMARY_HEADERS = [
  'date',
  'logsCount',
  'calories',
  'caloriesTarget',
  'caloriesDelta',
  'proteinG',
  'proteinTargetG',
  'carbsG',
  'carbsTargetG',
  'fatG',
  'fatTargetG',
  'fiberG',
  'fiberTargetG',
  'netCarbsG',
  ...EXTENDED_MICRO_KEYS,
  'sodiumMg',
  'potassiumMg',
  'potassiumSodiumRatio',
  ...REMAINING_RDA_MICRO_KEYS,
] as const;

const WEIGHT_LOGS_HEADERS = [
  'date',
  'recordedAt',
  'id',
  'weightKg',
  'weightLb',
  'source',
  'note',
] as const;

function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const TWO_DIGITS = Array.from({ length: 100 }, (_, i) => (i < 10 ? `0${i}` : `${i}`));
const THREE_DIGITS = Array.from({ length: 1000 }, (_, i) =>
  i < 10 ? `00${i}` : i < 100 ? `0${i}` : `${i}`
);
let cachedIsoDayNum = -1;
let cachedIsoDayPrefix = '';
const sharedIsoDate = new Date(0);

function fastIsoTimestamp(ms: number | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
  if (ms >= 8.64e15) return new Date(ms).toISOString();
  const intMs = Math.trunc(ms);
  const dayNum = Math.floor(intMs / 86_400_000);
  if (dayNum !== cachedIsoDayNum) {
    sharedIsoDate.setTime(dayNum * 86_400_000);
    cachedIsoDayPrefix = sharedIsoDate.toISOString().slice(0, 11);
    cachedIsoDayNum = dayNum;
  }
  const rem = intMs - dayNum * 86_400_000;
  const secTotal = (rem / 1000) | 0;
  const millis = rem - secTotal * 1000;
  const hh = (secTotal / 3600) | 0;
  const mm = ((secTotal - hh * 3600) / 60) | 0;
  const ss = secTotal - hh * 3600 - mm * 60;
  return `${cachedIsoDayPrefix}${TWO_DIGITS[hh]}:${TWO_DIGITS[mm]}:${TWO_DIGITS[ss]}.${THREE_DIGITS[millis]}Z`;
}

/**
 * Escapes a single CSV cell according to RFC 4180 and neutralizes leading
 * spreadsheet formula-injection characters (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * on string values while preserving finite numeric literals (including negatives).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return '';
    }
    return value === 0 ? '0' : String(value);
  }

  const str = typeof value === 'string' ? value : String(value);
  const len = str.length;
  if (len === 0) return '';

  const c0 = str.charCodeAt(0);
  const isFormula = c0 === 61 || c0 === 43 || c0 === 45 || c0 === 64 || c0 === 9 || c0 === 13;
  let hasQuote = false;
  let needsQuotes = isFormula;

  for (let i = 0; i < len; i++) {
    const c = str.charCodeAt(i);
    if (c === 34) {
      hasQuote = true;
      needsQuotes = true;
      break;
    }
    if (c === 44 || c === 10 || c === 13) {
      needsQuotes = true;
    }
  }

  if (!needsQuotes) return str;
  const body = isFormula ? `'${str}` : str;
  return hasQuote ? `"${body.replace(/"/g, '""')}"` : `"${body}"`;
}

const FOOD_LOGS_HEADER_LINE = FOOD_LOGS_HEADERS.map(escapeCsvCell).join(',');
const DAILY_SUMMARY_HEADER_LINE = DAILY_SUMMARY_HEADERS.map(escapeCsvCell).join(',');
const WEIGHT_LOGS_HEADER_LINE = WEIGHT_LOGS_HEADERS.map(escapeCsvCell).join(',');

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function fmtCsvNum(v: unknown): string {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return '';
    return v === 0 ? '0' : String(v);
  }
  return escapeCsvCell(v);
}

function fmtOptMicro(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v === 0 ? ',0' : `,${v}`;
  }
  return ',';
}

/**
 * Builds a chronologically ordered, formula-safe CSV of all logged food entries.
 */
export function buildFoodLogsCsv(logs: FoodLogEntry[]): string {
  const src = logs ?? [];
  const n = src.length;
  if (n === 0) return FOOD_LOGS_HEADER_LINE;

  let isSorted = true;
  for (let i = 1; i < n; i++) {
    const a = src[i - 1];
    const b = src[i];
    if (
      a.date > b.date ||
      (a.date === b.date &&
        ((a.createdAt ?? 0) > (b.createdAt ?? 0) ||
          ((a.createdAt ?? 0) === (b.createdAt ?? 0) && a.id > b.id)))
    ) {
      isSorted = false;
      break;
    }
  }

  const ordered = isSorted
    ? src
    : [...src].sort(
        (a, b) =>
          cmpStr(a.date, b.date) ||
          (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
          cmpStr(a.id, b.id)
      );

  const lines = new Array<string>(n + 1);
  lines[0] = FOOD_LOGS_HEADER_LINE;

  for (let i = 0; i < n; i++) {
    const entry = ordered[i];
    const snap = entry.nutritionSnapshot;
    const carbs = Number.isFinite(snap?.carbs) ? snap.carbs : 0;
    const fiber = Number.isFinite(snap?.fiber) ? snap.fiber : 0;
    const netDiff = Math.round((carbs - fiber + Number.EPSILON) * 10) / 10;
    const netCarbsG = netDiff > 0 ? netDiff : 0;
    const m = snap?.micros;

    const microPart = m
      ? fmtOptMicro(m.sugarG) +
        fmtOptMicro(m.addedSugarG) +
        fmtOptMicro(m.saturatedFatG) +
        fmtOptMicro(m.cholesterolMg) +
        fmtOptMicro(m.caffeineMg) +
        fmtOptMicro(m.alcoholG) +
        fmtOptMicro(m.sodiumMg) +
        fmtOptMicro(m.potassiumMg) +
        fmtOptMicro(m.calciumMg) +
        fmtOptMicro(m.ironMg) +
        fmtOptMicro(m.magnesiumMg) +
        fmtOptMicro(m.zincMg) +
        fmtOptMicro(m.vitaminAMcg) +
        fmtOptMicro(m.vitaminCMg) +
        fmtOptMicro(m.vitaminDMcg) +
        fmtOptMicro(m.vitaminB6Mg) +
        fmtOptMicro(m.vitaminB12Mcg) +
        fmtOptMicro(m.folateMcg)
      : ',,,,,,,,,,,,,,,,,,';

    lines[i + 1] =
      `${escapeCsvCell(entry.date)},${fastIsoTimestamp(entry.createdAt)},` +
      `${escapeCsvCell(entry.id)},${escapeCsvCell(entry.name)},${escapeCsvCell(entry.source)},` +
      `${fmtCsvNum(entry.amount)},${escapeCsvCell(entry.unit)},` +
      `${fmtCsvNum(snap?.calories ?? 0)},${fmtCsvNum(snap?.protein ?? 0)},` +
      `${carbs === 0 ? '0' : carbs},${fmtCsvNum(snap?.fat ?? 0)},${fiber === 0 ? '0' : fiber},${netCarbsG}` +
      `${microPart},${entry.note ? escapeCsvCell(entry.note) : ''}`;
  }

  return lines.join('\n');
}

const SUMMARY_MICRO_ORDER = [
  ...EXTENDED_MICRO_KEYS,
  'sodiumMg',
  'potassiumMg',
  ...REMAINING_RDA_MICRO_KEYS,
] as const;

function safePosNum(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

/**
 * Builds a chronologically ordered CSV summarizing daily consumed macros, micros,
 * resolved weekday-cycling targets, calorie deltas, Net Carbs, and K:Na ratio.
 */
export function buildDailySummaryCsv(
  logs: FoodLogEntry[],
  goals: UserGoals
): string {
  const logsByDate = new Map<string, FoodLogEntry[]>();

  for (const entry of logs ?? []) {
    if (!entry?.date) continue;
    const bucket = logsByDate.get(entry.date);
    if (bucket) {
      bucket.push(entry);
    } else {
      logsByDate.set(entry.date, [entry]);
    }
  }

  const orderedDates = [...logsByDate.keys()].sort(cmpStr);
  const lines = new Array<string>(orderedDates.length + 1);
  lines[0] = DAILY_SUMMARY_HEADER_LINE;
  const microTotals = new Float64Array(SUMMARY_MICRO_ORDER.length);
  const extLen = EXTENDED_MICRO_KEYS.length;

  for (let i = 0; i < orderedDates.length; i++) {
    const date = orderedDates[i];
    const dayLogs = logsByDate.get(date)!;
    const dayGoals = resolveGoalsForDate(goals, date);

    let totalCal = 0;
    let totalPro = 0;
    let totalCarb = 0;
    let totalFat = 0;
    let totalFib = 0;
    microTotals.fill(0);

    for (let j = 0; j < dayLogs.length; j++) {
      const snap = dayLogs[j]?.nutritionSnapshot;
      if (!snap) continue;
      totalCal += safePosNum(snap.calories);
      totalPro += safePosNum(snap.protein);
      totalCarb += safePosNum(snap.carbs);
      totalFat += safePosNum(snap.fat);
      totalFib += safePosNum(snap.fiber);
      const m = snap.micros;
      if (m) {
        for (let k = 0; k < SUMMARY_MICRO_ORDER.length; k++) {
          const val = m[SUMMARY_MICRO_ORDER[k]];
          if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
            microTotals[k] += val;
          }
        }
      }
    }

    const calConsumed = Math.round(totalCal);
    const calTarget = Math.round(safePosNum(dayGoals.dailyCalories ?? 2000));
    const proConsumed = Math.round(totalPro * 10) / 10;
    const proTarget = Math.round(safePosNum(dayGoals.proteinG ?? 150) * 10) / 10;
    const carbConsumed = Math.round(totalCarb * 10) / 10;
    const carbTarget = Math.round(safePosNum(dayGoals.carbsG ?? 200) * 10) / 10;
    const fatConsumed = Math.round(totalFat * 10) / 10;
    const fatTarget = Math.round(safePosNum(dayGoals.fatG ?? 65) * 10) / 10;
    const fibConsumed = Math.round(totalFib * 10) / 10;
    const fibTarget = Math.round(safePosNum(dayGoals.fiberG ?? 30) * 10) / 10;
    const netCarbsG = Math.max(0, round1(carbConsumed - fibConsumed));

    const sodiumMg = Math.round(microTotals[extLen] * 10) / 10;
    const potassiumMg = Math.round(microTotals[extLen + 1] * 10) / 10;
    const potassiumSodiumRatio = sodiumMg > 0 ? round2(potassiumMg / sodiumMg) : '';

    let line =
      `${escapeCsvCell(date)},${dayLogs.length},` +
      `${calConsumed},${calTarget},${calConsumed - calTarget},` +
      `${proConsumed},${proTarget},${carbConsumed},${carbTarget},` +
      `${fatConsumed},${fatTarget},${fibConsumed},${fibTarget},${netCarbsG}`;

    for (let k = 0; k < extLen; k++) {
      line += `,${Math.round(microTotals[k] * 10) / 10}`;
    }
    line += `,${sodiumMg},${potassiumMg},${potassiumSodiumRatio}`;
    for (let k = extLen + 2; k < SUMMARY_MICRO_ORDER.length; k++) {
      line += `,${Math.round(microTotals[k] * 10) / 10}`;
    }
    lines[i + 1] = line;
  }

  return lines.join('\n');
}

/**
 * Builds a chronologically ordered, formula-safe CSV of weigh-in records.
 */
export function buildWeightLogsCsv(weights: WeightLogEntry[]): string {
  const ordered = [...(weights ?? [])].sort(
    (a, b) =>
      cmpStr(a.date, b.date) ||
      cmpStr(a.recordedAt, b.recordedAt) ||
      (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
      cmpStr(a.id, b.id)
  );

  const lines = new Array<string>(ordered.length + 1);
  lines[0] = WEIGHT_LOGS_HEADER_LINE;

  for (let i = 0; i < ordered.length; i++) {
    const entry = ordered[i];
    lines[i + 1] =
      `${escapeCsvCell(entry.date)},${escapeCsvCell(entry.recordedAt)},${escapeCsvCell(entry.id)},` +
      `${round2(entry.weightKg)},${round2(entry.weightKg * KG_TO_LB)},` +
      `${escapeCsvCell(entry.source)},${escapeCsvCell(entry.note ?? '')}`;
  }

  return lines.join('\n');
}
