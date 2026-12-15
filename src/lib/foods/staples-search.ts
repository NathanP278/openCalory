import type { FoodItem, Micronutrients } from '@/types/nutrition';
import { searchClientCatalog } from '@/lib/foods/client-catalog';
import { PREP_MODIFIERS as BASE_PREP } from '@/lib/foods/fts-query';

let cachedStaples: FoodItem[] | null = null;

interface IndexedFoodTokens {
  nameLower: string;
  nameNorm: string;
  brandNorm: string;
  combinedNorm: string;
  compactName: string;
  compactCombined: string;
  nameTokens: string[];
  brandTokens: string[];
}

const foodTokenCache = new WeakMap<FoodItem, IndexedFoodTokens>();

const PREP_MODIFIERS = new Set([...BASE_PREP, 'slice', 'whole']);
const SUBPART_PENALTY = new Set([
  'leaves', 'leaf', 'peel', 'skin', 'powder', 'flour', 'juice', 'syrup', 'canned', 'pickled',
  'dried', 'dehydrated', 'freeze', 'frozen', 'infant', 'baby', 'formula', 'bran', 'germ', 'starch',
  'breaded', 'battered', 'tenders', 'nuggets', 'candied', 'raab', 'stuffed', 'imitation', 'smoked',
  'cured', 'salted', 'sweetened', 'flavored', 'paste', 'sauce', 'soup', 'stalks', 'chinese',
]);
const COOKED_MODIFIERS = new Set([
  'grilled', 'steamed', 'boiled', 'baked', 'roasted', 'fried', 'seared', 'sauteed', 'poached',
  'scrambled', 'mashed', 'cooked',
]);

const CORE_RDA_MICRONUTRIENT_KEYS = [
  'sodiumMg', 'potassiumMg', 'calciumMg', 'ironMg', 'magnesiumMg', 'zincMg',
  'vitaminAMcg', 'vitaminCMg', 'vitaminDMcg', 'vitaminB6Mg', 'vitaminB12Mcg', 'folateMcg',
] as const;

export const TRACKED_MICRONUTRIENT_KEYS = [
  ...CORE_RDA_MICRONUTRIENT_KEYS,
  'sugarG', 'addedSugarG', 'saturatedFatG', 'cholesterolMg', 'caffeineMg', 'alcoholG',
] as const;

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

const SUGAR_HIGH_RE = /\b(fruit|apple|banana|orange|mango|grape|berry|strawberry|blueberry|pineapple|watermelon|peach|pear|plum|cherry|papaya|guava|juice|soda|cola|sprite|royal|sarsi|honey|syrup|sugar|candy|chocolate|cake|cookie|ice cream|halo-halo|flan|donut|pastry|jam|jelly|sweet|sundae|float|shake|mocha|latte|caramel)\b/;
const SUGAR_DAIRY_RE = /\b(milk|yogurt|curd|whey)\b/;
const SUGAR_MED_RE = /\b(tomato|carrot|onion|beet|pepper|squash|corn|pea|sauce|ketchup|bbq|teriyaki|tocino|longganisa|tapa|adobo|bread|pandesal|bun|roll|cereal|granola|mcmuffin|burger)\b/;
const ADDED_SUGAR_RE = /\b(sweetened|soda|cola|sprite|royal|sarsi|candy|chocolate|cake|cookie|ice cream|halo-halo|flan|donut|pastry|syrup|jam|jelly|sundae|float|shake|mocha|caramel|cereal|granola|tocino|bbq|ketchup)\b/;
const SAT_FAT_HIGH_RE = /\b(butter|cheese|cream|milk|yogurt|coconut|beef|steak|burger|pork|bacon|sausage|ham|longganisa|tocino|lechon|sisig|crispy|fried|chickenjoy|mcmuffin|mcdo|jollibee|chowking|kfc|chocolate|lard|tallow|ghee|egg)\b/;
const CHOL_EGG_RE = /\b(egg|mcmuffin|kwek|balut)\b/;
const CHOL_ORGAN_RE = /\b(liver|giblet|kidney|heart|shrimp|prawn|squid|calamari|crab|oyster|clam)\b/;
const CHOL_ANIMAL_RE = /\b(chicken|turkey|duck|beef|steak|veal|pork|ham|bacon|sausage|lamb|goat|venison|fish|salmon|tuna|cod|tilapia|bangus|galunggong|sardine|mackerel|trout|halibut|milk|cheese|butter|cream|yogurt|ice cream|mcdo|jollibee|kfc|chowking|burger|chickenjoy|adobo|sinigang|sisig|lechon|tapa|tocino|longganisa)\b/;

