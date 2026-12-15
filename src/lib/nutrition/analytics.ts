import { resolveGoalsForDate } from '@/lib/nutrition/goals';
import type { FoodLogEntry, UserGoals } from '@/types/nutrition';

export type RangeDays = 7 | 14 | 30 | 90;

export interface RangeDay {
  date: string;
  /** True when at least one log entry exists for the date. */
  logged: boolean;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  targetFiber: number;
}

export interface Rolling7dSummary {
  loggedDays: number;
  avgCalories: number;
  avgTargetCalories: number;
  /** Sum of (intake - target) over logged days in the last 7 days. */
  netBalance: number;
}

export interface RangeAnalytics {
  /** Every calendar day in range (oldest → endDate), logged or not. */
  days: RangeDay[];
  avgCalories: number;
  avgProtein: number;
  avgCarbs: number;
  avgFat: number;
  avgFiber: number;
  /** Mean per-day (cycling-aware) calorie target across ALL days in range. */
  avgTargetCalories: number;
  /** Intake minus target summed over logged days in the last 7 days; positive = above target. */
  weeklyNetBalance: number;
  /** Share of macro calories (4/4/9 kcal per g), 0-100, one decimal. All 0 when nothing logged. */
  macroPct: { protein: number; carbs: number; fat: number };
  proteinPerKg: number | null;
  fiberPer1000Kcal: number | null;
  rolling7dSummary: Rolling7dSummary;
}

export interface NutrientContributor {
  name: string;
  foodId: string;
  amount: number;
  sharePct: number;
  count: number;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function safePos(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

function parseUtcMs(date: string): number | null {
  if (typeof date !== 'string' || date.length !== 10) return null;
  if (date.charCodeAt(4) !== 45 || date.charCodeAt(7) !== 45) return null;
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  return Date.UTC(y, m - 1, d);
}

const ANALYTICS_TWO_DIGITS = Array.from({ length: 100 }, (_, i) => (i < 10 ? `0${i}` : `${i}`));
const ANALYTICS_MONTH_DAYS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const ANALYTICS_WEEKDAY_FROM_DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

function daysInMonthGregorian(y: number, m: number): number {
  if (m === 2 && ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0)) return 29;
  return ANALYTICS_MONTH_DAYS[m];
}

function formatYmd(y: number, m: number, d: number): string {
  const ys = y >= 1000 && y <= 9999 ? String(y) : String(y).padStart(4, '0');
  return `${ys}-${ANALYTICS_TWO_DIGITS[m]}-${ANALYTICS_TWO_DIGITS[d]}`;
}

/**
 * Range analytics over local-ISO calendar days.
 *
 * Intake averages (calories/macros/fiber) are taken over LOGGED days only, so skipped
 * days never drag the average toward zero. `days` still contains every day in range.
 * Targets are resolved per day (weekly cycling aware).
 */
export function computeRangeAnalytics(
  logs: FoodLogEntry[],
  goals: UserGoals,
  endDate: string,
  rangeDays: RangeDays,
  latestWeightKg?: number | null,
  trainingDates?: ReadonlySet<string>,
): RangeAnalytics {
  const endMs = parseUtcMs(endDate);
  const startMs = endMs !== null ? endMs - (rangeDays - 1) * 86_400_000 : null;
  let curY = 0;
  let curM = 0;
  let curD = 0;
  let curDow = 0;
  let startDateStr: string | null = null;
  let endDateIso = endDate;

  if (startMs !== null) {
    const startDt = new Date(startMs);
    curY = startDt.getUTCFullYear();
    curM = startDt.getUTCMonth() + 1;
    curD = startDt.getUTCDate();
    curDow = startDt.getUTCDay();
    startDateStr = formatYmd(curY, curM, curD);
    endDateIso = new Date(endMs!).toISOString().slice(0, 10);
  }

  // Single-pass macro accumulation per date (filters to active window when valid ISO range)
  const dayTotals = new Map<string, [number, number, number, number, number]>();
  const safeLogs = logs ?? [];
  for (let i = 0; i < safeLogs.length; i++) {
    const l = safeLogs[i];
    if (!l || typeof l.date !== 'string') continue;
    const dStr = l.date;
    if (startDateStr !== null && (dStr < startDateStr || dStr > endDateIso)) continue;
    const snap = l.nutritionSnapshot;
    let acc = dayTotals.get(dStr);
    if (!acc) {
      acc = [0, 0, 0, 0, 0];
      dayTotals.set(dStr, acc);
    }
    if (snap) {
      const c = snap.calories;
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) acc[0] += c;
      const p = snap.protein;
      if (typeof p === 'number' && Number.isFinite(p) && p > 0) acc[1] += p;
      const cb = snap.carbs;
      if (typeof cb === 'number' && Number.isFinite(cb) && cb > 0) acc[2] += cb;
      const f = snap.fat;
      if (typeof f === 'number' && Number.isFinite(f) && f > 0) acc[3] += f;
      const fb = snap.fiber;
      if (typeof fb === 'number' && Number.isFinite(fb) && fb > 0) acc[4] += fb;
    }
  }

