// Dependency-free client and nutrition math for the openCalory MCP server.
// Everything goes through the app's own HTTP API, so auth, schema validation,
// tombstones and LOCAL_ONLY behave exactly as they do for the PWA.
import { randomUUID } from 'node:crypto';

export const MACROS = ['calories', 'protein', 'carbs', 'fat', 'fiber'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const positive = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

export function todayIso(timeZone, now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function mealSlotForHour(hour) {
  if (hour >= 5 && hour < 9) return 'breakfast';
  if (hour >= 11 && hour < 14) return 'lunch';
  if (hour >= 17 && hour < 21) return 'dinner';
  return 'snack';
}

function currentHour(timeZone, now = new Date()) {
  return Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: timeZone || undefined, hour: '2-digit', hourCycle: 'h23' }).format(now)
  );
}

/** Scale a FoodItem (or recipe) to `amount` of `unit`. Throws instead of guessing. */
export function scaleFood(food, amount, unit) {
  const basis = food.basis;
  const servingUnit = food.servingUnit || 'serving';
  const wanted = (unit || '').trim().toLowerCase();
  const option = (food.servingOptions || []).find((o) => String(o.unit).toLowerCase() === wanted);
  const metric = wanted === 'g' || wanted === 'ml';
  let factor;

  if (basis === 'per100g' || basis === 'per100ml') {
    const gramsPerUnit = metric ? 1 : positive(option?.grams);
    if (!gramsPerUnit) throw new Error(unitError(food, unit));
    factor = (amount * gramsPerUnit) / 100;
  } else {
    const servingGrams =
      positive(food.servingWeightGrams) ||
      positive((food.servingOptions || []).find((o) => o.unit === food.servingUnit)?.grams);
    if (metric) {
      if (!servingGrams) throw new Error(unitError(food, unit));
      factor = amount / servingGrams;
    } else if (wanted === servingUnit.toLowerCase() || wanted === 'serving') {
      factor = amount / (positive(food.servingSize) || 1);
    } else if (positive(option?.grams) && servingGrams) {
      factor = (amount * option.grams) / servingGrams;
    } else {
      throw new Error(unitError(food, unit));
    }
  }

  const scaled = {};
  for (const key of MACROS) scaled[key] = round2(positive(food.nutrientsPerBasis?.[key]) * factor);
  const micros = {};
  for (const [key, value] of Object.entries(food.micronutrientsPerBasis || {})) {
    if (typeof value === 'number') micros[key] = round2(positive(value) * factor);
  }
  return { ...scaled, micros };
}

export function unitsFor(food) {
  const units = new Set((food.servingOptions || []).map((o) => o.unit));
  if (food.basis === 'per100g') units.add('g');
  else if (food.basis === 'per100ml') units.add('ml');
  else {
    units.add(food.servingUnit || 'serving');
    if (positive(food.servingWeightGrams)) units.add('g');
  }
  return [...units];
}

function unitError(food, unit) {
  return `Unit "${unit}" can't be converted for "${food.name}". Use one of: ${unitsFor(food).join(', ')}.`;
}

export function recipeAsFood(recipe) {
  return {
    id: `recipe:${recipe.id}`,
    name: recipe.name,
    source: 'recipe',
    basis: recipe.basis,
    servingSize: recipe.basis === 'perServing' ? 1 : 100,
    servingUnit: recipe.basis === 'perServing' ? 'serving' : 'g',
    servingWeightGrams:
      recipe.basis === 'perServing' && recipe.defaultServings > 0
        ? positive(recipe.cookedWeightGrams || recipe.totalGrams) / recipe.defaultServings || undefined
        : undefined,
    nutrientsPerBasis: recipe.nutrientsPerBasis,
    micronutrientsPerBasis: recipe.micronutrientsPerBasis,
  };
}