const CAFFEINE_RULES: ReadonlyArray<readonly [RegExp, number]> = [
  [/\bespresso\b/, 212],
  [/\b(coffee|mocha|latte|cappuccino|americano|macchiato|brew)\b/, 45],
  [/\b(energy drink|red bull|monster|cobra|sting)\b/, 32],
  [/\b(tea|matcha|chai)\b/, 20],
  [/\b(cola|coke|pepsi|mountain dew)\b/, 10],
  [/\b(chocolate|cocoa|cacao|milo|ovaltine)\b/, 12],
];

const ALCOHOL_RULES: ReadonlyArray<readonly [RegExp, number]> = [
  [/\b(gin|rum|vodka|whiskey|whisky|tequila|brandy|liquor)\b/, 33],
  [/\b(wine|sangria|sake|champagne|prosecco)\b/, 10],
  [/\b(beer|ale|lager|stout|cider|san miguel|red horse)\b/, 4],
];

function matchFirstRate(text: string, rules: ReadonlyArray<readonly [RegExp, number]>): number {
  for (const [re, rate] of rules) if (re.test(text)) return rate;
  return 0;
}

function getPerServingWeightGrams(item: FoodItem): number | undefined {
  if (item.basis !== 'perServing') return undefined;
  if (typeof item.servingWeightGrams === 'number' && Number.isFinite(item.servingWeightGrams) && item.servingWeightGrams > 0) {
    return item.servingWeightGrams;
  }
  const unitLower = (item.servingUnit ?? '').trim().toLowerCase();
  if ((unitLower === 'g' || unitLower === 'ml') && Number.isFinite(item.servingSize) && item.servingSize > 0) {
    return item.servingSize;
  }
  const opt = item.servingOptions?.find((o) => o.unit === item.servingUnit && o.grams > 0);
  if (opt) {
    const count = Number.isFinite(item.servingSize) && item.servingSize > 0 ? item.servingSize : 1;
    return opt.grams * count;
  }
  return undefined;
}

