// Number in Vietnamese words: subtract all values of the number of people speaking S (the numbers "12,990,000", "8GB", "6%",
// and the number read as "12 million nine hundred", "one and a half million", "50 thousand") to check for non-numeric graphs,
// and the Vietnamese-style number format (1,234,567 · 12.99).

const DIGIT = { 'no, not at all': 0, 'one': 1, 'fashion': 1, 'hai': 2, 'ba': 3, 'four': 4, 'private': 4, 'five': 5, 'five of them': 5, 'I\'m going to touch it': 5, 'six of them': 6, 'seven': 7, 'seven': 7, 'eight': 8, 'nine': 9 };
const MULT = { 'thousands of them': 1e3, 'thousands of them': 1e3, 'k': 1e3, 'million': 1e6, 'tr': 1e6, 'I\'m going to go': 1e6, 'I\'m not going to': 1e9, 'it\'s a billion': 1e9 };
const norm = (w) => String(w).toLowerCase().normalize('NFC').replace(/^[^\p{L}\p{N}%]+|[^\p{L}\p{N}%]+$/gu, '');

/* * "12,990,000" → 129,90000 · "12.99" → 12.99 · "1.5" → 1.5 · "4060" → 4060. null if it is not a number. */
export function parseDigits(s) {
  const m = /^(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)/.exec(s);
  if (!m) return null;
  const raw = m[1];
  // thousand group: 12,990,000 · 300,000 · 1,500 (exactly three digits after each character); the remaining character is the decimal
  const v = /^\d{1,3}([.,]\d{3})+$/.test(raw) ? Number(raw.replace(/[.,]/g, '')) : Number(raw.replace(',', '.'));
  return Number.isFinite(v) ? { value: v, rest: s.slice(raw.length) } : null;
}

/* *
 * All numeric values in the string. Returns {value, from, to}
 * Includes: single digits, combined numbers with factor (see/million/billion/half), letter readings, and two consecutive digit combinations
 * ("40 60" → 4060, card name or split by earpiece).
 */
export function extractNumbers(words) {
  const toks = words.map(norm);
  const out = [];
  const push = (value, from, to) => { if (Number.isFinite(value)) out.push({ value: +value.toPrecision(12), from, to }); };
  let k = 0;
  while (k < toks.length) {
    const t = toks[k];
    const d = parseDigits(t);
    const isWordNum = DIGIT[t] !== undefined || t === 'ten' || t === 'thirty' || t === 'one hundred';
    if (!d && !isWordNum) { k++; continue; }
    // a set of numbers: digits / letters read number / coefficient connected
    // prev: 'digit' (only one digit) | 'tens' | 'hundred' | 'mult' | 'linh'
    let total = 0; let cur = 0; let last = 0; let lastMult = 0; let j = k; let any = false; let prev = '';
    for (; j < toks.length; j++) {
      const w = toks[j];
      const dg = parseDigits(w);
      if (dg) {
        if (any && (prev === 'digit' || prev === 'half')) break; // "40 60", "2 years", "9 and a half 98": new number, not the same phrase
        push(dg.value, j, j);
        cur += dg.value; last = dg.value; any = true; lastMult = 0; prev = 'digit';
        const unit = norm(dg.rest);
        if (MULT[unit]) { total = total < MULT[unit] ? (total + (cur || 1)) * MULT[unit] : total + (cur || 1) * MULT[unit]; cur = 0; lastMult = MULT[unit]; prev = 'mult'; }
        continue;
      }
      if (DIGIT[w] !== undefined) {
        if (any && (prev === 'digit' || prev === 'half')) break;
        if (w === 'five' && !any) {
          // "five" is also "year": the first one is just a number followed by ten/hundred/percentage
          const nx = toks[j + 1];
          if (!(nx in MULT || nx === 'thirty' || nx === 'one hundred')) break;
        }
        if ((w === 'private' || w === 'no, not at all') && !any) break;
        cur += DIGIT[w]; last = DIGIT[w]; any = true; lastMult = 0; prev = 'digit'; continue;
      }
      if (w === 'ten') { if (any && prev === 'digit') break; cur += 10; last = 10; any = true; lastMult = 0; prev = 'tens'; continue; }
      if (w === 'thirty' && prev === 'digit') { cur = cur - last + last * 10; last *= 10; prev = 'tens'; continue; }
      if (w === 'one hundred' && prev === 'digit') { cur = cur - last + last * 100; last *= 100; lastMult = 100; prev = 'hundred'; continue; }
      if ((w === 'linh' || w === 'it\'s a rare one') && prev === 'hundred') { prev = 'linh'; continue; }
      if (MULT[w] && any && prev !== 'mult') {
        total = total < MULT[w] ? (total + cur) * MULT[w] : total + cur * MULT[w];
        cur = 0; last = 0; lastMult = MULT[w]; prev = 'mult'; continue;
      }
      if ((w === 'half' || w === 'I\'m not going anywhere') && lastMult) { total += lastMult / 2; lastMult = 0; prev = 'x'; continue; }
      if ((w === 'half' || w === 'I\'m not going anywhere') && prev === 'digit') { cur += 0.5; prev = 'half'; continue; } // - Nine and a half
      break;
    }
    if (any) {
      const v = total + cur;
      push(v, k, Math.max(k, j - 1));
      if (cur && total) push(cur, k, j - 1);
    }
    // two consecutive digits → combined ("40" "60" → 4060)
    const a = parseDigits(toks[k]); const b = parseDigits(toks[k + 1] || '');
    if (a && b && /^\d+$/.test(toks[k]) && /^\d+$/.test(toks[k + 1])) push(Number(toks[k] + toks[k + 1]), k, k + 1);
    k = Math.max(k + 1, j);
  }
  return out;
}

