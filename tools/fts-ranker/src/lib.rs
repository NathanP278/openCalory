//! High-speed WebAssembly FTS5 candidate scorer & ranker for openCalory.
//! Zero-copy binary linear-memory exchange with the OPFS worker and Node server.

use std::cell::RefCell;
use std::cmp::Ordering;

use unicode_normalization::UnicodeNormalization;

struct WasmState {
    in_buf: Vec<u8>,
    out_buf: Vec<u32>,
    scratch: ScoreScratch,
    scored: Vec<ScoredItem>,
}

impl WasmState {
    fn new() -> Self {
        Self {
            in_buf: Vec::with_capacity(64 * 1024),
            out_buf: Vec::with_capacity(128),
            scratch: ScoreScratch::new(),
            scored: Vec::with_capacity(256),
        }
    }
}

thread_local! {
    static STATE: RefCell<WasmState> = RefCell::new(WasmState::new());
}

#[no_mangle]
pub extern "C" fn alloc_input(min_cap: u32) -> *mut u8 {
    STATE.with(|cell| {
        let mut st = cell.borrow_mut();
        let needed = min_cap as usize;
        if st.in_buf.len() < needed {
            st.in_buf.resize(needed, 0);
        }
        st.in_buf.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn output_ptr() -> *const u32 {
    STATE.with(|cell| cell.borrow().out_buf.as_ptr())
}

#[no_mangle]
pub extern "C" fn rank_candidates_bin(in_len: u32) -> u32 {
    STATE.with(|cell| rank_candidates_inner(&mut cell.borrow_mut(), in_len as usize).unwrap_or(u32::MAX))
}

#[inline]
fn cmp_scored_items_js(a: &ScoredItem, b: &ScoredItem) -> Ordering {
    if b.score != a.score {
        return js_sort_diff(b.score - a.score);
    }
    if a.accuracy_tier != b.accuracy_tier {
        return js_sort_diff(a.accuracy_tier - b.accuracy_tier);
    }
    if b.search_rank != a.search_rank {
        return js_sort_diff(b.search_rank - a.search_rank);
    }
    a.name_utf16_len.cmp(&b.name_utf16_len)
}

#[inline]
fn cmp_scored_items_total(a: &ScoredItem, b: &ScoredItem) -> Ordering {
    if b.score != a.score {
        return if b.score < a.score { Ordering::Less } else { Ordering::Greater };
    }
    if a.accuracy_tier != b.accuracy_tier {
        return if a.accuracy_tier < b.accuracy_tier { Ordering::Less } else { Ordering::Greater };
    }
    if b.search_rank != a.search_rank {
        return if b.search_rank < a.search_rank { Ordering::Less } else { Ordering::Greater };
    }
    a.name_utf16_len
        .cmp(&b.name_utf16_len)
        .then_with(|| a.index.cmp(&b.index))
}

fn rank_candidates_inner(st: &mut WasmState, total: usize) -> Option<u32> {
    let WasmState { in_buf, out_buf, scratch, scored } = st;
    out_buf.clear();
    scored.clear();
    if total > in_buf.len() {
        return None;
    }

    let mut reader = BinReader::new(&in_buf[..total]);
    let limit = reader.read_u32()? as usize;
    let region_opt = if reader.read_u32()? != 0 { Some(reader.read_str()?) } else { None };
    let qt_count = reader.read_u32()? as usize;
    let mut query_tokens = Vec::with_capacity(qt_count);
    for _ in 0..qt_count {
        query_tokens.push(reader.read_str()?);
    }

    let cand_count = reader.read_u32()? as usize;
    if cand_count == 0 || limit == 0 {
        return Some(0);
    }

    let q = QueryPrecomp::new(&query_tokens, region_opt);
    scored.reserve(cand_count);
    let mut has_nan = false;
    for i in 0..cand_count {
        let (bm25, accuracy_tier, search_rank) = (reader.read_f64()?, reader.read_f64()?, reader.read_f64()?);
        let (name, brand, aliases, region) = (reader.read_str()?, reader.read_str()?, reader.read_str()?, reader.read_str()?);
        let score = score_candidate_fields(bm25, name, brand, aliases, region, accuracy_tier, search_rank, &q, scratch);
        if score.is_nan() || accuracy_tier.is_nan() || search_rank.is_nan() {
            has_nan = true;
        }
        scored.push(ScoredItem { index: i as u32, score, accuracy_tier, search_rank, name_utf16_len: utf16_len(name) });
    }

    let take = scored.len().min(limit);
    if has_nan {
        scored.sort_by(cmp_scored_items_js);
        scored.truncate(take);
    } else {
        // O(N + K log K) partial selection with deterministic index tie-break guarantees exact JS stable sort parity.
        if take < scored.len() {
            scored.select_nth_unstable_by(take - 1, cmp_scored_items_total);
            scored.truncate(take);
        }
        scored.sort_unstable_by(cmp_scored_items_total);
    }

    out_buf.reserve(take);
    out_buf.extend(scored.iter().map(|item| item.index));
    Some(take as u32)
}

struct BinReader<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> BinReader<'a> {
    #[inline]
    fn new(buf: &'a [u8]) -> Self {
        Self { buf, pos: 0 }
    }

    #[inline]
    fn read_bytes(&mut self, n: usize) -> Option<&'a [u8]> {
        let end = self.pos.checked_add(n)?;
        if end > self.buf.len() {
            return None;
        }
        let slice = &self.buf[self.pos..end];
        self.pos = end;
        Some(slice)
    }

    #[inline]
    fn read_u32(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.read_bytes(4)?.try_into().ok()?))
    }

    #[inline]
    fn read_f64(&mut self) -> Option<f64> {
        Some(f64::from_le_bytes(self.read_bytes(8)?.try_into().ok()?))
    }

    #[inline]
    fn read_str(&mut self) -> Option<&'a str> {
        let len = self.read_u32()? as usize;
        std::str::from_utf8(self.read_bytes(len)?).ok()
    }
}

