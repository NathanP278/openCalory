import {
  resetServerCatalogCache,
  searchServerCatalog,
  lookupServerCatalogBarcode,
} from '@/lib/foods/server-catalog';
import { deduplicateSearchResults } from '@/lib/foods/dedup';

const QUERIES = [
  'egg',
  'white japanese rice',
  'chicken breast',
  'jollibee',
  'pandesal',
  'ramen',
  'olive oil',
  "ben & jerry's",
  'chiken brest',
  'banana',
  'salmon',
  'oatmeal',
  'bibimbap',
  'pad thai',
  'pho',
  'croissant',
  'avocado',
  'milk',
  'pork adobo',
  'tofu',
  'greek yogurt',
  'whey protein',
  'peanut butter',
  'sweet potato',
  'grilled salmon',
  'brown rice',
  'almond milk',
  'cottage cheese',
  'espresso',
  'scrambled eggs',
] as const;

async function main() {
  const warm = await searchServerCatalog('chicken', { limit: 20 });
  if (warm.length === 0) throw new Error('Catalog warmup failed');

  let checksum = 0;
  let totalItems = 0;

  // 12 uncached region/limit passes across 30 real queries = 360 live FTS5 + rank + dedup queries
  const regions = [undefined, 'US', 'PH', 'JP', 'GB', 'AU', 'CA', 'FR', 'DE', 'KR', 'SG', 'MY'] as const;
  for (let pass = 0; pass < regions.length; pass++) {
    const region = regions[pass];
    for (let i = 0; i < QUERIES.length; i++) {
      const items = await searchServerCatalog(QUERIES[i], { limit: 20, region });
      const deduped = deduplicateSearchResults(items);
      totalItems += deduped.length;
      for (let j = 0; j < Math.min(3, deduped.length); j++) {
        const item = deduped[j];
        checksum = (checksum * 31 + item.id.length + Math.round(item.nutrientsPerBasis.calories)) | 0;
      }
    }
  }

  // Hot LRU cache hits
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 0; i < QUERIES.length; i++) {
      const items = await searchServerCatalog(QUERIES[i], { limit: 20 });
      totalItems += items.length;
    }
  }

  const barcodeHit = await lookupServerCatalogBarcode('0000000000000');
  if (barcodeHit) checksum ^= 1;

  resetServerCatalogCache();
  console.log(`catalog-search items=${totalItems} checksum=${checksum}`);
}

await main();