/* * The number subtracted from a string of letters */
export const numbersInText = (s) => extractNumbers(String(s).split(/\s+/).filter(Boolean)).map((x) => x.value);

/* * v has "spoken" zero: matches one value in the word (allowing for a change of thousand/million/trillion units) */
export function spokenMatch(v, spoken) {
  if (!Number.isFinite(v)) return false;
  const eq = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  for (const s of spoken) {
    if (eq(v, s)) return true;
    for (const m of [1e3, 1e6, 1e9]) if (eq(v * m, s) || eq(v, s * m)) return true;
  }
  return false;
}

/* * The format of the Vietnamese type is: 12990000 → "12,990,000", 12.99 → "12.99" */
export function fmtVi(v, decimals = null) {
  if (!Number.isFinite(v)) return String(v);
  const dec = decimals ?? (Number.isInteger(v) ? 0 : Math.min(2, (String(v).split('.')[1] || '').length));
  const [i, f] = Math.abs(v).toFixed(dec).split('.');
  return (v < 0 ? '−' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (f ? ',' + f : '');
}

// The unit that comes with the number is
// The numeric graph must have the unit of the user.
const UNITS = new Map([
  ['million', 'million'], ['tr', 'million'], ['I\'m going to go', 'million'], ['thousands of them', 'thousands of them'], ['thousands of them', 'thousands of them'], ['k', 'thousands of them'], ['I\'m not going to', 'I\'m not going to'], ['it\'s a billion', 'I\'m not going to'],
  ['what?', 'what?'], ['copper', 'what?'], ['I\'m not sure', 'what?'], ['vnd', 'what?'], ['usd', 'USD'], ['$', 'USD'], ['$', 'USD'],
  ['%', '%'], ['gb', 'GB'], ['g', 'GB'], ['tb', 'TB'], ['mb', 'MB'], ['ghz', 'GHz'], ['mhz', 'MHz'], ['hz', 'Hz'], ['fps', 'FPS'],
  ['w', 'W'], ['I\'m going to go', 'W'], ['mah', 'mAh'], ['inch', 'inch'], ['nm', 'nm'], ['bit', 'bit'], ['multiply', 'multiply'], ['flow', 'flow'],
  ['five', 'five'], ['month', 'month'], ['week', 'week'], ['day', 'day'], ['now, now', 'now, now'], ['one minute', 'one minute'], ['just a second', 'just a second'], ['this time', 'this time'], ['degree', '°'],
]);
const normU = (w) => String(w).toLowerCase().normalize('NFC').replace(/^[^\p{L}\p{N}%$]+|[^\p{L}\p{N}%$]+$/gu, '');
/* * The unit displayed is one letter ("million", "GB", "percent"...) or null. */
export const unitOf = (w) => UNITS.get(normU(w)) ?? null;
/* * The unit name is standardized (compare two units) */
export const sameUnit = (a, b) => !!a && !!b && (UNITS.get(normU(a)) ?? normU(a)) === (UNITS.get(normU(b)) ?? normU(b));
const BRIDGE = new Set(['-', '–', '—', 'there you go', 'I\'m coming', 'hay', 'or', 'and', 'half', 'I\'m not going anywhere', 'more than', 'what?', 'it\'s a rare one', 'x']);

/* *
 * The unit of the speaker is placed immediately after the number in the idx: adjacent ("16GB", "6%"), secondary ("30 million", "80 percent"),
 * or after an entire sequence/interval ("22-23 million", "35, 37, 38 million"). Returns {unit, at: unit character index} or null.
 */
export function unitAfter(tokens, idx) {
  const t = String(tokens[idx] ?? '');
  const d = parseDigits(normU(t).replace(/^[-–]/, ''));
  if (d && d.rest) { const u = unitOf(d.rest); if (u) return { unit: u, at: idx }; }
  for (let j = idx + 1; j < Math.min(tokens.length, idx + 7); j++) {
    const w = normU(tokens[j]).replace(/^[-–]/, '');
    if (!w && /[-–,]/.test(String(tokens[j]))) continue;
    if (w === 'section' && normU(tokens[j + 1] || '') === 'one hundred') return { unit: '%', at: j + 1 };
    const u = unitOf(w);
    if (u && !(u === 'five' && DIGIT[normU(tokens[j + 1] || '')] !== undefined)) return { unit: u, at: j };
    const dg = parseDigits(w);
    if (dg && dg.rest) { const u2 = unitOf(dg.rest); if (u2) return { unit: u2, at: j }; }
    if (dg || BRIDGE.has(w) || DIGIT[w] !== undefined || w === 'thirty' || w === 'ten' || w === 'one hundred') continue;
    return null;
  }
  return null;
}

const QFILL = new Set(['close up', 'about', 'range', 'more than', 'close', 'down there', 'it\'s up', 'size', 'from', 'there you go', 'I\'m coming', 'just', 'what\'s left?', 'get up there', 'get down!', 'the price', 'watch out', 'the salt', 'hay', 'or', 'and', 'half', '~', '±', '-', '–', '—', '≈']);
/* *
 * The character on the graph is a quantity (index + buffer "saturation/distance/width"...+ units) no, and has there been a unit?
 * "sort of 30" → {quantity:true, unit:null} · "35, 37, 38" → quantity · "16GB" → unit GB · "RTX 5070 Ti" → not the quantity.
 */
export function quantityText(text) {
  const toks = String(text).split(/[\s,/]+/).map((x) => x.trim()).filter(Boolean);
  let nums = 0; let unit = null;
  for (let k = 0; k < toks.length; k++) {
    const w = normU(toks[k]).replace(/^[-–~≈]/, '');
    if (!w) continue;
    const d = parseDigits(w);
    if (d) { nums++; if (d.rest) { const u = unitOf(d.rest); if (!u && !/^[-–]\d/.test(d.rest)) return { quantity: false, unit: null }; unit = unit || u; } continue; }
    if (w === 'section' && normU(toks[k + 1] || '') === 'one hundred') { unit = unit || '%'; k++; continue; }
    const u = unitOf(w);
    if (u && nums) { unit = unit || u; continue; }
    if (QFILL.has(w)) continue;
    return { quantity: false, unit: null };
  }
  return { quantity: nums > 0, unit };
}
