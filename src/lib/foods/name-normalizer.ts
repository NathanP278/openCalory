const UPPERCASE_ACRONYMS = new Set(['BBQ', 'UHT', 'USDA', 'MSG', 'DHA', 'EPA', 'MCT', 'IPA', 'BLT', 'PBJ']);
const MINOR_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
const NOISE_SEGMENTS = new Set([
  'broilers or fryers', 'broiler or fryer', 'meat only', 'separable lean only', 'separable lean and fat',
  'all grades', 'all varieties', 'salad or cooking', 'commercial', 'regular', 'fresh', 'fluid', 'nf', 'ns as to fat',
]);
const STATE_QUALIFIERS = new Set([
  'raw', 'cooked', 'boiled', 'hard-boiled', 'soft-boiled', 'fried', 'pan-fried', 'deep-fried', 'scrambled',
  'poached', 'steamed', 'roasted', 'baked', 'grilled', 'broiled', 'braised', 'stewed', 'smoked', 'dried',
  'dehydrated', 'canned', 'frozen', 'uncooked', 'dry',
]);
const CUT_OR_PART_NOUNS = new Set([
  'breast', 'thigh', 'wing', 'drumstick', 'leg', 'tenderloin', 'sirloin', 'ribeye', 'chuck', 'brisket',
  'loin', 'chop', 'belly', 'shoulder', 'shank', 'fillet', 'steak', 'roast', 'liver', 'heart', 'gizzard', 'yolk',
]);
const PREFIX_ADJECTIVES = new Set([
  'whole', 'white', 'brown', 'black', 'red', 'green', 'yellow', 'sweet', 'sour', 'wild', 'atlantic', 'pacific',
  'ground', 'lean', 'extra-lean', 'skim', 'nonfat', 'low-fat', 'lowfat', 'reduced-fat', 'full-fat', 'greek',
  'plain', 'unsweetened', 'sweetened', 'rolled', 'steel-cut', 'instant', 'quick', 'jasmine', 'basmati', 'arborio',
  'glutinous', 'sticky', 'dark', 'extra virgin', 'virgin', 'olive', 'coconut', 'canola', 'sunflower', 'sesame',
  'soybean', 'peanut', 'almond', 'oat', 'soy', 'evaporated', 'condensed', 'cheddar', 'mozzarella', 'parmesan',
  'swiss', 'cottage', 'ricotta', 'cream', 'whole-wheat', 'whole-grain', 'russet', 'baby', 'cherry',
]);
const PLURAL_EXCEPTIONS = new Set([
  'hummus', 'couscous', 'asparagus', 'citrus', 'molasses', 'swiss', 'glass', 'grass', 'bass', 'pass',
  'rice', 'juice', 'cheese', 'sauce', 'oats',
]);

function titleCaseSegment(segment: string): string {
  const s = segment.trim();
  const len = s.length;
  if (len === 0) return '';

  // Fall back to exact Unicode regex path if non-ASCII whitespace might exist
  for (let i = 0; i < len; i++) {
    if (s.charCodeAt(i) >= 0x80) {
      return s.split(/\s+/).filter(Boolean).map((word, index) => {
        const upper = word.toUpperCase();
        if (UPPERCASE_ACRONYMS.has(upper)) return upper;
        const lower = word.toLowerCase();
        if (index > 0 && MINOR_WORDS.has(lower)) return lower;
        return lower.split('-').map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p)).join('-');
      }).join(' ');
    }
  }

  let out = '';
  let wordIndex = 0;
  let i = 0;
  while (i < len) {
    while (i < len) {
      const c = s.charCodeAt(i);
      if (c === 32 || (c >= 9 && c <= 13)) i++;
      else break;
    }
    if (i >= len) break;
    const start = i;
    while (i < len) {
      const c = s.charCodeAt(i);
      if (c === 32 || (c >= 9 && c <= 13)) break;
      i++;
    }
    const word = s.slice(start, i);
    const upper = word.toUpperCase();
    let formatted: string;
    if (UPPERCASE_ACRONYMS.has(upper)) {
      formatted = upper;
    } else {
      const lower = word.toLowerCase();
      if (wordIndex > 0 && MINOR_WORDS.has(lower)) {
        formatted = lower;
      } else {
        const dashIdx = lower.indexOf('-');
        if (dashIdx === -1) {
          formatted = lower[0].toUpperCase() + lower.slice(1);
        } else {
          let h = '';
          let hs = 0;
          let hi = dashIdx;
          while (true) {
            const part = lower.slice(hs, hi);
            const cap = part.length > 0 ? part[0].toUpperCase() + part.slice(1) : '';
            h = hs === 0 ? cap : `${h}-${cap}`;
            hs = hi + 1;
            hi = lower.indexOf('-', hs);
            if (hi === -1) {
              const tail = lower.slice(hs);
              h = `${h}-${tail.length > 0 ? tail[0].toUpperCase() + tail.slice(1) : ''}`;
              break;
            }
          }
          formatted = h;
        }
      }
    }
    out = wordIndex === 0 ? formatted : `${out} ${formatted}`;
    wordIndex++;
  }
  return out;
}