#[inline]
fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else if a > b { a } else { b }
}

#[inline]
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else if a < b { a } else { b }
}

#[inline]
fn utf16_len(s: &str) -> usize {
    if s.is_ascii() { s.len() } else { s.encode_utf16().count() }
}

#[inline]
fn is_subpart_penalty_token(tok: &str) -> bool {
    matches!(
        tok,
        "yolk" | "white" | "whites" | "dried" | "powder" | "powdered" | "dehydrated"
            | "shell" | "substitute" | "frozen" | "pasteurized" | "peel" | "skin"
            | "leaves" | "leaf" | "bran" | "germ" | "flour" | "starch" | "juice"
            | "syrup" | "baby" | "infant" | "formula"
    )
}

fn normalize_for_scoring(text: &str, out: &mut String, mut ranges: Option<&mut Vec<(usize, usize)>>) {
    out.clear();
    if let Some(ref mut r) = ranges {
        r.clear();
    }
    if text.is_empty() {
        return;
    }

    if text.is_ascii() {
        let bytes = text.as_bytes();
        let len = bytes.len();
        let mut i = 0;
        // SAFETY: We only push ASCII lowercase alphanumerics (0x30..=0x39, 0x61..=0x7A) and ASCII space (0x20).
        let out_vec = unsafe { out.as_mut_vec() };
        out_vec.reserve(len);
        while i < len {
            let b = bytes[i];
            if b.is_ascii_alphanumeric() {
                if !out_vec.is_empty() {
                    out_vec.push(b' ');
                }
                let tok_start = out_vec.len();
                out_vec.push(b.to_ascii_lowercase());
                i += 1;
                while i < len {
                    let nb = bytes[i];
                    if nb.is_ascii_alphanumeric() {
                        out_vec.push(nb.to_ascii_lowercase());
                        i += 1;
                    } else {
                        break;
                    }
                }
                if let Some(ref mut r) = ranges {
                    r.push((tok_start, out_vec.len()));
                }
            } else {
                i += 1;
            }
        }
        return;
    }

    let mut need_space = false;
    let mut tok_start: Option<usize> = None;
    for ch in text.nfkd() {
        if ('\u{0300}'..='\u{036f}').contains(&ch) {
            continue;
        }
        for lc in ch.to_lowercase() {
            if lc.is_alphabetic() || lc.is_numeric() {
                if need_space && !out.is_empty() {
                    if let (Some(s), Some(ref mut r)) = (tok_start, ranges.as_mut()) {
                        r.push((s, out.len()));
                    }
                    out.push(' ');
                    tok_start = Some(out.len());
                } else if tok_start.is_none() {
                    tok_start = Some(out.len());
                }
                need_space = false;
                out.push(lc);
            } else {
                need_space = true;
            }
        }
    }
    if let (Some(s), Some(r)) = (tok_start, ranges) {
        r.push((s, out.len()));
    }
}

