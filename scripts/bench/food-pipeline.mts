import type { FoodItem } from '@/types/nutrition';
import type { CatalogFoodInput } from '@/lib/foods/catalog-schema';
import { deduplicateCatalogRecords, deduplicateSearchResults } from '@/lib/foods/dedup';
import {
  buildCanonicalFoodKey,
  cleanFoodDisplayName,
  generateFoodAliases,
} from '@/lib/foods/name-normalizer';
import { enrichServingOptions } from '@/lib/foods/portion-enrichment';
import { estimateMissingStapleMicros, filterStaples } from '@/lib/foods/staples-search';
import { parseFoodCsv, parseFoodJson } from '@/lib/foods/csv-food-parser';
import { parseOffProduct } from '@/lib/foods/off-adapter';
import { mapUsdaFoodToFoodItem, type UsdaFoodPayload } from '@/lib/foods/usda-adapter';

const BASE_FOODS = [
  { name: 'Chicken, broilers or fryers, breast, meat only, raw', brand: '', cat: 'Poultry Products', cal: 120, pro: 22.5, carb: 0, fat: 2.6, fib: 0 },
  { name: 'Chicken, broilers or fryers, breast, meat only, cooked, grilled', brand: '', cat: 'Poultry Products', cal: 165, pro: 31, carb: 0, fat: 3.6, fib: 0 },
  { name: 'Egg, whole, raw, fresh', brand: '', cat: 'Dairy and Egg Products', cal: 143, pro: 12.6, carb: 0.7, fat: 9.5, fib: 0 },
  { name: 'Rice, white, short-grain, cooked', brand: '', cat: 'Cereal Grains and Pasta', cal: 130, pro: 2.4, carb: 28.7, fat: 0.2, fib: 0.3 },
  { name: 'Salmon, Atlantic, farmed, cooked, dry heat', brand: '', cat: 'Finfish and Shellfish Products', cal: 206, pro: 22.1, carb: 0, fat: 12.4, fib: 0 },
  { name: 'Oats, rolled, uncooked', brand: 'Quaker', cat: 'Breakfast Cereals', cal: 379, pro: 13.2, carb: 67.7, fat: 6.5, fib: 10.1 },
  { name: 'Banana, raw', brand: '', cat: 'Fruits and Fruit Juices', cal: 89, pro: 1.1, carb: 22.8, fat: 0.3, fib: 2.6 },
  { name: 'Avocado, raw, all commercial varieties', brand: '', cat: 'Fruits and Fruit Juices', cal: 160, pro: 2.0, carb: 8.5, fat: 14.7, fib: 6.7 },
  { name: 'Olive oil, extra virgin', brand: 'Bertolli', cat: 'Fats and Oils', cal: 884, pro: 0, carb: 0, fat: 100, fib: 0 },
  { name: 'Tofu, firm, prepared with calcium sulfate', brand: 'House Foods', cat: 'Legumes and Legume Products', cal: 144, pro: 17.3, carb: 2.8, fat: 8.7, fib: 2.3 },
  { name: 'Greek Yogurt, plain, nonfat', brand: 'Fage', cat: 'Dairy and Egg Products', cal: 59, pro: 10.2, carb: 3.6, fat: 0.4, fib: 0 },
  { name: 'Milk, whole, 3.25% milkfat, fluid', brand: '', cat: 'Dairy and Egg Products', cal: 61, pro: 3.2, carb: 4.8, fat: 3.3, fib: 0 },
  { name: 'Sweet potato, cooked, baked in skin', brand: '', cat: 'Vegetables and Vegetable Products', cal: 90, pro: 2.0, carb: 20.7, fat: 0.15, fib: 3.3 },
  { name: 'Broccoli, raw', brand: '', cat: 'Vegetables and Vegetable Products', cal: 34, pro: 2.8, carb: 6.6, fat: 0.4, fib: 2.6 },
  { name: 'Peanut butter, smooth style, with salt', brand: 'Skippy', cat: 'Legumes and Legume Products', cal: 588, pro: 25.1, carb: 20, fat: 50, fib: 6 },
  { name: 'Pork, cured, bacon, cooked, pan-fried', brand: '', cat: 'Pork Products', cal: 541, pro: 37, carb: 1.4, fat: 42, fib: 0 },
  { name: 'Bread, whole-wheat, commercially prepared', brand: 'Dave Killer', cat: 'Baked Products', cal: 247, pro: 13, carb: 41, fat: 3.4, fib: 7 },
  { name: 'Whey Protein Isolate, chocolate', brand: 'Optimum Nutrition', cat: 'Supplements', cal: 375, pro: 80, carb: 6, fat: 3, fib: 1 },
  { name: 'Cheese, cheddar', brand: 'Tillamook', cat: 'Dairy and Egg Products', cal: 403, pro: 24.9, carb: 1.3, fat: 33.1, fib: 0 },
  { name: 'Coffee, brewed, espresso, restaurant-prepared', brand: '', cat: 'Beverages', cal: 9, pro: 0.1, carb: 1.7, fat: 0.2, fib: 0 },
] as const;

