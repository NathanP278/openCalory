import type { FoodLogEntry, UserGoals } from '@/types/nutrition';
import { DEFAULT_RDA_MICROS } from '@/lib/nutrition/goals';

export type AdherenceStatus = 'under' | 'near' | 'over';

export interface MacroMetric {
  consumed: number;
  target: number;
  remaining: number;
  delta: number;
  percent: number;      // Clamped to 0..100 (ergonomic for progress bar widths)
  rawPercent: number;   // Unclamped percentage vs target (e.g. 110%)
  status: AdherenceStatus;
  overTarget: boolean;
}

export interface MicroMetric {
  key: string;
  name: string;
  unit: string;
  category: 'mineral' | 'vitamin' | 'extended';
  consumed: number;
  target: number;
  remaining: number;
  delta: number;
  percent: number;      // Clamped to 0..100
  rawPercent: number;   // Unclamped
  status: AdherenceStatus;
  overTarget: boolean;
}

export interface MicronutrientMeta {
  key: string;
  name: string;
  unit: string;
  category: 'mineral' | 'vitamin' | 'extended';
}

export interface DailySummary {
  calories: MacroMetric;
  protein: MacroMetric;
  carbs: MacroMetric;
  fat: MacroMetric;
  fiber: MacroMetric;
  netCarbsG: number;
  potassiumSodiumRatio: number | null;
  micros: Record<string, MicroMetric>;
  logsCount: number;
}

export const RDA_MICRONUTRIENT_METADATA: Record<string, MicronutrientMeta> = {
  sodiumMg: { key: 'sodiumMg', name: 'Sodium', unit: 'mg', category: 'mineral' },
  potassiumMg: { key: 'potassiumMg', name: 'Potassium', unit: 'mg', category: 'mineral' },
  calciumMg: { key: 'calciumMg', name: 'Calcium', unit: 'mg', category: 'mineral' },
  ironMg: { key: 'ironMg', name: 'Iron', unit: 'mg', category: 'mineral' },
  magnesiumMg: { key: 'magnesiumMg', name: 'Magnesium', unit: 'mg', category: 'mineral' },
  zincMg: { key: 'zincMg', name: 'Zinc', unit: 'mg', category: 'mineral' },
  vitaminAMcg: { key: 'vitaminAMcg', name: 'Vitamin A', unit: 'mcg', category: 'vitamin' },
  vitaminCMg: { key: 'vitaminCMg', name: 'Vitamin C', unit: 'mg', category: 'vitamin' },
  vitaminDMcg: { key: 'vitaminDMcg', name: 'Vitamin D', unit: 'mcg', category: 'vitamin' },
  vitaminB6Mg: { key: 'vitaminB6Mg', name: 'Vitamin B6', unit: 'mg', category: 'vitamin' },
  vitaminB12Mcg: { key: 'vitaminB12Mcg', name: 'Vitamin B12', unit: 'mcg', category: 'vitamin' },
  folateMcg: { key: 'folateMcg', name: 'Folate', unit: 'mcg', category: 'vitamin' },
};

export const EXTENDED_NUTRIENT_METADATA: Record<string, MicronutrientMeta> = {
  sugarG: { key: 'sugarG', name: 'Sugar', unit: 'g', category: 'extended' },
  addedSugarG: { key: 'addedSugarG', name: 'Added Sugar', unit: 'g', category: 'extended' },
  saturatedFatG: { key: 'saturatedFatG', name: 'Saturated Fat', unit: 'g', category: 'extended' },
  cholesterolMg: { key: 'cholesterolMg', name: 'Cholesterol', unit: 'mg', category: 'extended' },
  caffeineMg: { key: 'caffeineMg', name: 'Caffeine', unit: 'mg', category: 'extended' },
  alcoholG: { key: 'alcoholG', name: 'Alcohol', unit: 'g', category: 'extended' },
};

export const DEFAULT_EXTENDED_TARGETS: Record<string, number> = {
  saturatedFatG: 20,
  addedSugarG: 50,
  cholesterolMg: 300,
  caffeineMg: 400,
  sugarG: 0,
  alcoholG: 0,
};