struct DlScratch {
    prev2: Vec<usize>,
    prev1: Vec<usize>,
    curr: Vec<usize>,
    a_u16: Vec<u16>,
    b_u16: Vec<u16>,
}

impl DlScratch {
    fn new() -> Self {
        Self {
            prev2: Vec::with_capacity(64),
            prev1: Vec::with_capacity(64),
            curr: Vec::with_capacity(64),
            a_u16: Vec::with_capacity(64),
            b_u16: Vec::with_capacity(64),
        }
    }

    /// Banded Optimal String Alignment distance (k = 2) with prefix/suffix trimming and early exit.
    fn distance_bounded2_slice<T: Copy + Eq>(
        prev2: &mut Vec<usize>,
        prev1: &mut Vec<usize>,
        curr: &mut Vec<usize>,
        a_full: &[T],
        b_full: &[T],
    ) -> usize {
        let (mut end_a, mut end_b) = (a_full.len(), b_full.len());
        if end_a == 0 { return end_b.min(3); }
        if end_b == 0 { return end_a.min(3); }
        if end_a.abs_diff(end_b) > 2 { return 3; }

        let mut start = 0;
        while start < end_a && start < end_b && a_full[start] == b_full[start] {
            start += 1;
        }
        while end_a > start && end_b > start && a_full[end_a - 1] == b_full[end_b - 1] {
            end_a -= 1;
            end_b -= 1;
        }
        let a = &a_full[start..end_a];
        let b = &b_full[start..end_b];
        let (la, lb) = (a.len(), b.len());
        if la == 0 { return lb.min(3); }
        if lb == 0 { return la.min(3); }

        let cols = lb + 2;
        if prev2.len() < cols {
            prev2.resize(cols, 0);
            prev1.resize(cols, 0);
            curr.resize(cols, 0);
        }
        let init_end = lb.min(3);
        for (j, slot) in prev1.iter_mut().enumerate().take(init_end + 1) {
            *slot = j;
        }
        let mut prev1_min = 0usize;

        for i in 1..=la {
            let j_start = if i > 2 { i - 2 } else { 1 };
            let j_end = (i + 2).min(lb);
            if j_start == 1 {
                curr[0] = i;
            } else {
                curr[j_start - 1] = 3;
            }
            let mut curr_min = 3usize;
            let ai = a[i - 1];
            for j in j_start..=j_end {
                let bj = b[j - 1];
                let mut val = (prev1[j] + 1).min(curr[j - 1] + 1).min(prev1[j - 1] + usize::from(ai != bj));
                if i > 1 && j > 1 && ai == b[j - 2] && a[i - 2] == bj {
                    val = val.min(prev2[j - 2] + 1);
                }
                curr[j] = val;
                if val < curr_min {
                    curr_min = val;
                }
            }
            if j_end < lb {
                curr[j_end + 1] = 3;
            }
            if prev1_min > 2 && curr_min > 2 {
                return 3;
            }
            prev1_min = curr_min;
            std::mem::swap(prev2, prev1);
            std::mem::swap(prev1, curr);
        }
        prev1[lb].min(3)
    }

    fn distance_bounded2(&mut self, a: &str, b: &str) -> usize {
        if a.is_ascii() && b.is_ascii() {
            return Self::distance_bounded2_slice(&mut self.prev2, &mut self.prev1, &mut self.curr, a.as_bytes(), b.as_bytes());
        }
        self.a_u16.clear();
        self.a_u16.extend(a.encode_utf16());
        self.b_u16.clear();
        self.b_u16.extend(b.encode_utf16());
        Self::distance_bounded2_slice(&mut self.prev2, &mut self.prev1, &mut self.curr, &self.a_u16, &self.b_u16)
    }
}

