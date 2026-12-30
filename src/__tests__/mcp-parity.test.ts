// @vitest-environment node
// The MCP server (mcp/) is dependency-free plain JS, so it keeps its own copy of
// the portion and target math. These tests fail if it drifts from the app.
import { describe, expect, it } from 'vitest';
import { getServingOptionsForFood, scaleFoodByOption } from '@/lib/nutrition/scaling';
import { resolveGoalsForDate } from '@/lib/nutrition/goals';
import { resolveNewMealSlot } from '@/lib/nutrition/meal-category';
import type { FoodItem, UserGoals } from '@/types/nutrition';
import { mealSlotForHour, scaleFood, targetsForDate } from '../../mcp/lib.mjs';

const base = {
  id: 'f',
  name: 'Food',
  source: 'catalog' as const,
  nutrientsPerBasis: { calories: 165, protein: 31, carbs: 1.5, fat: 3.6, fiber: 0.4 },
  micronutrientsPerBasis: { sodiumMg: 74 },
  updatedAt: 0,
};

const foods: FoodItem[] = [
  { ...base, basis: 'per100g', servingSize: 100, servingUnit: 'g' },
  {
    ...base,
    basis: 'per100g',
    servingSize: 1,
    servingUnit: 'pc',
    servingOptions: [{ id: 'pc', label: 'pc (136g)', unit: 'pc', grams: 136 }],
  },
  { ...base, basis: 'per100ml', servingSize: 250, servingUnit: 'ml' },
  { ...base, basis: 'perServing', servingSize: 1, servingUnit: 'bar', servingWeightGrams: 60 },
];

describe('mcp portion math', () => {
  it.each(foods)('matches the app for $basis / $servingUnit', (food) => {
    for (const option of getServingOptionsForFood(food)) {
      for (const amount of [0.5, 1, 175]) {
        const app = scaleFoodByOption(food, amount, option);
        expect(scaleFood(food, amount, option.unit)).toEqual({ ...app.macros, micros: app.micros });
      }
    }
  });

  it('matches weekly cycling targets', () => {
    const day = (calories: number) => ({ calories, proteinG: 1, carbsG: 2, fatG: 3, fiberG: 4 });
    const goals = {
      id: 'active',
      dailyCalories: 2000,
      proteinG: 150,
      carbsG: 200,
      fatG: 65,
      fiberG: 30,
      micronutrientTargets: {},
      weeklyCyclingEnabled: true,
      weeklySchedule: {
        mon: day(1), tue: day(2), wed: day(3), thu: day(4), fri: day(5), sat: day(6), sun: day(7),
      },
      updatedAt: 1,
    } satisfies UserGoals;
    for (let d = 1; d <= 7; d++) {
      const date = `2020-01-0${d}`;
      expect(targetsForDate(goals, date)?.calories).toBe(resolveGoalsForDate(goals, date).dailyCalories);
    }
  });

  it('matches default meal slots', () => {
    for (let hour = 0; hour < 24; hour++) {
      expect(mealSlotForHour(hour)).toBe(resolveNewMealSlot(undefined, new Date(2020, 0, 1, hour).getTime()));
    }
  });
});