export function getMicronutrientMeta(key: string): MicronutrientMeta {
  if (RDA_MICRONUTRIENT_METADATA[key]) {
    return RDA_MICRONUTRIENT_METADATA[key];
  }
  if (EXTENDED_NUTRIENT_METADATA[key]) {
    return EXTENDED_NUTRIENT_METADATA[key];
  }

  // Graceful fallback for non-RDA or custom micronutrient keys
  const isVitamin = key.toLowerCase().includes('vitamin') || key.toLowerCase().includes('folate');
  const unit = key.endsWith('Mcg') ? 'mcg' : key.endsWith('Mg') ? 'mg' : 'g';
  const name = key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^(.)/, (s) => s.toUpperCase())
    .replace(/(Mg|Mcg|G)$/i, '')
    .trim();

  return {
    key,
    name,
    unit,
    category: isVitamin ? 'vitamin' : 'mineral',
  };
}

function safeNum(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || Number.isNaN(val)) {
    return 0;
  }
  return Math.max(0, val);
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function computeMetric(
  rawConsumed: number,
  rawTarget: number,
  isInteger = false
): {
  consumed: number;
  target: number;
  remaining: number;
  delta: number;
  percent: number;
  rawPercent: number;
  status: AdherenceStatus;
  overTarget: boolean;
} {
  const safeC = safeNum(rawConsumed);
  const safeT = safeNum(rawTarget);

  const consumed = isInteger ? Math.round(safeC) : round1(safeC);
  const target = isInteger ? Math.round(safeT) : round1(safeT);

  const delta = isInteger ? consumed - target : round1(consumed - target);
  const remaining = Math.max(0, isInteger ? target - consumed : round1(target - consumed));

  const rawPercent = target > 0 ? Math.round((consumed / target) * 100) : 0;
  const percent = Math.min(100, Math.max(0, rawPercent));

  const overTarget = consumed > target;
  let status: AdherenceStatus;
  if (overTarget) {
    status = 'over';
  } else if (target > 0 && consumed >= target * 0.9) {
    status = 'near';
  } else {
    status = 'under';
  }

  return {
    consumed,
    target,
    remaining,
    delta,
    percent,
    rawPercent,
    status,
    overTarget,
  };
}

const STD_MICRO_KEYS = [
  ...Object.keys(DEFAULT_RDA_MICROS),
  ...Object.keys(EXTENDED_NUTRIENT_METADATA),
];
const STD_MICRO_COUNT = STD_MICRO_KEYS.length;
const STD_MICRO_INDEX = new Map<string, number>(STD_MICRO_KEYS.map((k, i) => [k, i]));
const STD_MICRO_META: MicronutrientMeta[] = STD_MICRO_KEYS.map((k) => getMicronutrientMeta(k));
const STD_MICRO_DEFAULTS = new Float64Array(
  STD_MICRO_KEYS.map((k) => DEFAULT_RDA_MICROS[k] ?? DEFAULT_EXTENDED_TARGETS[k] ?? 0)
);
const stdMicroScratch = new Float64Array(STD_MICRO_COUNT);

function buildMicroMetricDirect(meta: MicronutrientMeta, rawConsumed: number, rawTarget: number): MicroMetric {
  const safeC = typeof rawConsumed === 'number' && Number.isFinite(rawConsumed) && rawConsumed > 0 ? rawConsumed : 0;
  const safeT = typeof rawTarget === 'number' && Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : 0;
  const consumed = Math.round(safeC * 10) / 10;
  const target = Math.round(safeT * 10) / 10;
  const delta = Math.round((consumed - target) * 10) / 10;
  const rem = Math.round((target - consumed) * 10) / 10;
  const remaining = rem > 0 ? rem : 0;
  const rawPercent = target > 0 ? Math.round((consumed / target) * 100) : 0;
  const percent = rawPercent > 100 ? 100 : rawPercent < 0 ? 0 : rawPercent;
  const overTarget = consumed > target;
  const status: AdherenceStatus = overTarget ? 'over' : target > 0 && consumed >= target * 0.9 ? 'near' : 'under';
  return {
    key: meta.key,
    name: meta.name,
    unit: meta.unit,
    category: meta.category,
    consumed,
    target,
    remaining,
    delta,
    percent,
    rawPercent,
    status,
    overTarget,
  };
}

/**
 * Aggregates daily logs against user targets into non-punitive, adherence-neutral metrics.
 */