#[inline]
fn is_plural_pair(short: &str, long: &str) -> bool {
    long.len() == short.len() + 1 && long.as_bytes()[short.len()] == b's' && long.starts_with(short)
}

#[inline]
fn has_exact_whole_word(qt: &str, qt_utf16_len: usize, buf: &str, ranges: &[(usize, usize)]) -> bool {
    let can_strip_s = qt.ends_with('s') && qt_utf16_len > 3;
    let stripped = if can_strip_s { &qt[..qt.len() - 1] } else { "" };
    ranges.iter().any(|&(s, e)| {
        let t = &buf[s..e];
        t == qt || is_plural_pair(qt, t) || (can_strip_s && t == stripped)
    })
}

fn best_token_match_score(
    query_token: &str,
    qt_utf16_len: usize,
    buf: &str,
    ranges: &[(usize, usize)],
    dl: &mut DlScratch,
) -> f64 {
    let mut best = 0.0_f64;
    for &(s, e) in ranges {
        let ft = &buf[s..e];
        if ft == query_token {
            return 1.0;
        }
        if is_plural_pair(query_token, ft) || is_plural_pair(ft, query_token) {
            best = best.max(0.96);
            continue;
        }
        if ft.starts_with(query_token) {
            best = best.max(0.45 + 0.4 * (qt_utf16_len as f64) / (utf16_len(ft) as f64));
            continue;
        }
        if qt_utf16_len >= 4 && qt_utf16_len.abs_diff(utf16_len(ft)) <= 2 {
            let dist = dl.distance_bounded2(query_token, ft);
            if dist == 1 {
                best = best.max(0.82);
            } else if dist == 2 && qt_utf16_len >= 5 {
                best = best.max(0.58);
            }
        }
    }
    best
}

struct QueryPrecomp<'a> {
    tokens: &'a [&'a str],
    token_utf16_lens: Vec<usize>,
    query_norm: String,
    query_norm_space: String,
    query_norm_comma: String,
    region_upper: Option<String>,
}

impl<'a> QueryPrecomp<'a> {
    fn new(tokens: &'a [&'a str], region: Option<&str>) -> Self {
        let query_norm = tokens.join(" ");
        let query_norm_space = format!("{query_norm} ");
        let query_norm_comma = format!("{query_norm},");
        Self {
            tokens,
            token_utf16_lens: tokens.iter().map(|t| utf16_len(t)).collect(),
            query_norm,
            query_norm_space,
            query_norm_comma,
            region_upper: region.filter(|r| !r.is_empty()).map(|r| r.trim().to_uppercase()),
        }
    }
}

struct ScoreScratch {
    name_norm: String,
    name_token_ranges: Vec<(usize, usize)>,
    brand_norm: String,
    brand_token_ranges: Vec<(usize, usize)>,
    alias_buf: String,
    alias_tmp: String,
    alias_part_ranges: Vec<(usize, usize)>,
    alias_token_ranges: Vec<(usize, usize)>,
    alias_part_token_spans: Vec<(usize, usize)>,
    dl: DlScratch,
}

impl ScoreScratch {
    fn new() -> Self {
        Self {
            name_norm: String::with_capacity(128),
            name_token_ranges: Vec::with_capacity(24),
            brand_norm: String::with_capacity(64),
            brand_token_ranges: Vec::with_capacity(12),
            alias_buf: String::with_capacity(256),
            alias_tmp: String::with_capacity(64),
            alias_part_ranges: Vec::with_capacity(16),
            alias_token_ranges: Vec::with_capacity(48),
            alias_part_token_spans: Vec::with_capacity(16),
            dl: DlScratch::new(),
        }
    }
}

#[inline]
fn starts_with_lowercase_prefix(raw: &str, lower_prefix: &str) -> bool {
    if raw.is_ascii() && lower_prefix.is_ascii() {
        let (rb, pb) = (raw.as_bytes(), lower_prefix.as_bytes());
        return rb.len() >= pb.len() && rb[..pb.len()].iter().zip(pb).all(|(&r, &p)| r.to_ascii_lowercase() == p);
    }
    raw.to_lowercase().starts_with(lower_prefix)
}

