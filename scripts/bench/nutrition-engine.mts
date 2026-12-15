import type { CustomRecipe, FoodItem, FoodLogEntry, PinnedFood, UserGoals, WeightLogEntry } from '@/types/nutrition';
import { aggregateDailySummary } from '@/lib/nutrition/daily-summary';
import { computeNutrientContributors, computeRangeAnalytics } from '@/lib/nutrition/analytics';
import { computeAdaptiveTdee, buildWeeklyCheckInProposal } from '@/lib/nutrition/adaptive-tdee';
import { buildCyclingPreset, DEFAULT_RDA_MICROS } from '@/lib/nutrition/goals';
import { scaleFoodByOption, parseHouseholdServingText } from '@/lib/nutrition/scaling';
import { computeRecentEntries, computeFrequentEntries, computePinnedEntries, searchCustomRecipes } from '@/lib/foods/search-history';
import { buildDailySummaryCsv, buildFoodLogsCsv, buildWeightLogsCsv } from '@/lib/db/csv-export';
import { computeRecipeNutrition } from '@/lib/recipes/recipe-builder';

function buildFixture() {
  const baseTargets = { calories: 2300, proteinG: 175, carbsG: 245, fatG: 70, fiberG: 32 };
  const goals: UserGoals = {
    id: 'active',
    dailyCalories: 2300,
    proteinG: 175,
    carbsG: 245,
    fatG: 70,
    fiberG: 32,
    micronutrientTargets: { ...DEFAULT_RDA_MICROS },
    mealSlots: [],
    weeklyCyclingEnabled: true,
    weeklySchedule: buildCyclingPreset(baseTargets, 'training_split'),
    trainingDayCyclingEnabled: true,
    weightUnit: 'kg',
    profile: {
      sex: 'male',
      age: 29,
      weightKg: 78,
      heightCm: 178,
      activityMultiplier: 1.55,
      goalDeltaKcal: -300,
      proteinPerKg: 2.2,
    },
    updatedAt: 1730000000000,
  };

  const foods: FoodItem[] = [];
  const foodsById = new Map<string, FoodItem>();
  for (let i = 0; i < 80; i++) {
    const f: FoodItem = {
      id: `food:${i}`,
      source: 'catalog',
      name: i % 2 === 0 ? `Chicken Breast Style ${i}` : `Jasmine Rice Bowl ${i}`,
      basis: 'per100g',
      servingSize: 100,
      servingUnit: 'g',
      servingOptions: [
        { id: 'cup', label: 'cup (158g)', unit: 'cup', grams: 158, defaultAmount: 1 },
        { id: 'g', label: 'g', unit: 'g', grams: 1, defaultAmount: 100 },
        { id: 'oz', label: 'oz', unit: 'oz', grams: 28.35, defaultAmount: 1 },
      ],
      nutrientsPerBasis: { calories: 140 + (i % 50) * 4, protein: 12 + (i % 20), carbs: 15 + (i % 35), fat: 3 + (i % 12), fiber: 1.5 + (i % 6) },
      micronutrientsPerBasis: {
        sodiumMg: 120 + i * 3,
        potassiumMg: 260 + i * 5,
        calciumMg: 35 + i,
        ironMg: 1.2 + (i % 5) * 0.3,
        magnesiumMg: 28 + (i % 15),
        zincMg: 1.1 + (i % 4) * 0.2,
        vitaminAMcg: 40 + i,
        vitaminCMg: 8 + (i % 12),
        vitaminDMcg: 0.8 + (i % 3) * 0.4,
        vitaminB6Mg: 0.3,
        vitaminB12Mcg: 0.5,
        folateMcg: 35,
        sugarG: 3.5,
        addedSugarG: 0.5,
        saturatedFatG: 1.1,
        cholesterolMg: 35,
        caffeineMg: i % 10 === 0 ? 45 : 0,
        alcoholG: 0,
      },
      updatedAt: 1730000000000,
    };
    foods.push(f);
    foodsById.set(f.id, f);
  }

  const startMs = Date.UTC(2025, 0, 1);
  const foodLogs: FoodLogEntry[] = [];
  const weights: WeightLogEntry[] = [];
  const trainingDates = new Set<string>();

  for (let d = 0; d < 240; d++) {
    const iso = new Date(startMs + d * 86_400_000).toISOString().slice(0, 10);
    if (d % 2 === 0) trainingDates.add(iso);
    if (d % 2 === 0 || d > 180) {
      weights.push({
        id: `w:${d}`,
        date: iso,
        weightKg: 81.5 - d * 0.018 + ((d % 5) - 2) * 0.12,
        source: 'manual',
        recordedAt: `${iso}T07:30:00.000Z`,
        createdAt: startMs + d * 86_400_000 + 27_000_000,
        updatedAt: startMs + d * 86_400_000 + 27_000_000,
      });
    }
    const mealCount = 5;
    for (let m = 0; m < mealCount; m++) {
      const f = foods[(d * 5 + m) % foods.length];
      const scaled = scaleFoodByOption(f, 150, f.servingOptions![1]);
      foodLogs.push({
        id: `log:${d}:${m}`,
        date: iso,
        mealSlot: m === 0 ? 'breakfast' : m === 1 ? 'lunch' : m === 2 ? 'dinner' : 'snack',
        foodId: f.id,
        name: f.name,
        source: 'catalog',
        amount: 150,
        unit: 'g',
        nutritionSnapshot: { ...scaled.macros, micros: scaled.micros },
        createdAt: startMs + d * 86_400_000 + (m + 8) * 3_600_000,
      });
    }
  }

  const recipes: CustomRecipe[] = [];
  const recipesById = new Map<string, CustomRecipe>();
  for (let r = 0; r < 40; r++) {
    const ingredients = foods.slice(r % 20, (r % 20) + 5).map((f) => ({
      foodId: f.id,
      name: f.name,
      amount: 100,
      unit: 'g',
      gramWeight: 100,
      nutritionSnapshot: { ...f.nutrientsPerBasis, micros: f.micronutrientsPerBasis },
    }));
    const computed = computeRecipeNutrition({ ingredients, basis: 'perServing', defaultServings: 2 });
    const rec: CustomRecipe = {
      id: `rec:${r}`,
      name: `Meal Prep Bowl ${r}`,
      ingredients,
      basis: 'perServing',
      totalGrams: computed.totalGrams,
      nutrientsPerBasis: computed.nutrientsPerBasis,
      micronutrientsPerBasis: computed.micronutrientsPerBasis,
      defaultServings: 2,
      createdAt: startMs + r * 86_400_000,
    };
    recipes.push(rec);
    recipesById.set(rec.id, rec);
  }

  const pins: PinnedFood[] = foods.slice(0, 20).map((f, idx) => ({
    id: `food:${f.id}`,
    kind: 'food',
    refId: f.id,
    pinnedAt: startMs + idx * 1000,
  }));

  const today = new Date(startMs + 239 * 86_400_000).toISOString().slice(0, 10);
  return { goals, foods, foodsById, foodLogs, weights, trainingDates, recipes, recipesById, pins, today };
}