/** Targets for one date: training day first, then weekly cycling, then the flat goals. */
export function targetsForDate(goals, date, isTrainingDay = false) {
  if (!goals) return null;
  const flat = {
    calories: goals.dailyCalories,
    protein: goals.proteinG,
    carbs: goals.carbsG,
    fat: goals.fatG,
    fiber: goals.fiberG,
  };
  let day = null;
  if (isTrainingDay && goals.trainingDayCyclingEnabled && goals.trainingDayTargets) {
    day = goals.trainingDayTargets;
  } else if (goals.weeklyCyclingEnabled && goals.weeklySchedule) {
    day = goals.weeklySchedule[WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]];
  }
  if (!day) return flat;
  return {
    calories: day.calories,
    protein: day.proteinG,
    carbs: day.carbsG,
    fat: day.fatG,
    fiber: day.fiberG,
  };
}

export function sumEntries(entries) {
  const totals = Object.fromEntries(MACROS.map((k) => [k, 0]));
  for (const e of entries) {
    for (const k of MACROS) totals[k] = round2(totals[k] + positive(e.nutritionSnapshot?.[k]));
  }
  return totals;
}

function compactEntry(e) {
  const { micros, ...macros } = e.nutritionSnapshot;
  void micros;
  return {
    id: e.id,
    meal: e.mealSlot ?? 'log',
    name: e.name,
    amount: e.amount,
    unit: e.unit,
    ...macros,
    ...(e.note ? { note: e.note } : {}),
  };
}