#[inline]
fn eq_ignore_case_upper(row_region: &str, query_region_upper: &str) -> bool {
    if row_region.is_ascii() && query_region_upper.is_ascii() {
        row_region.eq_ignore_ascii_case(query_region_upper)
    } else {
        row_region.to_uppercase() == query_region_upper
    }
}

#[allow(clippy::too_many_arguments)]
fn score_candidate_fields(
    bm25: f64,
    name: &str,
    brand: &str,
    aliases: &str,
    region: &str,
    accuracy_tier: f64,
    search_rank: f64,
    q: &QueryPrecomp<'_>,
    scratch: &mut ScoreScratch,
) -> f64 {
    normalize_for_scoring(name, &mut scratch.name_norm, Some(&mut scratch.name_token_ranges));
    normalize_for_scoring(brand, &mut scratch.brand_norm, Some(&mut scratch.brand_token_ranges));

    scratch.alias_buf.clear();
    scratch.alias_part_ranges.clear();
    scratch.alias_token_ranges.clear();
    scratch.alias_part_token_spans.clear();

    if !aliases.is_empty() {
        for part in aliases.split('|') {
            normalize_for_scoring(part, &mut scratch.alias_tmp, None);
            if !scratch.alias_tmp.is_empty() {
                let base = scratch.alias_buf.len();
                scratch.alias_buf.push_str(&scratch.alias_tmp);
                scratch.alias_part_ranges.push((base, scratch.alias_buf.len()));

                let tok_start = scratch.alias_token_ranges.len();
                let mut offset = base;
                for tok in scratch.alias_tmp.split(' ') {
                    scratch.alias_token_ranges.push((offset, offset + tok.len()));
                    offset += tok.len() + 1;
                }
                scratch.alias_part_token_spans.push((tok_start, scratch.alias_token_ranges.len()));
            }
        }
    }

    let mut score = js_min(js_max(-bm25, 0.0), 40.0);
    let all_exact_in_name = !q.tokens.is_empty()
        && q.tokens.iter().enumerate().all(|(i, &qt)| {
            has_exact_whole_word(qt, q.token_utf16_lens[i], &scratch.name_norm, &scratch.name_token_ranges)
        });

    let mut best_alias_precision = 0.0_f64;
    if !q.tokens.is_empty() && !scratch.alias_part_token_spans.is_empty() {
        for &(ts, te) in &scratch.alias_part_token_spans {
            let a_ranges = &scratch.alias_token_ranges[ts..te];
            if q.tokens.iter().enumerate().all(|(i, &qt)| has_exact_whole_word(qt, q.token_utf16_lens[i], &scratch.alias_buf, a_ranges)) {
                best_alias_precision = best_alias_precision.max(1.0_f64.min((q.tokens.len() as f64) / (a_ranges.len().max(1) as f64)));
            }
        }
    }

    if scratch.name_norm == q.query_norm {
        score += 140.0;
    } else if scratch.alias_part_ranges.iter().any(|&(s, e)| &scratch.alias_buf[s..e] == q.query_norm) {
        score += 105.0;
    } else if best_alias_precision > 0.0 && !all_exact_in_name {
        score += 25.0 + 65.0 * best_alias_precision;
    } else if all_exact_in_name {
        let name_precision = 1.0_f64.min((q.tokens.len() as f64) / (scratch.name_token_ranges.len().max(1) as f64));
        let alias_bonus = if best_alias_precision > 0.0 { 25.0 + 65.0 * best_alias_precision } else { 0.0 };
        score += js_max(25.0 + 50.0 * name_precision, alias_bonus);

        let first_tok = scratch.name_token_ranges.first().map(|&(s, e)| &scratch.name_norm[s..e]);
        if scratch.name_norm.starts_with(&q.query_norm_space)
            || starts_with_lowercase_prefix(name, &q.query_norm_comma)
            || (q.tokens.len() == 1 && matches!(first_tok, Some(t) if t == q.tokens[0] || is_plural_pair(q.tokens[0], t)))
        {
            score += 20.0;
        }
        if q.tokens.len() == 1 && scratch.name_token_ranges.iter().any(|&(s, e)| &scratch.name_norm[s..e] == "whole") {
            score += 35.0;
        }
    } else if scratch.name_norm.starts_with(&q.query_norm) {
        score += 18.0;
    }

    for &(s, e) in &scratch.name_token_ranges {
        let nt = &scratch.name_norm[s..e];
        if is_subpart_penalty_token(nt) && !q.tokens.contains(&nt) {
            score -= 32.0;
        }
    }

    let has_aliases = !scratch.alias_token_ranges.is_empty();
    let has_brand = !scratch.brand_token_ranges.is_empty();
    let mut matched_count = 0usize;
    let mut token_score_sum = 0.0_f64;
    for (idx, &qt) in q.tokens.iter().enumerate() {
        let qt_len = q.token_utf16_lens[idx];
        let in_name = best_token_match_score(qt, qt_len, &scratch.name_norm, &scratch.name_token_ranges, &mut scratch.dl);
        let best = if in_name >= 0.9 {
            // Neither alias (*0.9 <= 0.9) nor brand (*0.75 <= 0.75) can beat >= 0.9
            in_name
        } else {
            let in_alias = if has_aliases {
                best_token_match_score(qt, qt_len, &scratch.alias_buf, &scratch.alias_token_ranges, &mut scratch.dl) * 0.9
            } else {
                0.0
            };
            let cur = js_max(in_name, in_alias);
            if cur >= 0.75 || !has_brand {
                cur
            } else {
                let in_brand = best_token_match_score(qt, qt_len, &scratch.brand_norm, &scratch.brand_token_ranges, &mut scratch.dl) * 0.75;
                js_max(cur, in_brand)
            }
        };
        token_score_sum += best;
        if best >= 0.55 {
            matched_count += 1;
        }
    }

    let coverage = if !q.tokens.is_empty() { (matched_count as f64) / (q.tokens.len() as f64) } else { 0.0 };
    score += token_score_sum * 28.0 + coverage * 30.0;
    if matched_count == q.tokens.len() && !q.tokens.is_empty() {
        score += 25.0;
    }
    if accuracy_tier == 1.0 { score += 24.0; }
    else if accuracy_tier == 2.0 { score += 14.0; }
    else if accuracy_tier == 3.0 { score += 6.0; }

    score += js_min(js_max(search_rank, 0.0), 100.0) * 0.35;
    if let Some(ref req_region) = q.region_upper {
        if eq_ignore_case_upper(region, req_region) {
            score += 14.0;
        }
    }
    score - (utf16_len(name).min(90) as f64) * 0.08
}