function main() {
  const { goals, foods, foodsById, foodLogs, weights, trainingDates, recipes, recipesById, pins, today } = buildFixture();
  let checksum = 0;

  // 1. Range analytics (7D, 30D, 90D)
  for (let r = 0; r < 200; r++) {
    const a90 = computeRangeAnalytics(foodLogs, goals, today, 90, 77.2, trainingDates);
    const a30 = computeRangeAnalytics(foodLogs, goals, today, 30, 77.2, trainingDates);
    const contrib = computeNutrientContributors(foodLogs.slice(-150), 'protein', 10);
    checksum = (checksum * 31 + Math.round(a90.avgCalories) + Math.round(a30.avgProtein) + contrib.length) | 0;
  }

  // 2. Daily summary aggregation
  const daySlice = foodLogs.slice(-35);
  for (let r = 0; r < 1600; r++) {
    const summary = aggregateDailySummary(daySlice, goals);
    checksum = (checksum * 31 + summary.calories.consumed + Math.round(summary.micros.sodiumMg.consumed)) | 0;
  }

  // 3. Adaptive TDEE + weekly check-in
  for (let r = 0; r < 300; r++) {
    const tdee = computeAdaptiveTdee({ weights, foodLogs, goals, today });
    const prop = buildWeeklyCheckInProposal(goals, tdee, Date.UTC(2025, 8, 1));
    checksum = (checksum * 31 + tdee.tdeeSeries.length + Math.round(prop?.proposedCalories ?? 0)) | 0;
  }

  // 4. Search history (Recents / Frequent / Pinned / Recipes)
  const history500 = foodLogs.slice(-500);
  for (let r = 0; r < 250; r++) {
    const rec = computeRecentEntries(history500, foodsById, recipesById, 25);
    const freq = computeFrequentEntries(history500, foodsById, recipesById, 60, 25);
    const pinned = computePinnedEntries(pins, foodsById, recipesById, history500);
    const rHits = searchCustomRecipes(recipes, 'meal prep chicken', 12);
    checksum = (checksum * 31 + rec.length + freq.length + pinned.length + rHits.length) | 0;
  }

  // 5. Scaling & portion parsing
  const portionStrings = ['1 1/2 cups (240g)', '2 large eggs', '1/2 tbsp', '3 slices (84 g)', '1 bowl', '2 fl. oz.'];
  for (let r = 0; r < 600; r++) {
    for (let i = 0; i < foods.length; i++) {
      const s = scaleFoodByOption(foods[i], 1.5, foods[i].servingOptions![0]);
      checksum = (checksum * 31 + Math.round(s.macros.calories)) | 0;
    }
    for (const p of portionStrings) {
      const parsed = parseHouseholdServingText(p);
      if (parsed) checksum = (checksum * 31 + Math.round(parsed.count * 10)) | 0;
    }
  }

  // 6. CSV Exports
  for (let r = 0; r < 40; r++) {
    const c1 = buildFoodLogsCsv(foodLogs);
    const c2 = buildDailySummaryCsv(foodLogs, goals);
    const c3 = buildWeightLogsCsv(weights);
    checksum = (checksum * 31 + c1.length + c2.length + c3.length) | 0;
  }

  console.log(`nutrition-engine checksum=${checksum}`);
}

main();
