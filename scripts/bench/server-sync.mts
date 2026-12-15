import {
  applyTableMutation,
  getAllCentralTables,
  resetServerDbForTests,
  syncCentralTables,
} from '@/lib/db/server-db';
import { DEFAULT_RDA_MICROS } from '@/lib/nutrition/goals';
import type { FoodItem, FoodLogEntry, PinnedFood, UserGoals, WeightLogEntry } from '@/types/nutrition';

// Force in-memory SQLite mode so benchmark is 100% isolated & disposable
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';
delete process.env.TURSO_DATABASE_URL;
delete process.env.DATABASE_URL;

function buildPayload() {
  const startMs = Date.UTC(2025, 0, 1);
  const foodLogs: FoodLogEntry[] = [];
  const foodsCache: FoodItem[] = [];
  const weightLogs: WeightLogEntry[] = [];
  const pinnedFoods: PinnedFood[] = [];

  for (let i = 0; i < 120; i++) {
    foodsCache.push({
      id: `food:${i}`,
      source: 'catalog',
      name: `Sample Food ${i}`,
      basis: 'per100g',
      servingSize: 100,
      servingUnit: 'g',
      nutrientsPerBasis: { calories: 150 + i, protein: 12, carbs: 18, fat: 4, fiber: 2 },
      micronutrientsPerBasis: { sodiumMg: 100, potassiumMg: 250 },
      updatedAt: startMs + i * 1000,
    });
  }
  for (let i = 0; i < 300; i++) {
    const iso = new Date(startMs + (i % 90) * 86_400_000).toISOString().slice(0, 10);
    foodLogs.push({
      id: `log:${i}`,
      date: iso,
      mealSlot: 'lunch',
      foodId: `food:${i % 120}`,
      name: `Sample Food ${i % 120}`,
      source: 'catalog',
      amount: 150,
      unit: 'g',
      nutritionSnapshot: {
        calories: 225,
        protein: 18,
        carbs: 27,
        fat: 6,
        fiber: 3,
        micros: { sodiumMg: 150, potassiumMg: 375 },
      },
      createdAt: startMs + i * 60_000,
    });
  }
  for (let i = 0; i < 90; i++) {
    const iso = new Date(startMs + i * 86_400_000).toISOString().slice(0, 10);
    weightLogs.push({
      id: `w:${i}`,
      date: iso,
      weightKg: 78 - i * 0.02,
      source: 'manual',
      recordedAt: `${iso}T07:00:00.000Z`,
      createdAt: startMs + i * 86_400_000,
      updatedAt: startMs + i * 86_400_000,
    });
  }
  for (let i = 0; i < 25; i++) {
    pinnedFoods.push({ id: `food:food:${i}`, kind: 'food', refId: `food:${i}`, pinnedAt: startMs + i * 1000 });
  }
  const userGoals: UserGoals[] = [
    {
      id: 'active',
      dailyCalories: 2100,
      proteinG: 165,
      carbsG: 210,
      fatG: 65,
      fiberG: 30,
      micronutrientTargets: { ...DEFAULT_RDA_MICROS },
      mealSlots: [],
      updatedAt: startMs + 1000,
    },
  ];
  return { foodLogs, foodsCache, customRecipes: [], userGoals, weightLogs, pinnedFoods, tombstones: [] };
}

async function main() {
  resetServerDbForTests();
  const payload = buildPayload();
  let checksum = 0;

  await syncCentralTables(payload, 'replace');

  for (let r = 0; r < 12; r++) {
    const merged = await syncCentralTables(payload, 'merge');
    checksum = (checksum * 31 + merged.counts.foodLogs + merged.counts.foodsCache + merged.counts.weightLogs) | 0;
  }

  for (let r = 0; r < 12; r++) {
    const all = await getAllCentralTables();
    checksum = (checksum * 31 + all.counts.foodLogs + all.counts.pinnedFoods) | 0;
  }

  for (let r = 0; r < 20; r++) {
    await applyTableMutation({ table: 'foodLogs', op: 'put', values: payload.foodLogs.slice(0, 10) });
  }

  resetServerDbForTests();
  console.log(`server-sync checksum=${checksum}`);
}

await main();