function isAllCapsOrAllLower(text: string): boolean {
  const letters = text.replace(/[^a-zA-Z]/g, '');
  return Boolean(letters) && (letters === letters.toUpperCase() || letters === letters.toLowerCase());
}

/** Rewrites inverted USDA/national-table comma names into clean human-readable display names. */
export function cleanFoodDisplayName(rawName: string, brand?: string): string {
  void brand;
  if (!rawName) return '';
  let trimmed = rawName.trim();
  if (!trimmed) return '';
  // Collapse whitespace only if double-space or non-space whitespace exists
  let needsCollapse = false;
  let prevSpace = false;
  for (let i = 0; i < trimmed.length; i++) {
    const c = trimmed.charCodeAt(i);
    if (c === 32) {
      if (prevSpace) { needsCollapse = true; break; }
      prevSpace = true;
    } else if ((c >= 9 && c <= 13) || c >= 0x80) {
      if (c <= 13 || /\s/.test(trimmed[i])) { needsCollapse = true; break; }
      prevSpace = false;
    } else {
      prevSpace = false;
    }
  }
  if (needsCollapse) trimmed = trimmed.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';

  const firstComma = trimmed.indexOf(',');
  if (firstComma === -1) return isAllCapsOrAllLower(trimmed) ? titleCaseSegment(trimmed) : trimmed;

  const rawSegments: string[] = [];
  let segStart = 0;
  let commaIdx = firstComma;
  while (true) {
    const seg = trimmed.slice(segStart, commaIdx).trim();
    if (seg.length > 0) rawSegments.push(seg);
    segStart = commaIdx + 1;
    commaIdx = trimmed.indexOf(',', segStart);
    if (commaIdx === -1) {
      const tail = trimmed.slice(segStart).trim();
      if (tail.length > 0) rawSegments.push(tail);
      break;
    }
  }
  if (rawSegments.length <= 1) return isAllCapsOrAllLower(trimmed) ? titleCaseSegment(trimmed) : trimmed;

  const headRaw = rawSegments[0];
  const headLower = headRaw.toLowerCase();
  const isEggHead = headLower === 'egg' || headLower === 'eggs';
  let prefixAdj: string | null = null;
  let cutNouns: string[] | null = null;
  let secondary: string[] | null = null;
  let states: string[] | null = null;

  for (let i = 1; i < rawSegments.length; i++) {
    const seg = rawSegments[i];
    const segLower = seg.toLowerCase();
    if (NOISE_SEGMENTS.has(segLower)) continue;
    if (STATE_QUALIFIERS.has(segLower)) {
      if (!states) states = [segLower];
      else if (!states.includes(segLower)) states.push(segLower);
      continue;
    }
    if (isEggHead && segLower === 'white') {
      if (!cutNouns) cutNouns = [segLower];
      else cutNouns.push(segLower);
      continue;
    }
    if (CUT_OR_PART_NOUNS.has(segLower)) {
      if (!cutNouns) cutNouns = [segLower];
      else cutNouns.push(segLower);
      continue;
    }
    if (!prefixAdj && PREFIX_ADJECTIVES.has(segLower)) { prefixAdj = segLower; continue; }
    if (!secondary) secondary = [seg];
    else secondary.push(seg);
  }

  let result = prefixAdj ? `${titleCaseSegment(prefixAdj)} ${titleCaseSegment(headRaw)}` : titleCaseSegment(headRaw);
  if (cutNouns) {
    for (let i = 0; i < cutNouns.length; i++) result += ` ${titleCaseSegment(cutNouns[i])}`;
  }
  if (secondary) {
    for (let i = 0; i < secondary.length; i++) result += `, ${titleCaseSegment(secondary[i])}`;
  }
  if (states) {
    let sStr = titleCaseSegment(states[0]);
    for (let i = 1; i < states.length; i++) sStr += `, ${titleCaseSegment(states[i])}`;
    result += ` (${sStr})`;
  }
  return result;
}