  // Pre-resolve base, training, and weekday cycling targets once (zero per-day object clones)
  const baseCal = Math.round(safePos(goals?.dailyCalories ?? 2000));
  const basePro = round1(safePos(goals?.proteinG ?? 150));
  const baseCarbs = round1(safePos(goals?.carbsG ?? 200));
  const baseFat = round1(safePos(goals?.fatG ?? 65));
  const baseFiber = round1(safePos(goals?.fiberG ?? 30));

  const useTraining = Boolean(trainingDates && trainingDates.size > 0 && goals?.trainingDayCyclingEnabled);
  let tdCal = baseCal, tdPro = basePro, tdCarbs = baseCarbs, tdFat = baseFat, tdFiber = baseFiber;
  if (useTraining) {
    const tg = resolveGoalsForDate(goals, endDate, { isTrainingDay: true });
    tdCal = Math.round(safePos(tg.dailyCalories ?? 2000));
    tdPro = round1(safePos(tg.proteinG ?? 150));
    tdCarbs = round1(safePos(tg.carbsG ?? 200));
    tdFat = round1(safePos(tg.fatG ?? 65));
    tdFiber = round1(safePos(tg.fiberG ?? 30));
  }

  const useCycling = Boolean(goals?.weeklyCyclingEnabled && goals?.weeklySchedule);
  let weekCal: Int32Array | null = null;
  let weekPro: Float64Array | null = null;
  let weekCarbs: Float64Array | null = null;
  let weekFat: Float64Array | null = null;
  let weekFiber: Float64Array | null = null;
  if (useCycling) {
    weekCal = new Int32Array(7);
    weekPro = new Float64Array(7);
    weekCarbs = new Float64Array(7);
    weekFat = new Float64Array(7);
    weekFiber = new Float64Array(7);
    const sched = goals.weeklySchedule!;
    for (let dow = 0; dow < 7; dow++) {
      const row = sched[ANALYTICS_WEEKDAY_FROM_DOW[dow]];
      if (row) {
        weekCal[dow] = Math.round(safePos(Number.isFinite(row.calories) ? row.calories : (goals.dailyCalories ?? 2000)));
        weekPro[dow] = round1(safePos(Number.isFinite(row.proteinG) ? row.proteinG : (goals.proteinG ?? 150)));
        weekCarbs[dow] = round1(safePos(Number.isFinite(row.carbsG) ? row.carbsG : (goals.carbsG ?? 200)));
        weekFat[dow] = round1(safePos(Number.isFinite(row.fatG) ? row.fatG : (goals.fatG ?? 65)));
        weekFiber[dow] = round1(safePos(Number.isFinite(row.fiberG) ? row.fiberG : (goals.fiberG ?? 30)));
      } else {
        weekCal[dow] = baseCal;
        weekPro[dow] = basePro;
        weekCarbs[dow] = baseCarbs;
        weekFat[dow] = baseFat;
        weekFiber[dow] = baseFiber;
      }
    }
  }