/** Deterministically estimates missing extended nutrients while preserving stored values. */
export function estimateMissingStapleMicros(item: FoodItem): Micronutrients {
  const existing: Micronutrients = { ...(item.micronutrientsPerBasis ?? {}) };
  const { protein = 0, carbs = 0, fat = 0, fiber = 0 } = item.nutrientsPerBasis ?? {};
  const netCarbs = Math.max(0, carbs - fiber);
  const text = `${item.brand ?? ''} ${item.name ?? ''}`.toLowerCase();
  const servingWeight = getPerServingWeightGrams(item);
  const densityScale = item.basis === 'perServing' && servingWeight && servingWeight > 0 ? servingWeight / 100 : 1;

  if (typeof existing.sugarG !== 'number') {
    const ratio = netCarbs <= 0 ? 0
      : SUGAR_HIGH_RE.test(text) ? 0.65
      : SUGAR_DAIRY_RE.test(text) ? 0.75
      : SUGAR_MED_RE.test(text) ? 0.15 : 0.05;
    existing.sugarG = ratio > 0 ? round2(Math.min(netCarbs, netCarbs * ratio)) : 0;
  }
  if (typeof existing.addedSugarG !== 'number') {
    const s = existing.sugarG ?? 0;
    existing.addedSugarG = s > 0 && ADDED_SUGAR_RE.test(text) ? round2(s * 0.75) : 0;
  }
  if (typeof existing.saturatedFatG !== 'number') {
    existing.saturatedFatG = fat <= 0 ? 0 : round2(Math.min(fat, fat * (SAT_FAT_HIGH_RE.test(text) ? 0.38 : 0.18)));
  }
  if (typeof existing.cholesterolMg !== 'number') {
    existing.cholesterolMg = CHOL_EGG_RE.test(text)
      ? round2(Math.max(120 * densityScale, protein * 14))
      : CHOL_ORGAN_RE.test(text)
        ? round2(Math.max(140 * densityScale, protein * 7.5))
        : CHOL_ANIMAL_RE.test(text)
          ? round2(Math.max(10 * densityScale, protein * 3.2 + fat * 1.1))
          : 0;
  }
  if (typeof existing.caffeineMg !== 'number') {
    const rate = matchFirstRate(text, CAFFEINE_RULES);
    existing.caffeineMg = rate > 0 ? round2(rate * densityScale) : 0;
  }
  if (typeof existing.alcoholG !== 'number') {
    const rate = matchFirstRate(text, ALCOHOL_RULES);
    existing.alcoholG = rate > 0 ? round2(rate * densityScale) : 0;
  }
  return existing;
}

const hydrateStapleList = (items: FoodItem[]): FoodItem[] =>
  items.map((item) => ({ ...item, micronutrientsPerBasis: estimateMissingStapleMicros(item) }));