const VES_STEMS = new Set(['hal', 'loa', 'lea', 'cal', 'kni', 'shel', 'shea']);

function singularizeToken(token: string): string {
  const len = token.length;
  if (len <= 3 || token.charCodeAt(len - 1) !== 115) return token;
  if (PLURAL_EXCEPTIONS.has(token)) return token;
  const prev = token.charCodeAt(len - 2);
  if (prev === 115 || prev === 117 || prev === 105) return token;
  if (prev === 101 && len > 4) {
    const c3 = token.charCodeAt(len - 3);
    if (c3 === 105) return `${token.slice(0, len - 3)}y`;
    if (c3 === 111) return token.slice(0, len - 2);
    if (c3 === 118 && (len === 6 || len === 7) && VES_STEMS.has(token.slice(0, len - 3))) {
      return `${token.slice(0, len - 3)}f`;
    }
    if (c3 === 120 || c3 === 122) return token.slice(0, len - 2);
    if (c3 === 104 && len > 4) {
      const c4 = token.charCodeAt(len - 4);
      if (c4 === 99 || c4 === 115) return token.slice(0, len - 2);
    }
  }
  return token.slice(0, len - 1);
}

function tokenizeNormalized(input: string): string[] {
  if (!input) return [];
  const len = input.length;
  for (let i = 0; i < len; i++) {
    if (input.charCodeAt(i) >= 0x80) {
      return input.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean).map(singularizeToken);
    }
  }
  const lower = input.toLowerCase();
  const tokens: string[] = [];
  let i = 0;
  while (i < len) {
    let c = lower.charCodeAt(i);
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) {
      const start = i++;
      while (i < len) {
        c = lower.charCodeAt(i);
        if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) i++;
        else break;
      }
      tokens.push(singularizeToken(lower.slice(start, i)));
    } else {
      i++;
    }
  }
  return tokens;
}

/** Deterministic normalized key for cross-source deduplication. */
export function buildCanonicalFoodKey(name: string, brand?: string): string {
  const nameTokens = tokenizeNormalized(name || '');
  const nameKey = nameTokens.join(' ');
  if (!brand) return nameKey;
  const brandTokens = tokenizeNormalized(brand);
  if (brandTokens.length === 0) return nameKey;
  const brandKey = brandTokens.join(' ');
  if (nameKey === brandKey || ` ${nameKey} `.includes(` ${brandKey} `)) return nameKey;
  return nameKey ? `${brandKey} ${nameKey}` : brandKey;
}