  let fallbackTarget: { cal: number; pro: number; carbs: number; fat: number; fiber: number } | null = null;
  if (startMs === null && useCycling) {
    const fg = resolveGoalsForDate(goals, endDate, { isTrainingDay: false });
    fallbackTarget = {
      cal: Math.round(safePos(fg.dailyCalories ?? 2000)),
      pro: round1(safePos(fg.proteinG ?? 150)),
      carbs: round1(safePos(fg.carbsG ?? 200)),
      fat: round1(safePos(fg.fatG ?? 65)),
      fiber: round1(safePos(fg.fiberG ?? 30)),
    };
  }

  const days = new Array<RangeDay>(rangeDays);
  let loggedCount = 0;
  let sumCal = 0;
  let sumPro = 0;
  let sumCarbs = 0;
  let sumFat = 0;
  let sumFiber = 0;
  let sumTargetCal = 0;

  let last7LoggedCount = 0;
  let last7Cal = 0;
  let last7TargetCal = 0;
  let netBalance = 0;
  const last7Start = Math.max(0, rangeDays - 7);
  const useFastStep = startMs !== null && curY >= 1000 && curY <= 9998;

  for (let idx = 0; idx < rangeDays; idx++) {
    let date: string;
    let dow = curDow;
    if (useFastStep) {
      date = formatYmd(curY, curM, curD);
      curD++;
      if (curD > daysInMonthGregorian(curY, curM)) {
        curD = 1;
        curM++;
        if (curM > 12) {
          curM = 1;
          curY++;
        }
      }
      curDow = curDow === 6 ? 0 : curDow + 1;
    } else if (endMs !== null) {
      const offset = idx - (rangeDays - 1);
      const dt = new Date(endMs + offset * 86_400_000);
      date = dt.toISOString().slice(0, 10);
      dow = dt.getUTCDay();
    } else {
      date = endDate;
    }

    const acc = dayTotals.get(date);
    const isLogged = acc !== undefined;

    let targetCalories: number;
    let targetProtein: number;
    let targetCarbs: number;
    let targetFat: number;
    let targetFiber: number;

    if (useTraining && trainingDates!.has(date)) {
      targetCalories = tdCal;
      targetProtein = tdPro;
      targetCarbs = tdCarbs;
      targetFat = tdFat;
      targetFiber = tdFiber;
    } else if (useCycling) {
      if (startMs !== null) {
        targetCalories = weekCal![dow];
        targetProtein = weekPro![dow];
        targetCarbs = weekCarbs![dow];
        targetFat = weekFat![dow];
        targetFiber = weekFiber![dow];
      } else {
        targetCalories = fallbackTarget!.cal;
        targetProtein = fallbackTarget!.pro;
        targetCarbs = fallbackTarget!.carbs;
        targetFat = fallbackTarget!.fat;
        targetFiber = fallbackTarget!.fiber;
      }
    } else {
      targetCalories = baseCal;
      targetProtein = basePro;
      targetCarbs = baseCarbs;
      targetFat = baseFat;
      targetFiber = baseFiber;
    }

    const calories = isLogged ? Math.round(acc[0]) : 0;
    const protein = isLogged ? round1(acc[1]) : 0;
    const carbs = isLogged ? round1(acc[2]) : 0;
    const fat = isLogged ? round1(acc[3]) : 0;
    const fiber = isLogged ? round1(acc[4]) : 0;

    days[idx] = {
      date,
      logged: isLogged,
      calories,
      protein,
      carbs,
      fat,
      fiber,
      targetCalories,
      targetProtein,
      targetCarbs,
      targetFat,
      targetFiber,
    };

    sumTargetCal += targetCalories;
    if (isLogged) {
      loggedCount++;
      sumCal += calories;
      sumPro += protein;
      sumCarbs += carbs;
      sumFat += fat;
      sumFiber += fiber;
    }
    if (idx >= last7Start) {
      last7TargetCal += targetCalories;
      if (isLogged) {
        last7LoggedCount++;
        last7Cal += calories;
        netBalance += calories - targetCalories;
      }
    }
  }

  const avgCalories = loggedCount > 0 ? sumCal / loggedCount : 0;
  const avgProtein = loggedCount > 0 ? sumPro / loggedCount : 0;
  const avgCarbs = loggedCount > 0 ? sumCarbs / loggedCount : 0;
  const avgFat = loggedCount > 0 ? sumFat / loggedCount : 0;
  const avgFiber = loggedCount > 0 ? sumFiber / loggedCount : 0;
  const avgTargetCalories = rangeDays > 0 ? sumTargetCal / rangeDays : 0;
  const last7Len = rangeDays - last7Start;