function getFoodTokens(item: FoodItem): IndexedFoodTokens {
  const cached = foodTokenCache.get(item);
  if (cached) return cached;
  const nameLower = (item.name || '').toLowerCase();
  const brandLower = (item.brand || '').toLowerCase();
  const nameNorm = nameLower.replace(/['’.,()-]/g, ' ').replace(/\s+/g, ' ').trim();
  const brandNorm = brandLower.replace(/['’.,()-]/g, ' ').replace(/\s+/g, ' ').trim();
  const combinedNorm = brandNorm ? `${brandNorm} ${nameNorm}` : nameNorm;
  const indexed: IndexedFoodTokens = {
    nameLower, nameNorm, brandNorm, combinedNorm,
    compactName: nameNorm.replace(/[^a-z0-9]/g, ''),
    compactCombined: combinedNorm.replace(/[^a-z0-9]/g, ''),
    nameTokens: nameNorm.split(/[\s/]+/).filter(Boolean),
    brandTokens: brandNorm.split(/[\s/]+/).filter(Boolean),
  };
  foodTokenCache.set(item, indexed);
  return indexed;
}

const toSingular = (t: string): string =>
  t.endsWith('es') && t.length > 4 ? t.slice(0, -2) : t.endsWith('s') && t.length > 3 ? t.slice(0, -1) : t;

let diceBuf = new Int32Array(128);
function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const total = a.length + b.length - 2;
  if ((2 * (Math.min(a.length, b.length) - 1)) / total < 0.6) return 0;
  const al = a.length - 1;
  if (al > diceBuf.length) diceBuf = new Int32Array(al + 32);
  for (let i = 0; i < al; i++) diceBuf[i] = (a.charCodeAt(i) << 16) | a.charCodeAt(i + 1);
  let matches = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = (b.charCodeAt(i) << 16) | b.charCodeAt(i + 1);
    for (let j = 0; j < al; j++) {
      if (diceBuf[j] === bg) { matches++; diceBuf[j] = -1; break; }
    }
  }
  return (2 * matches) / total;
}

let fdlCap = 64;
let fdlPrev2 = new Int32Array(fdlCap);
let fdlPrev1 = new Int32Array(fdlCap);
let fdlCurr = new Int32Array(fdlCap);
let fdlBCodes = new Int32Array(fdlCap);

function fastBandedDl(a: string, b: string, maxDist: number): number {
  if (a === b) return 0;
  let endA = a.length;
  let endB = b.length;
  if (Math.abs(endA - endB) > maxDist) return maxDist + 1;
  let start = 0;
  while (start < endA && start < endB && a.charCodeAt(start) === b.charCodeAt(start)) start++;
  while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) {
    endA--;
    endB--;
  }
  const la = endA - start;
  const lb = endB - start;
  if (la === 0) return lb <= maxDist ? lb : maxDist + 1;
  if (lb === 0) return la <= maxDist ? la : maxDist + 1;

  const inf = maxDist + 1;
  if (lb + 2 > fdlCap) {
    fdlCap = Math.max(lb + 2, fdlCap * 2);
    fdlPrev2 = new Int32Array(fdlCap);
    fdlPrev1 = new Int32Array(fdlCap);
    fdlCurr = new Int32Array(fdlCap);
    fdlBCodes = new Int32Array(fdlCap);
  }
  let prev2 = fdlPrev2, prev1 = fdlPrev1, curr = fdlCurr;
  const bCodes = fdlBCodes;
  for (let j = 0; j < lb; j++) bCodes[j] = b.charCodeAt(start + j);

  const initEnd = lb < inf ? lb : inf;
  for (let j = 0; j <= initEnd; j++) prev1[j] = j;
  let prev1Min = 0;
  let aiPrev = -1;

  for (let i = 1; i <= la; i++) {
    const ai = a.charCodeAt(start + i - 1);
    const jStart = i > maxDist ? i - maxDist : 1;
    const jEnd = i + maxDist < lb ? i + maxDist : lb;
    if (jStart === 1) curr[0] = i;
    else curr[jStart - 1] = inf;
    let currMin = inf;
    for (let j = jStart; j <= jEnd; j++) {
      const bj = bCodes[j - 1];
      let val = prev1[j] + 1;
      const ins = curr[j - 1] + 1;
      if (ins < val) val = ins;
      const sub = prev1[j - 1] + (ai === bj ? 0 : 1);
      if (sub < val) val = sub;
      if (i > 1 && j > 1 && ai === bCodes[j - 2] && aiPrev === bj) {
        const trans = prev2[j - 2] + 1;
        if (trans < val) val = trans;
      }
      curr[j] = val;
      if (val < currMin) currMin = val;
    }
    if (jEnd < lb) curr[jEnd + 1] = inf;
    if (prev1Min > maxDist && currMin > maxDist) return inf;
    prev1Min = currMin;
    aiPrev = ai;
    const tmp = prev2;
    prev2 = prev1;
    prev1 = curr;
    curr = tmp;
  }
  const res = prev1[lb];
  return res <= maxDist ? res : inf;
}

const FUZZY_QTOKEN_CACHE_MAX = 16;
const FUZZY_TOK_PER_Q_MAX = 512;
const fuzzyQTokenCache = new Map<string, Map<string, number>>();

function matchQueryTokenFuzzy(qToken: string, tokens: string[]): number {
  const n = tokens.length;
  if (n === 0) return 0;
  let best = 0;
  const qLen = qToken.length;
  const maxDist = qLen <= 4 ? 1 : qLen <= 7 ? 2 : 3;
  const qSing = toSingular(qToken);
  const q0 = qLen > 0 ? qToken.charCodeAt(0) : -1;
  const q1 = qLen > 1 ? qToken.charCodeAt(1) : -1;

  let tokCache = fuzzyQTokenCache.get(qToken);
  if (!tokCache) {
    if (fuzzyQTokenCache.size >= FUZZY_QTOKEN_CACHE_MAX) {
      const oldest = fuzzyQTokenCache.keys().next().value;
      if (oldest !== undefined) fuzzyQTokenCache.delete(oldest);
    }
    tokCache = new Map<string, number>();
    fuzzyQTokenCache.set(qToken, tokCache);
  }

  for (let i = 0; i < n; i++) {
    const tok = tokens[i];
    if (!tok) continue;
    const posPen = i < 5 ? i * 5 : 25;
    if (tok === qToken || tok === qSing) return 140 - posPen;
    if (tok.startsWith(qToken)) {
      const s = 105 - posPen;
      if (s > best) best = s;
      continue;
    }
    const tLen = tok.length;
    if (qLen >= 4 && tLen >= 3 && qToken.startsWith(tok)) {
      const s = 75 - posPen;
      if (s > best) best = s;
      continue;
    }
    if (qLen >= 3 && tok.includes(qToken)) {
      if (45 > best) best = 45;
      continue;
    }
    if (qLen < 2 || (qLen <= 3 && tok.charCodeAt(0) !== q0)) continue;

    let cached = tokCache.get(tok);
    if (cached === undefined) {
      let dist = fastBandedDl(qToken, tok, maxDist);
      if (
        dist > maxDist && qLen >= 4 && tLen > qLen &&
        (tok.charCodeAt(0) === q0 || tok.charCodeAt(1) === q0 || tok.charCodeAt(0) === q1)
      ) {
        const d1 = fastBandedDl(qToken, tok.slice(0, qLen), maxDist);
        if (d1 < dist) dist = d1;
        if (dist > 0) {
          const d2 = fastBandedDl(qToken, tok.slice(0, qLen + 1), maxDist);
          if (d2 < dist) dist = d2;
        }
      }
      if (dist <= maxDist) {
        cached = dist;
      } else if (qLen >= 5 && Math.abs(qLen - tLen) <= 3 && diceSimilarity(qToken, tok) >= 0.65) {
        cached = -1;
      } else {
        cached = -2;
      }
      if (tokCache.size >= FUZZY_TOK_PER_Q_MAX) tokCache.clear();
      tokCache.set(tok, cached);
    }

    if (cached >= 0) {
      const raw = 95 - cached * 30 - posPen;
      const s = raw > 25 ? raw : 25;
      if (s > best) best = s;
    } else if (cached === -1) {
      if (35 > best) best = 35;
    }
  }
  return best;
}

/** Pure in-memory ranking and filtering for whole-food staples. */
export function filterStaples(
  items: FoodItem[],
  query: string,
  limit = 25,
  options?: { allowFuzzy?: boolean }
): FoodItem[] {
  const allowFuzzy = options?.allowFuzzy ?? true;
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return items.slice(0, limit);
  const normQ = trimmed.replace(/['’.,()-]/g, ' ').replace(/\s+/g, ' ').trim();
  const compactQ = normQ.replace(/[^a-z0-9]/g, '');
  const qTokens = normQ.split(/[\s/]+/).filter(Boolean);
  const qLen = qTokens.length;
  const itemCount = items.length;
  const scored: Array<{ item: FoodItem; score: number }> = [];
  const scoredIds = new Set<string>();

  // Pass 1: Strict all-token match
  for (let idx = 0; idx < itemCount; idx++) {
    const item = items[idx];
    const t = getFoodTokens(item);
    let score =
      t.nameLower === trimmed || t.nameNorm === normQ ? 1000
      : t.nameLower.startsWith(trimmed) || t.nameNorm.startsWith(normQ) ? 800
      : t.combinedNorm === normQ ? 950
      : t.combinedNorm.startsWith(normQ) ? 750 : 0;
    let all = true;
    let brandHit = false;
    const ntList = t.nameTokens;
    const ntLen = ntList.length;
    const btList = t.brandTokens;
    const btLen = btList.length;
    for (let qi = 0; qi < qLen; qi++) {
      const qt = qTokens[qi];
      let hit = false;
      for (let i = 0; i < ntLen; i++) {
        const nt = ntList[i];
        if (nt === qt) { score += 150 - (i < 5 ? i * 10 : 50); hit = true; }
        else if (nt.startsWith(qt)) { score += 100 - (i < 5 ? i * 10 : 50); hit = true; }
      }
      for (let i = 0; i < btLen; i++) {
        const bt = btList[i];
        if (bt === qt) { score += 120 - (i < 4 ? i * 10 : 40); hit = true; brandHit = true; }
        else if (bt.startsWith(qt)) { score += 80 - (i < 4 ? i * 10 : 40); hit = true; brandHit = true; }
      }
      if (!hit && t.nameNorm.includes(qt)) { score += 20; hit = true; }
      else if (!hit && t.brandNorm.length > 0 && t.brandNorm.includes(qt)) { score += 20; hit = true; brandHit = true; }
      if (!hit) { all = false; break; }
    }
    if (all && score > 0) {
      const lenBonus = 40 - t.nameLower.length * 0.2;
      score += (item.region === 'PH' ? 30 : 0) + (brandHit ? 30 : 0) + (lenBonus > 0 ? lenBonus : 0) + 1000;
      scored.push({ item, score });
      scoredIds.add(item.id);
    }
  }

  // Pass 2: Prep-modifier stripped fallback
  if (scored.length === 0 && qLen > 1) {
    const core: string[] = [];
    const coreSing: string[] = [];
    const prepMods: string[] = [];
    let wantsCooked = false;
    for (let qi = 0; qi < qLen; qi++) {
      const tok = qTokens[qi];
      if (PREP_MODIFIERS.has(tok)) {
        prepMods.push(tok);
      } else {
        core.push(tok);
        coreSing.push(toSingular(tok));
      }
      if (COOKED_MODIFIERS.has(tok)) wantsCooked = true;
    }
    const coreLen = core.length;
    if (coreLen > 0 && coreLen < qLen) {
      const qSet = new Set(qTokens);
      for (let idx = 0; idx < itemCount; idx++) {
        const item = items[idx];
        const t = getFoodTokens(item);
        const ntList = t.nameTokens;
        const ntLen = ntList.length;
        const btList = t.brandTokens;
        const btLen = btList.length;
        let matched = 0;
        let score = 0;
        for (let ci = 0; ci < coreLen; ci++) {
          const qt = core[ci];
          const qs = coreSing[ci];
          let hit = false;
          for (let i = 0; i < ntLen; i++) {
            const nt = ntList[i];
            if (nt === qt || nt === qs) { score += 160 - (i < 5 ? i * 10 : 50) + (i === 0 ? 80 : 0); hit = true; break; }
            if (qs.length >= 3 && nt.startsWith(qs)) { score += 100 - (i < 5 ? i * 10 : 50) + (i === 0 ? 40 : 0); hit = true; break; }
          }
          if (!hit && btLen > 0) {
            for (let i = 0; i < btLen; i++) {
              const bt = btList[i];
              if (bt === qt || bt === qs) { score += 110 - (i < 4 ? i * 10 : 40); hit = true; break; }
            }
          }
          if (!hit && qs.length >= 3 && t.nameNorm.includes(qs)) { score += 20; hit = true; }
          if (hit) matched++; else break;
        }
        if (matched === coreLen && score > 0) {
          for (let m = 0; m < prepMods.length; m++) if (ntList.includes(prepMods[m])) score += 55;
          if (wantsCooked && ntList.includes('cooked')) score += 45;
          for (let i = 0; i < ntLen; i++) {
            const nt = ntList[i];
            if (SUBPART_PENALTY.has(nt) && !qSet.has(nt)) score -= 180;
          }
          const lenBonus = 40 - t.nameLower.length * 0.2;
          score += (item.region === 'PH' ? 30 : 0) + (lenBonus > 0 ? lenBonus : 0);
          if (score > 0 && !scoredIds.has(item.id)) {
            scored.push({ item, score: score + 500 });
            scoredIds.add(item.id);
          }
        }
      }
    }
  }

  // Pass 3: Typo-tolerant fuzzy fallback
  if (allowFuzzy && scored.length === 0) {
    const qSet = new Set(qTokens);
    const compactQLen = compactQ.length;
    const minMatched = qLen >= 2 ? Math.ceil(qLen * 0.6) : qLen;
    const compactMaxD = compactQLen <= 7 ? 2 : 3;

    for (let idx = 0; idx < itemCount; idx++) {
      const item = items[idx];
      if (scoredIds.has(item.id)) continue;
      const t = getFoodTokens(item);
      let compactScore = 0;
      if (compactQLen >= 4) {
        if (t.compactName === compactQ || t.compactCombined === compactQ) compactScore = 400;
        else if (t.compactName.includes(compactQ) || t.compactCombined.includes(compactQ)) compactScore = 300;
        else if (compactQLen >= 5 && Math.abs(t.compactName.length - compactQLen) <= 3) {
          const d = fastBandedDl(compactQ, t.compactName, compactMaxD);
          if (d <= compactMaxD) {
            const cs = 320 - d * 55;
            compactScore = cs > 150 ? cs : 150;
          }
        }
      }
      let matched = 0;
      let tokSum = 0;
      let brandHit = false;
      const hasBrand = t.brandTokens.length > 0;
      for (let qi = 0; qi < qLen; qi++) {
        const qt = qTokens[qi];
        const ns = matchQueryTokenFuzzy(qt, t.nameTokens);
        const bs = hasBrand ? matchQueryTokenFuzzy(qt, t.brandTokens) : 0;
        const best = ns >= bs ? ns : bs;
        if (best > 0) { matched++; tokSum += best; if (bs > 0 && bs >= ns) brandHit = true; }
      }
      if (!(compactScore > 0 || (qLen > 0 && matched >= minMatched))) {
        continue;
      }
      const lenBonus = 40 - t.nameLower.length * 0.2;
      let fuzzyScore =
        compactScore + tokSum +
        (matched === qLen && qLen > 0 ? 200 : 0) +
        (item.region === 'PH' ? 30 : 0) + (brandHit ? 30 : 0) +
        (lenBonus > 0 ? lenBonus : 0);
      const ntList = t.nameTokens;
      for (let i = 0; i < ntList.length; i++) {
        const nt = ntList[i];
        if (SUBPART_PENALTY.has(nt) && !qSet.has(nt)) fuzzyScore -= 40;
      }
      if (fuzzyScore > 0) { scored.push({ item, score: fuzzyScore }); scoredIds.add(item.id); }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (limit <= 0 || !Number.isFinite(limit)) return scored.slice(0, limit).map((s) => s.item);
  const take = scored.length < limit ? scored.length : Math.floor(limit);
  const out = new Array<FoodItem>(take);
  for (let i = 0; i < take; i++) out[i] = scored[i].item;
  return out;
}

export async function loadStaples(): Promise<FoodItem[]> {
  return cachedStaples && cachedStaples.length > 0 ? cachedStaples : [];
}

export function setStaplesCache(staples: FoodItem[] | null): void {
  cachedStaples = staples ? hydrateStapleList(staples) : null;
}

export async function searchStaples(query: string, limit = 25): Promise<FoodItem[]> {
  const staples = await loadStaples();
  if (staples.length > 0) return filterStaples(staples, query, limit);
  const trimmed = query.trim();
  if (!trimmed) return [];
  try {
    const { items } = await searchClientCatalog(trimmed, { limit });
    return hydrateStapleList(items);
  } catch {
    return [];
  }
}

const hasAllTrackedMicros = (micros?: Micronutrients): boolean =>
  Boolean(micros && CORE_RDA_MICRONUTRIENT_KEYS.every((k) => typeof micros[k] === 'number'));

function selectCleanStapleCandidate(candidates: FoodItem[], query: string): FoodItem | undefined {
  if (candidates.length === 0) return undefined;
  const qSet = new Set(query.trim().toLowerCase().replace(/['’]/g, '').split(/[\s,/-]+/).filter(Boolean));
  return candidates.find((c) => !getFoodTokens(c).nameTokens.some((t) => SUBPART_PENALTY.has(t) && !qSet.has(t))) ?? candidates[0];
}

function applyStapleMicrosToItem<T extends { name: string; microsPer100g?: Micronutrients }>(
  item: T,
  bestStaple: FoodItem | undefined
): T & { microsPer100g?: Micronutrients } {
  if (!bestStaple?.micronutrientsPerBasis) return item;
  let scale = 1;
  if (bestStaple.basis === 'perServing') {
    const g = getPerServingWeightGrams(bestStaple);
    if (!g || g <= 0) return item;
    scale = 100 / g;
  }
  const stapleMicros = estimateMissingStapleMicros(bestStaple);
  const merged: Micronutrients = { ...(item.microsPer100g ?? {}) };
  let changed = false;
  for (const key of TRACKED_MICRONUTRIENT_KEYS) {
    const val = stapleMicros[key];
    if (typeof merged[key] !== 'number' && typeof val === 'number') {
      merged[key] = scale === 1 ? val : round2(val * scale);
      changed = true;
    }
  }
  return changed ? { ...item, microsPer100g: merged } : item;
}

function applyDeterministicExtendedFallback<
  T extends {
    name: string;
    per100g?: { calories: number; protein: number; carbs: number; fat: number; fiber: number };
    microsPer100g?: Micronutrients;
  },
>(item: T): T & { microsPer100g?: Micronutrients } {
  if (!item.per100g) return item;
  const estimated = estimateMissingStapleMicros({
    id: 'ai:synthetic', source: 'staple', name: item.name, basis: 'per100g',
    servingSize: 100, servingUnit: 'g', nutrientsPerBasis: item.per100g,
    micronutrientsPerBasis: { ...(item.microsPer100g ?? {}) }, updatedAt: 0,
  });
  const merged: Micronutrients = { ...(item.microsPer100g ?? {}) };
  let changed = false;
  for (const key of TRACKED_MICRONUTRIENT_KEYS) {
    if (typeof merged[key] !== 'number' && typeof estimated[key] === 'number' && estimated[key]! > 0) {
      merged[key] = estimated[key];
      changed = true;
    }
  }
  return changed ? { ...item, microsPer100g: merged } : item;
}

/** Enriches meal items with missing micronutrient densities from local staples or server FTS5 catalog. */
export async function enrichMealItemsWithStaples<
  T extends {
    name: string;
    per100g?: { calories: number; protein: number; carbs: number; fat: number; fiber: number };
    microsPer100g?: Micronutrients;
  },
>(items: T[]): Promise<Array<T & { microsPer100g?: Micronutrients }>> {
  if (!Array.isArray(items) || items.length === 0) return items;
  if (!items.some((item) => !hasAllTrackedMicros(item.microsPer100g))) return items;

  const staples = await loadStaples();
  if (staples.length > 0) {
    return items.map((item) => {
      if (hasAllTrackedMicros(item.microsPer100g)) return item;
      const best = selectCleanStapleCandidate(filterStaples(staples, item.name, 8, { allowFuzzy: false }), item.name);
      return applyDeterministicExtendedFallback(applyStapleMicrosToItem(item, best));
    });
  }
  if (typeof window !== 'undefined') {
    return items.map((item) => (hasAllTrackedMicros(item.microsPer100g) ? item : applyDeterministicExtendedFallback(item)));
  }

  const searchServerCatalogFn = await import('./server-catalog').then((m) => m.searchServerCatalog).catch(() => null);
  return Promise.all(
    items.map(async (item) => {
      if (hasAllTrackedMicros(item.microsPer100g) || !item.name?.trim()) return item;
      if (!searchServerCatalogFn) return applyDeterministicExtendedFallback(item);
      try {
        const candidates = await searchServerCatalogFn(item.name, { limit: 8 });
        return applyDeterministicExtendedFallback(applyStapleMicrosToItem(item, selectCleanStapleCandidate(candidates, item.name)));
      } catch {
        return applyDeterministicExtendedFallback(item);
      }
    })
  );
}