const MULTILINGUAL_ALIAS_RULES: ReadonlyArray<readonly [RegExp, readonly string[], RegExp?]> = [
  [/\brice\b.*\b(short[- ]grain|japanese|sushi)\b|\b(short[- ]grain|japanese|sushi)\b.*\brice\b/i, ['japanese rice', 'sushi rice', 'gohan', 'kanin', 'bap', 'steamed rice']],
  [/\bwhite\b.*\brice\b|\brice\b.*\bwhite\b/i, ['white rice', 'kanin', 'gohan', 'bap', 'steamed rice']],
  [/\bbrown\b.*\brice\b|\brice\b.*\bbrown\b/i, ['brown rice', 'genmai', 'hyeonmi']],
  [/\bjasmine\b.*\brice\b|\brice\b.*\bjasmine\b/i, ['jasmine rice', 'thai rice', 'kanin']],
  [/\b(glutinous|sticky)\b.*\brice\b|\brice\b.*\b(glutinous|sticky)\b/i, ['sticky rice', 'malagkit', 'mochi rice']],
  [/\begg(s)?\b/i, ['itlog', 'tamago', 'gyeran', 'huevo']],
  [/\bchicken\b/i, ['manok', 'tori', 'dak', 'pollo']],
  [/\bpork\b/i, ['baboy', 'buta', 'dwaeji', 'cerdo']],
  [/\bbeef\b/i, ['baka', 'gyuniku', 'sogogi', 'res']],
  [/\bsalmon\b/i, ['sake', 'yeoneo']],
  [/\btuna\b/i, ['maguro', 'chamchi']],
  [/\bfish\b/i, ['isda', 'sakana']],
  [/\b(shrimp|prawn)(s)?\b/i, ['hipon', 'ebi', 'saeu']],
  [/\bmilk\b/i, ['gatas', 'gyunyu', 'uyu', 'leche']],
  [/\bbread\b/i, ['tinapay', 'pan', 'ppang']],
  [/\b(noodle|noodles|ramen)\b/i, ['pancit', 'ramen', 'ramyeon', 'men', 'bihon', 'mami']],
  [/\btofu\b/i, ['tokwa', 'dubu', 'bean curd']],
  [/\bbanana(s)?\b/i, ['saging', 'platano']],
  [/\bmango(es)?\b/i, ['mangga']],
  [/\bapple(s)?\b/i, ['mansanas', 'ringo', 'sagwa']],
  [/\bsweet potato(es)?\b/i, ['kamote', 'camote', 'satsumaimo', 'goguma']],
  [/\bpotato(es)?\b/i, ['patatas', 'jagaimo', 'gamja'], /\bsweet potato(es)?\b/i],
  [/\bgarlic\b/i, ['bawang', 'ninniku', 'maneul']],
  [/\bonion(s)?\b/i, ['sibuyas', 'tamanegi', 'yangpa']],
  [/\btomato(es)?\b/i, ['kamatis']],
  [/\bcoffee\b/i, ['kape', 'kohi', 'keopi', 'cafe']],
  [/\btea\b/i, ['tsaa', 'ocha', 'cha']],
  [/\bsugar\b/i, ['asukal', 'sato', 'seoltang']],
  [/\bsalt\b/i, ['asin', 'shio', 'sogeum']],
  [/\bsoy sauce\b/i, ['toyo', 'shoyu', 'ganjang']],
  [/\bvinegar\b/i, ['suka', 'su', 'sikcho']],
  [/\boil\b/i, ['mantika', 'abura', 'gireum']],
  [/\bcheese\b/i, ['keso', 'queso', 'chizu']],
  [/\bbutter\b/i, ['mantekilya', 'mantequilla', 'bata'], /\bpeanut butter\b|\balmond butter\b/i],
  [/\boat(s|meal)?\b/i, ['oatmeal', 'rolled oats']],
];