  const rolling7dSummary: Rolling7dSummary = {
    loggedDays: last7LoggedCount,
    avgCalories: last7LoggedCount > 0 ? last7Cal / last7LoggedCount : 0,
    avgTargetCalories: last7Len > 0 ? last7TargetCal / last7Len : 0,
    netBalance,
  };

  const pKcal = avgProtein * 4;
  const cKcal = avgCarbs * 4;
  const fKcal = avgFat * 9;
  const macroKcal = pKcal + cKcal + fKcal;
  const macroPct =
    macroKcal > 0
      ? {
          protein: round1((pKcal / macroKcal) * 100),
          carbs: round1((cKcal / macroKcal) * 100),
          fat: round1((fKcal / macroKcal) * 100),
        }
      : { protein: 0, carbs: 0, fat: 0 };

  const weight = isFiniteNum(latestWeightKg) && latestWeightKg > 0
    ? latestWeightKg
    : isFiniteNum(goals?.profile?.weightKg) && goals.profile!.weightKg > 0
      ? goals.profile!.weightKg
      : null;
  const proteinPerKg = weight !== null && loggedCount > 0 ? avgProtein / weight : null;
  const fiberPer1000Kcal = avgCalories > 0 ? (avgFiber / avgCalories) * 1000 : null;

  return {
    days,
    avgCalories,
    avgProtein,
    avgCarbs,
    avgFat,
    avgFiber,
    avgTargetCalories,
    weeklyNetBalance: netBalance,
    macroPct,
    proteinPerKg,
    fiberPer1000Kcal,
    rolling7dSummary,
  };
}

/**
 * Ranks foods by total contribution of a nutrient (macro key such as `protein`, or a
 * micro key such as `sodiumMg`), grouped by foodId, descending by amount.
 *
 * `sharePct` is relative to the FULL total across all contributors, so when `limit`
 * truncates the list the returned shares sum to less than 100 (remainder = the rest).
 * Without truncation they sum to 100.
 */
export function computeNutrientContributors(
  logs: FoodLogEntry[],
  nutrientKey: string,
  limit?: number,
): NutrientContributor[] {
  const groups = new Map<string, NutrientContributor>();
  let total = 0;
  for (const l of logs ?? []) {
    const snap = l?.nutritionSnapshot as unknown as
      | (Record<string, unknown> & { micros?: Record<string, unknown> })
      | undefined;
    if (!snap) continue;
    const raw = snap.micros && nutrientKey in snap.micros ? snap.micros[nutrientKey] : snap[nutrientKey];
    if (!isFiniteNum(raw) || raw <= 0) continue;
    total += raw;
    const g = groups.get(l.foodId);
    if (g) {
      g.amount += raw;
      g.count += 1;
    } else {
      groups.set(l.foodId, { name: l.name, foodId: l.foodId, amount: raw, sharePct: 0, count: 1 });
    }
  }
  if (total <= 0) return [];
  const sorted = [...groups.values()]
    .map((g) => ({ ...g, sharePct: (g.amount / total) * 100 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  return isFiniteNum(limit) && limit >= 0 ? sorted.slice(0, limit) : sorted;
}

/**
 * Current streak counts consecutive logged days ending at the last dot. If the final
 * dot (today) is not yet logged it is skipped rather than breaking the streak.
 * `dots` must be ascending by date.
 */
export function computeLoggingStreak(
  dots: Array<{ date: string; hasLogs: boolean }>,
): { currentStreak: number; loggedCount: number; consistencyPct: number } {
  const list = dots ?? [];
  const loggedCount = list.filter((d) => d.hasLogs).length;
  let i = list.length - 1;
  if (i >= 0 && !list[i].hasLogs) i -= 1;
  let currentStreak = 0;
  while (i >= 0 && list[i].hasLogs) {
    currentStreak += 1;
    i -= 1;
  }
  const consistencyPct = list.length > 0 ? Math.round((loggedCount / list.length) * 100) : 0;
  return { currentStreak, loggedCount, consistencyPct };
}