#[inline]
fn js_sort_diff(diff: f64) -> Ordering {
    if diff < 0.0 { Ordering::Less } else if diff > 0.0 { Ordering::Greater } else { Ordering::Equal }
}

struct ScoredItem {
    index: u32,
    score: f64,
    accuracy_tier: f64,
    search_rank: f64,
    name_utf16_len: usize,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_ascii_and_unicode_diacritics() {
        let mut out = String::new();
        let mut ranges = Vec::new();
        normalize_for_scoring("Crème Brûlée, Fresh!", &mut out, Some(&mut ranges));
        assert_eq!(out, "creme brulee fresh");
        let toks: Vec<&str> = ranges.iter().map(|&(s, e)| &out[s..e]).collect();
        assert_eq!(toks, vec!["creme", "brulee", "fresh"]);

        normalize_for_scoring("  Ben & Jerry's  ", &mut out, Some(&mut ranges));
        assert_eq!(out, "ben jerry s");
    }

    #[test]
    fn bounded_damerau_levenshtein_matches_transpositions_and_cutoff() {
        let mut dl = DlScratch::new();
        assert_eq!(dl.distance_bounded2("chiken", "chicken"), 1);
        assert_eq!(dl.distance_bounded2("brest", "breast"), 1);
        assert_eq!(dl.distance_bounded2("ab", "ba"), 1);
        assert_eq!(dl.distance_bounded2("strawbery", "strawberry"), 1);
        assert_eq!(dl.distance_bounded2("abcdef", "uvwxyz"), 3);
    }

    #[test]
    fn rejects_malformed_binary_input() {
        STATE.with(|cell| {
            let mut st = cell.borrow_mut();
            st.in_buf.clear();
            st.in_buf.extend_from_slice(&[1, 2]);
        });
        assert_eq!(rank_candidates_bin(2), u32::MAX);
    }
}