const VARIANTS = ['', 'Organic', 'Fresh', 'Grade A', 'Choice', 'Select', 'Premium', 'Natural', 'Classic', 'Original', 'Light', 'Extra Lean', 'Boneless Skinless', 'Wild Caught', 'Grass Fed'] as const;

function buildDataset(): { compileInputs: CatalogFoodInput[]; staples: FoodItem[]; csvText: string; jsonText: string } {
  const compileInputs: CatalogFoodInput[] = [];
  const staples: FoodItem[] = [];
  const csvLines = ['name,brand,category,basis,servingUnit,servingSize,calories,protein,carbs,fat,fiber,sodiumMg,potassiumMg,calciumMg,ironMg,aliases'];
  const jsonItems: Array<Record<string, unknown>> = [];

  for (let i = 0; i < 1600; i++) {
    const base = BASE_FOODS[i % BASE_FOODS.length];
    const variant = VARIANTS[Math.floor(i / BASE_FOODS.length) % VARIANTS.length];
    const dupGroup = i % 3;
    const rawName = variant ? `${base.name}, ${variant}` : base.name;
    const clean = cleanFoodDisplayName(rawName, base.brand || undefined);
    const aliases = generateFoodAliases(rawName, clean);
    const tier = (dupGroup === 0 ? 1 : dupGroup === 1 ? 2 : 4) as 1 | 2 | 4;
    const source = dupGroup === 0 ? 'usda' : dupGroup === 1 ? 'catalog' : 'off';
    const barcode = i % 5 === 0 ? `00123456${String(10000 + (i % 120)).slice(-5)}` : null;

    const item: CatalogFoodInput = {
      id: `${source}:food-${i}`,
      barcode,
      source,
      sourceProvider: source,
      accuracyTier: tier,
      name: dupGroup === 2 ? `${clean} (Packaged)` : clean,
      brand: base.brand || undefined,
      category: base.cat,
      region: i % 4 === 0 ? 'PH' : 'US',
      basis: 'per100g',
      servingSize: 100,
      servingUnit: 'g',
      servingOptions: enrichServingOptions({ name: clean, category: base.cat, basis: 'per100g' }),
      aliases,
      nutrientsPerBasis: {
        calories: base.cal + (dupGroup === 2 ? 2 : 0),
        protein: base.pro,
        carbs: base.carb,
        fat: base.fat,
        fiber: base.fib,
      },
      micronutrientsPerBasis: dupGroup === 0 ? { sodiumMg: 65, potassiumMg: 250, ironMg: 1.1, calciumMg: 15 } : {},
      updatedAt: 1700000000000 + i,
    };
    compileInputs.push(item);
    if (i < 500) staples.push(item);
    if (i < 600) {
      csvLines.push(`"${clean.replace(/"/g, '""')}","${base.brand}","${base.cat}",per100g,g,100,${base.cal},${base.pro},${base.carb},${base.fat},${base.fib},65,250,15,1.1,"${aliases.slice(0, 2).join('|')}"`);
      jsonItems.push({
        id: `json:${i}`,
        name: clean,
        brand: base.brand || undefined,
        category: base.cat,
        basis: 'per100g',
        servingSize: 100,
        servingUnit: 'g',
        nutrientsPerBasis: { calories: base.cal, protein: base.pro, carbs: base.carb, fat: base.fat, fiber: base.fib },
        micronutrientsPerBasis: { sodiumMg: 65, potassiumMg: 250 },
        updatedAt: 1700000000000 + i,
      });
    }
  }

  return { compileInputs, staples, csvText: csvLines.join('\n'), jsonText: JSON.stringify({ foods: jsonItems }) };
}