export function createTracker(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetch ?? fetch;
  const base = new URL(env.OPENCALORY_URL || 'http://localhost:3000');
  const accessKey = (env.OPENCALORY_ACCESS_KEY || '').trim();
  const timeZone = (env.OPENCALORY_TIMEZONE || '').trim();
  const readOnly = env.OPENCALORY_READ_ONLY === 'true';
  const searched = new Map();

  if (base.protocol !== 'https:' && !LOOPBACK.has(base.hostname) && accessKey) {
    throw new Error('Refusing to send OPENCALORY_ACCESS_KEY over plain HTTP to a remote host. Use an https URL.');
  }
  const root = base.href.replace(/\/+$/, '');

  async function api(path, init = {}) {
    const headers = { ...(init.body ? { 'Content-Type': 'application/json' } : {}) };
    if (accessKey) headers.Authorization = `Bearer ${accessKey}`;
    let res;
    try {
      res = await fetchImpl(`${root}${path}`, { ...init, headers, signal: AbortSignal.timeout(30_000) });
    } catch (err) {
      throw new Error(`Could not reach openCalory at ${root}: ${err.message}`);
    }
    const body = await res.json().catch(() => null);
    if (res.status === 401) throw new Error('openCalory rejected the key. Set OPENCALORY_ACCESS_KEY to your SYNC_ACCESS_KEY.');
    if (!res.ok || !body || body.ok === false) {
      throw new Error(`openCalory ${path.split('?')[0]} failed (${res.status}): ${body?.error ?? 'unexpected response'}`);
    }
    return body;
  }

  async function snapshot() {
    const body = await api('/api/db/sync');
    return { configured: body.configured, mode: body.mode, label: body.label, tables: body.tables, counts: body.counts };
  }

  async function writable() {
    if (readOnly) throw new Error('This server is read-only (OPENCALORY_READ_ONLY=true).');
    const data = await snapshot();
    if (!data.configured) {
      throw new Error('openCalory is on ephemeral storage, so writes would be lost. Set TURSO_DATABASE_URL on the server first.');
    }
    return data;
  }

  const mutate = (table, op, payload) =>
    api('/api/db/sync', { method: 'POST', body: JSON.stringify({ action: 'mutate', table, op, ...payload }) });

  const dateOrToday = (date) => {
    if (date === undefined) return todayIso(timeZone);
    if (!isIsoDate(date)) throw new Error(`Invalid date "${date}". Use YYYY-MM-DD.`);
    return date;
  };

  function findById(rows, id, label) {
    const row = rows.find((r) => r.id === id);
    if (!row) throw new Error(`No ${label} with id "${id}".`);
    return row;
  }

  function daySummary(tables, date) {
    const entries = tables.foodLogs.filter((e) => e.date === date);
    const goals = tables.userGoals.find((g) => g.id === 'active');
    const isTrainingDay = (tables.trainingDays ?? []).some((d) => d.date === date && d.sessionCount > 0);
    const totals = sumEntries(entries);
    const targets = targetsForDate(goals, date, isTrainingDay);
    const remaining = targets
      ? Object.fromEntries(MACROS.map((k) => [k, round2(targets[k] - totals[k])]))
      : null;
    return { date, totals, targets, remaining, isTrainingDay, entries };
  }

  return {
    async getStatus() {
      const s = await snapshot();
      return { url: root, storage: s.label, persistent: s.configured, readOnly, counts: s.counts, today: todayIso(timeZone) };
    },

    async getDay({ date } = {}) {
      const { tables } = await snapshot();
      const day = daySummary(tables, dateOrToday(date));
      return { ...day, entries: day.entries.map(compactEntry) };
    },

    async getHistory({ endDate, days = 7 } = {}) {
      const { tables } = await snapshot();
      const end = dateOrToday(endDate);
      const rows = [];
      for (let i = days - 1; i >= 0; i--) {
        const { entries, date, totals, targets } = daySummary(tables, addDays(end, -i));
        rows.push({ date, logged: entries.length, ...totals, targetCalories: targets?.calories ?? null });
      }
      const logged = rows.filter((r) => r.logged > 0);
      const averages = logged.length
        ? Object.fromEntries(MACROS.map((k) => [k, round2(logged.reduce((s, r) => s + r[k], 0) / logged.length)]))
        : null;
      return { days: rows, daysLogged: logged.length, averagesOverLoggedDays: averages };
    },

    async searchFoods({ query, limit = 10 }) {
      const { tables } = await snapshot();
      const q = query.trim().toLowerCase();
      const mine = [...tables.customRecipes.map(recipeAsFood), ...tables.foodsCache].filter((f) =>
        `${f.name} ${f.brand ?? ''}`.toLowerCase().includes(q)
      );
      let catalog = [];
      let warning;
      try {
        const res = await api(`/api/foods/search?q=${encodeURIComponent(query)}&limit=${limit}`);
        catalog = res.items ?? [];
        warning = res.partialError;
      } catch (err) {
        warning = err.message;
      }
      const seen = new Set();
      const items = [...mine, ...catalog]
        .filter((f) => !seen.has(f.id) && seen.add(f.id))
        .slice(0, limit)
        .map((f) => {
          searched.set(f.id, f);
          const { micros, ...per } = { ...f.nutrientsPerBasis };
          void micros;
          return { foodId: f.id, name: f.name, brand: f.brand, source: f.source, basis: f.basis, units: unitsFor(f), per };
        });
      return { items, ...(warning ? { warning } : {}) };
    },

    async logFood({ foodId, amount, unit, name, calories, protein, carbs, fat, fiber, date, meal, note }) {
      const data = await writable();
      const day = dateOrToday(date);
      let entry;
      if (foodId) {
        const food =
          searched.get(foodId) ??
          [...data.tables.customRecipes.map(recipeAsFood), ...data.tables.foodsCache].find((f) => f.id === foodId);
        if (!food) throw new Error(`Unknown foodId "${foodId}". Call search_foods first.`);
        if (!positive(amount) || !unit) throw new Error('amount and unit are required with foodId.');
        entry = {
          foodId: food.id,
          name: food.name,
          source: food.source,
          amount,
          unit,
          nutritionSnapshot: scaleFood(food, amount, unit),
        };
      } else {
        if (!name || calories === undefined) throw new Error('Pass either foodId + amount + unit, or name + calories.');
        entry = {
          foodId: `quick-add-${randomUUID()}`,
          name,
          source: 'quick_add',
          amount: 1,
          unit: 'serving',
          nutritionSnapshot: {
            calories,
            protein: protein ?? 0,
            carbs: carbs ?? 0,
            fat: fat ?? 0,
            fiber: fiber ?? 0,
            micros: {},
          },
        };
      }
      const full = {
        id: randomUUID(),
        date: day,
        mealSlot: meal || mealSlotForHour(currentHour(timeZone)),
        ...entry,
        ...(note ? { note } : {}),
        createdAt: Date.now(),
      };
      await mutate('foodLogs', 'put', { values: [full] });
      return { logged: compactEntry(full), date: day };
    },

    async updateLogEntry({ id, scale, date, meal, note, name, ...macros }) {
      const { tables } = await writable();
      const current = findById(tables.foodLogs, id, 'log entry');
      const next = { ...current, nutritionSnapshot: { ...current.nutritionSnapshot } };
      if (scale !== undefined) {
        next.amount = round2(current.amount * scale);
        for (const k of MACROS) next.nutritionSnapshot[k] = round2(current.nutritionSnapshot[k] * scale);
        next.nutritionSnapshot.micros = Object.fromEntries(
          Object.entries(current.nutritionSnapshot.micros ?? {}).map(([k, v]) => [k, round2(v * scale)])
        );
      }
      for (const k of MACROS) if (macros[k] !== undefined) next.nutritionSnapshot[k] = macros[k];
      if (date !== undefined) next.date = dateOrToday(date);
      if (meal !== undefined) next.mealSlot = meal;
      if (note !== undefined) next.note = note;
      if (name !== undefined) next.name = name;
      await mutate('foodLogs', 'put', { values: [next] });
      return { updated: compactEntry(next), date: next.date };
    },

    async deleteLogEntry({ id }) {
      const { tables } = await writable();
      const current = findById(tables.foodLogs, id, 'log entry');
      await mutate('foodLogs', 'delete', { keys: [id] });
      return { deleted: compactEntry(current), date: current.date };
    },

    async getWeightHistory({ limit = 30 } = {}) {
      const { tables } = await snapshot();
      return {
        weights: tables.weightLogs
          .slice(0, limit)
          .map(({ id, date, weightKg, source, note }) => ({ id, date, weightKg, weightLb: round2(weightKg * 2.2046226218), source, note })),
      };
    },

    async logWeight({ weight, unit, date, note }) {
      await writable();
      const day = dateOrToday(date);
      const now = Date.now();
      const entry = {
        id: randomUUID(),
        date: day,
        weightKg: round2(unit === 'lb' ? weight / 2.2046226218 : weight),
        source: 'manual',
        recordedAt: day === todayIso(timeZone) ? new Date(now).toISOString() : `${day}T12:00:00.000Z`,
        createdAt: now,
        updatedAt: now,
        ...(note ? { note } : {}),
      };
      await mutate('weightLogs', 'put', { values: [entry] });
      return { logged: entry };
    },

    async deleteWeight({ id }) {
      const { tables } = await writable();
      const current = findById(tables.weightLogs, id, 'weigh-in');
      await mutate('weightLogs', 'delete', { keys: [id] });
      return { deleted: current };
    },

    async getGoals() {
      const { tables } = await snapshot();
      return { goals: tables.userGoals.find((g) => g.id === 'active') ?? null };
    },

    async setGoals({ calories, protein, carbs, fat, fiber }) {
      const { tables } = await writable();
      const current = tables.userGoals.find((g) => g.id === 'active');
      // Without a synced row we would have to invent the other targets and overwrite
      // whatever the app holds locally, so require all of them.
      if (!current && [calories, protein, carbs, fat, fiber].some((v) => v === undefined)) {
        throw new Error('No goals synced yet. Pass calories, protein, carbs, fat and fiber, or set goals in the app first.');
      }
      const next = {
        micronutrientTargets: {},
        ...current,
        id: 'active',
        dailyCalories: calories ?? current.dailyCalories,
        proteinG: protein ?? current.proteinG,
        carbsG: carbs ?? current.carbsG,
        fatG: fat ?? current.fatG,
        fiberG: fiber ?? current.fiberG,
        targetMode: 'custom',
        updatedAt: Date.now(),
      };
      await mutate('userGoals', 'put', { values: [next] });
      return {
        goals: next,
        ...(next.weeklyCyclingEnabled
          ? { warning: 'Weekly calorie cycling is on, so the per-weekday schedule still overrides these. Change it in the app.' }
          : {}),
      };
    },
  };
}