export function aggregateDailySummary(
  logs: FoodLogEntry[] = [],
  goals?: Partial<UserGoals> | null
): DailySummary {
  const safeLogs = Array.isArray(logs) ? logs : [];

  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let totalFiber = 0;
  stdMicroScratch.fill(0);
  let extraMicrosSum: Record<string, number> | null = null;

  for (let i = 0; i < safeLogs.length; i++) {
    const snap = safeLogs[i]?.nutritionSnapshot;
    if (!snap) continue;

    const c = snap.calories;
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) totalCalories += c;
    const p = snap.protein;
    if (typeof p === 'number' && Number.isFinite(p) && p > 0) totalProtein += p;
    const cb = snap.carbs;
    if (typeof cb === 'number' && Number.isFinite(cb) && cb > 0) totalCarbs += cb;
    const f = snap.fat;
    if (typeof f === 'number' && Number.isFinite(f) && f > 0) totalFat += f;
    const fb = snap.fiber;
    if (typeof fb === 'number' && Number.isFinite(fb) && fb > 0) totalFiber += fb;

    const m = snap.micros;
    if (m && typeof m === 'object') {
      for (const k in m) {
        if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
        const v = m[k];
        if (v === undefined) continue;
        const sv = typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
        const idx = STD_MICRO_INDEX.get(k);
        if (idx !== undefined) {
          stdMicroScratch[idx] += sv;
        } else {
          if (!extraMicrosSum) extraMicrosSum = {};
          extraMicrosSum[k] = (extraMicrosSum[k] ?? 0) + sv;
        }
      }
    }
  }

  // Safe goal targets
  const targetCalories = goals?.dailyCalories ?? 2000;
  const targetProtein = goals?.proteinG ?? 150;
  const targetCarbs = goals?.carbsG ?? 200;
  const targetFat = goals?.fatG ?? 65;
  const targetFiber = goals?.fiberG ?? 30;
  const microTargets = goals?.micronutrientTargets ?? DEFAULT_RDA_MICROS;

  const caloriesMetric = computeMetric(totalCalories, targetCalories, true);
  const proteinMetric = computeMetric(totalProtein, targetProtein, false);
  const carbsMetric = computeMetric(totalCarbs, targetCarbs, false);
  const fatMetric = computeMetric(totalFat, targetFat, false);
  const fiberMetric = computeMetric(totalFiber, targetFiber, false);

  const micros: Record<string, MicroMetric> = {};
  for (let i = 0; i < STD_MICRO_COUNT; i++) {
    const key = STD_MICRO_KEYS[i];
    const targetVal = microTargets?.[key];
    const target = targetVal !== undefined ? targetVal : STD_MICRO_DEFAULTS[i];
    micros[key] = buildMicroMetricDirect(STD_MICRO_META[i], stdMicroScratch[i], target);
  }

  if (microTargets && microTargets !== DEFAULT_RDA_MICROS) {
    for (const key in microTargets) {
      if (!Object.prototype.hasOwnProperty.call(microTargets, key) || STD_MICRO_INDEX.has(key)) continue;
      const meta = getMicronutrientMeta(key);
      const consumed = extraMicrosSum?.[key] ?? 0;
      const target = microTargets[key] ?? 0;
      micros[key] = buildMicroMetricDirect(meta, consumed, target);
    }
  }
  if (extraMicrosSum) {
    for (const key in extraMicrosSum) {
      if (!Object.prototype.hasOwnProperty.call(extraMicrosSum, key) || key in micros) continue;
      const meta = getMicronutrientMeta(key);
      micros[key] = buildMicroMetricDirect(meta, extraMicrosSum[key], 0);
    }
  }

  const netCarbsG = Math.max(0, round1(carbsMetric.consumed - fiberMetric.consumed));
  const sodiumMg = micros.sodiumMg?.consumed ?? 0;
  const potassiumMg = micros.potassiumMg?.consumed ?? 0;
  const potassiumSodiumRatio = sodiumMg > 0 ? round2(potassiumMg / sodiumMg) : null;

  return {
    calories: caloriesMetric,
    protein: proteinMetric,
    carbs: carbsMetric,
    fat: fatMetric,
    fiber: fiberMetric,
    netCarbsG,
    potassiumSodiumRatio,
    micros,
    logsCount: safeLogs.length,
  };
}