function main() {
  const { compileInputs, staples, csvText, jsonText } = buildDataset();
  let checksum = 0;

  // 1. Compile-time cross-source deduplication (Pass A, B, C)
  for (let r = 0; r < 3; r++) {
    const deduped = deduplicateCatalogRecords(compileInputs);
    checksum = (checksum * 31 + deduped.foods.length + deduped.legacyAliases.size) | 0;
  }

  // 2. Runtime search result deduplication
  const searchBatch = staples.slice(0, 120);
  for (let r = 0; r < 40; r++) {
    const out = deduplicateSearchResults(searchBatch);
    checksum = (checksum * 31 + out.length) | 0;
  }

  // 3. Name normalization, canonical keys, aliases, portion enrichment, staple micro estimation
  for (let r = 0; r < 8; r++) {
    for (let i = 0; i < 400; i++) {
      const f = compileInputs[i];
      const clean = cleanFoodDisplayName(f.name, f.brand);
      const key = buildCanonicalFoodKey(clean, f.brand);
      const aliases = generateFoodAliases(f.name, clean, f.aliases);
      const opts = enrichServingOptions({ name: clean, category: f.category, basis: f.basis });
      const micros = estimateMissingStapleMicros(f);
      checksum = (checksum * 31 + key.length + aliases.length + opts.length + Math.round(micros.sugarG ?? 0)) | 0;
    }
  }

  // 4. Staples fuzzy & exact search
  const stapleQueries = ['chicken breast', 'grilled chicken breast', 'chiken brest', 'white rice', 'peanut buter', 'greek yogrt', 'salmon', 'avocado', 'oatmel', 'swet potato'];
  for (let r = 0; r < 25; r++) {
    for (const q of stapleQueries) {
      const hits = filterStaples(staples, q, 20);
      checksum = (checksum * 31 + hits.length + (hits[0]?.name.length ?? 0)) | 0;
    }
  }

  // 5. CSV & JSON bulk import parsing
  for (let r = 0; r < 4; r++) {
    const csvRes = parseFoodCsv(csvText);
    const jsonRes = parseFoodJson(jsonText);
    checksum = (checksum * 31 + csvRes.items.length + jsonRes.items.length) | 0;
  }

  // 6. USDA & OFF payload adapters
  const sampleUsda: UsdaFoodPayload = {
    fdcId: 171477,
    description: 'Chicken, broilers or fryers, breast, meat only, cooked, roasted',
    dataType: 'SR Legacy',
    servingSize: 100,
    servingSizeUnit: 'g',
    foodPortions: [
      { portionDescription: '1 cup, chopped or diced', gramWeight: 140, amount: 1 },
      { portionDescription: '1 breast', gramWeight: 172, amount: 1 },
    ],
    foodNutrients: [
      { nutrientId: 1008, value: 165, unitName: 'kcal' },
      { nutrientId: 1003, value: 31, unitName: 'g' },
      { nutrientId: 1004, value: 3.57, unitName: 'g' },
      { nutrientId: 1005, value: 0, unitName: 'g' },
      { nutrientId: 1079, value: 0, unitName: 'g' },
      { nutrientId: 1093, value: 74, unitName: 'mg' },
      { nutrientId: 1092, value: 256, unitName: 'mg' },
    ],
  };
  const sampleOff = {
    status: 1,
    product: {
      code: '0041196910759',
      product_name: 'Greek Yogurt Plain',
      brands: 'Fage',
      serving_size: '1 cup (170 g)',
      serving_quantity: 170,
      serving_quantity_unit: 'g',
      nutriments: {
        'energy-kcal_100g': 59,
        proteins_100g: 10.2,
        carbohydrates_100g: 3.6,
        fat_100g: 0.4,
        fiber_100g: 0,
        sodium_100g: 0.036,
        sugars_100g: 3.6,
        'saturated-fat_100g': 0.1,
      },
    },
  };
  for (let r = 0; r < 1000; r++) {
    const u = mapUsdaFoodToFoodItem(sampleUsda);
    const o = parseOffProduct('0041196910759', sampleOff);
    checksum = (checksum * 31 + u.name.length + (o?.servingOptions?.length ?? 0)) | 0;
  }

  console.log(`food-pipeline checksum=${checksum}`);
}

main();