const ALIAS_WORD_TO_RULES = new Map<string, number[]>();
{
  const add = (words: readonly string[], ruleIdx: number) => {
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const existing = ALIAS_WORD_TO_RULES.get(w);
      if (existing) {
        if (!existing.includes(ruleIdx)) existing.push(ruleIdx);
      } else {
        ALIAS_WORD_TO_RULES.set(w, [ruleIdx]);
      }
    }
  };
  add(['rice'], 0);
  add(['rice'], 1);
  add(['rice'], 2);
  add(['rice'], 3);
  add(['rice'], 4);
  add(['egg', 'eggs'], 5);
  add(['chicken'], 6);
  add(['pork'], 7);
  add(['beef'], 8);
  add(['salmon'], 9);
  add(['tuna'], 10);
  add(['fish'], 11);
  add(['shrimp', 'shrimps', 'prawn', 'prawns'], 12);
  add(['milk'], 13);
  add(['bread'], 14);
  add(['noodle', 'noodles', 'ramen'], 15);
  add(['tofu'], 16);
  add(['banana', 'bananas'], 17);
  add(['mango', 'mangoes'], 18);
  add(['apple', 'apples'], 19);
  add(['potato', 'potatoes'], 20);
  add(['potato', 'potatoes'], 21);
  add(['garlic'], 22);
  add(['onion', 'onions'], 23);
  add(['tomato', 'tomatoes'], 24);
  add(['coffee'], 25);
  add(['tea'], 26);
  add(['sugar'], 27);
  add(['salt'], 28);
  add(['soy'], 29);
  add(['vinegar'], 30);
  add(['oil'], 31);
  add(['cheese'], 32);
  add(['butter'], 33);
  add(['oat', 'oats', 'oatmeal'], 34);
}

/** Generates deduplicated search aliases preserving rawName, existing aliases, and multilingual synonyms. */
export function generateFoodAliases(rawName: string, cleanName: string, existingAliases?: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const cleanLower = (cleanName || '').trim().toLowerCase();
  const add = (candidate?: string) => {
    if (!candidate) return;
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (lower === cleanLower || seen.has(lower)) return;
    seen.add(lower);
    result.push(trimmed);
  };

  if (rawName) {
    const rawTrim = rawName.trim();
    if (rawTrim && rawTrim.toLowerCase() !== cleanLower) {
      seen.add(rawTrim.toLowerCase());
      result.push(rawTrim);
    }
  }
  if (Array.isArray(existingAliases)) {
    for (let i = 0; i < existingAliases.length; i++) add(existingAliases[i]);
  }

  const combined = rawName ? (cleanName ? `${rawName} ${cleanName}` : rawName).trim() : (cleanName || '').trim();
  if (!combined) return result;

  // Single-pass word scan into two 32-bit bitmasks (35 rules total)
  const lower = combined.toLowerCase();
  const len = lower.length;
  let maskLo = 0;
  let maskHi = 0;
  let i = 0;
  while (i < len) {
    let c = lower.charCodeAt(i);
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95) {
      const start = i++;
      while (i < len) {
        c = lower.charCodeAt(i);
        if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95) i++;
        else break;
      }
      const rules = ALIAS_WORD_TO_RULES.get(lower.slice(start, i));
      if (rules) {
        for (let r = 0; r < rules.length; r++) {
          const idx = rules[r];
          if (idx < 32) maskLo |= 1 << idx;
          else maskHi |= 1 << (idx - 32);
        }
      }
    } else {
      i++;
    }
  }

  let m = maskLo;
  while (m !== 0) {
    const lsb = m & -m;
    const idx = 31 - Math.clz32(lsb);
    m ^= lsb;
    const rule = MULTILINGUAL_ALIAS_RULES[idx];
    if (rule[0].test(combined) && (!rule[2] || !rule[2].test(combined))) {
      const aliases = rule[1];
      for (let k = 0; k < aliases.length; k++) add(aliases[k]);
    }
  }
  let mh = maskHi;
  while (mh !== 0) {
    const lsb = mh & -mh;
    const idx = 32 + (31 - Math.clz32(lsb));
    mh ^= lsb;
    const rule = MULTILINGUAL_ALIAS_RULES[idx];
    if (rule[0].test(combined) && (!rule[2] || !rule[2].test(combined))) {
      const aliases = rule[1];
      for (let k = 0; k < aliases.length; k++) add(aliases[k]);
    }
  }
  return result;
}
