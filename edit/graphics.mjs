// The graphics[] in EDL class is counter, bar_chart, compare, spec_table, checklist, price_tag, sticker,
// line_chart, title_card
// 1. LLM selects the appropriate paragraph (--target) and plans the graphic according to the desired order; check code (the number must be in the word, the correct type,
// shape is in the hold, large graph does not overlap) , wrong if LLM repair a loop, still wrong if it is damaged.
// 2. Code change of source index → second (start/end + current mark per line), hold ≥ 1.5 s, add slight zoom + sfx when entered,
// and then set the image zoom position (the original frame, after reframe + zoom, due to `reeledit faces` measured).
// 3. Draw in the HyperFrames scene of the subtitle class: HTML/SVG, render t purely by t.
import { extractNumbers, numbersInText, spokenMatch, fmtVi, unitAfter, unitOf, sameUnit, quantityText } from './numbers.mjs';
import { toOutputNearest, inKeep, timelineOf, outputDuration, hookDur, OUT, SAFE } from './edl.mjs';

export const GRAPHIC_TYPES = ['counter', 'bar_chart', 'compare', 'spec_table', 'checklist', 'price_tag', 'sticker', 'line_chart', 'title_card'];
export const BIG = new Set(['bar_chart', 'compare', 'spec_table', 'checklist', 'line_chart', 'title_card']);
export const MIN_GRAPHIC = 1.5;   // second out
export const HOLD = 0.7;          // holds after the last word of the graph
export const MAX_GRAPHIC = 14;
export const ENTER = 0.35; export const LEAVE = 0.22; // matches the region of the glare drawn in reeledit.py
const W_BIG = 840; const W_SMALL = 620;
const key = (w) => String(w).toLowerCase().normalize('NFC').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// ---- medium-sized characters (in order of the average character width of Vietnamese Pro/Manrope)
const CHAR = 0.6; const CHAR_UP = 0.7;
/* * Maximum font size ≤ max for text to fit widthPx on top `lines` line; null if it has to be less than min. */
export function fitSize(text, widthPx, max, min = 22, { upper = false, lines = 1 } = {}) {
  const n = Math.max(1, [...String(text)].length);
  const s = Math.floor((widthPx * lines) / (n * (upper ? CHAR_UP : CHAR)));
  if (s >= max) return max;
  return s >= min ? s : null;
}

// ---- the original size (not reduced) of each category: layout code and common HTML ---------------------------
const HDR = 92;
export function baseSize(g) {
  const d = g.data; const hdr = d.title || d.unit ? HDR : 0;
  switch (g.type) {
    case 'counter': return { w: W_SMALL, h: d.label ? 250 : 190 };
    case 'price_tag': return { w: W_SMALL, h: 220 + (d.label ? 50 : 0) + (d.old != null ? 56 : 0) };
    case 'sticker': return { w: Math.min(W_BIG, 100 + [...d.text].length * 42), h: 130 };
    case 'title_card': return { w: W_BIG, h: d.kicker ? 270 : 210 };
    case 'bar_chart': return { w: W_BIG, h: hdr + 60 + 380 };
    case 'line_chart': return { w: W_BIG, h: hdr + 60 + 340 };
    case 'compare': return { w: W_BIG, h: hdr + 112 + d.rows.length * 92 + 60 };
    case 'spec_table': return { w: W_BIG, h: hdr + d.rows.length * 84 + 60 };
    case 'checklist': return { w: W_BIG, h: hdr + d.items.length * 88 + 60 };
    default: return { w: W_BIG, h: 300 };
  }
}

// Select a section or target
/* * The original release is desired for a string [a..b] when the pause interval is subtracted ≤ pause. */
export function speechSeconds(words, a, b, pause = 0.3) {
  let s = 0;
  for (let i = a; i <= b; i++) {
    s += Math.max(0.05, words[i].e - words[i].s);
    if (i < b) s += Math.min(pause, Math.max(0, words[i + 1].s - words[i].e));
  }
  return s;
}

function linesWithIndex(words, { exclude = null, showSec = true } = {}) {
  const lines = []; let line = []; let skipped = false;
  const flush = () => { if (line.length) { lines.push(line.join(' ')); line = []; } };
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (exclude?.has(w.i)) { if (!skipped) { flush(); lines.push('... (you are not using) ...'); skipped = true; } continue; }
    skipped = false;
    if (!line.length && showSec) line.push(`(${w.s.toFixed(1)}s)`);
    line.push(`[${w.i}]${w.w}`);
    if (/[.?!]$/.test(w.w) || line.length > 18) flush();
  }
  flush();
  return lines.join('\n');
}

export function buildSelectPrompt({ words, target, style, content, names, duration, errors, previous }) {
  return `You're the editor of TikTok/Reels/Shorts ${(duration / 60).toFixed(1)} one minute.
Task: select the BEST sections to merge into a short approximation ${target} seconds (after the pause), keeping the time order.
It only returns ONE JSON block.

# Type of edit: ${style.name}
${style.guide.split('\n## ')[0]}

# The user's instructions
${content?.trim() || '(no)'}

# The name's right
${names?.length ? names.join(', ') : '(no)'}

# Copy ([i] = number of letters, beginning with the source second)
${linesWithIndex(words)}

# The format returns
{
  "segments": [{"from": <i>, "to": <i>, "role": "hook|body|end", "why": "<ngắn>"}],
  "notes": "<1 line: short nói about what>"
}
The rules:
- The hook must keep the viewer engaged for the first two seconds: curious questions, shocking numbers, strong comments.
- The end is the keynote, listen to the whole thing.
- in the middle (role "body"): main ideas, preferring where the speaker reads the BODY (price, %, FPS, parameters, comparison) because this type has a graph.
- Each paragraph begins at the beginning of a sentence and ends at the end (≥ 4 characters).
- Total speaking time ~ ${target} seconds (self-calculating code; allowed ${Math.round(target * 0.8)}–${Math.round(target * 1.3)} leave out the greeting, the hype, the channel commercials.
${errors ? `\n# The first time, the next\nJSON the last time:\n${previous}\nThe error:\n${errors.map((e) => '- ' + e).join('\n')}\n` : ''}`;
}

/* * Select the section{segments}, seconds}. */
export function checkSelection(sel, words, target, pause = 0.3) {
  const errors = []; const n = words.length; const segs = [];
  const raw = Array.isArray(sel?.segments) ? sel.segments : null;
  if (!raw?.length) return { errors: ['it\'s missing the "segments"'], clean: { segments: [] }, seconds: 0 };
  let last = -1;
  for (const s of [...raw].sort((a, b) => a.from - b.from)) {
    if (!Number.isInteger(s.from) || !Number.isInteger(s.to) || s.from < 0 || s.to >= n || s.from > s.to) { errors.push(`section ${JSON.stringify(s)}: from/to not valid (0..${n - 1})`); continue; }
    if (s.from <= last) { errors.push(`section ${s.from}–${s.to} previously on Husband`); continue; }
    if (s.to - s.from < 3) { errors.push(`section ${s.from}–${s.to} too short (< 4 characters)`); continue; }
    segs.push({ from: s.from, to: s.to, role: ['hook', 'body', 'end'].includes(s.role) ? s.role : 'body', why: String(s.why || '') });
    last = s.to;
  }
  if (segs.length && segs[0].role !== 'hook') errors.push('the first part should be "hook"');
  if (segs.length && segs[segs.length - 1].role !== 'end') errors.push('the end should be "end"');
  const seconds = segs.reduce((a, s) => a + speechSeconds(words, s.from, s.to, pause), 0);
  if (seconds < target * 0.8 || seconds > target * 1.3) errors.push(`total ${seconds.toFixed(1)} s, need ${Math.round(target * 0.8)}–${Math.round(target * 1.3)} s (target) ${target} s)`);
  return { errors, clean: { segments: segs }, seconds };
}

/* * The option is broken after two rounds: keep the section valid, too long and remove the body from the end up */
function trimSelection(segs, words, target, pause) {
  const out = [...segs];
  const total = () => out.reduce((a, s) => a + speechSeconds(words, s.from, s.to, pause), 0);
  while (total() > target * 1.3 && out.length > 2) {
    const k = out.map((s, i) => [s, i]).filter(([s, i]) => s.role === 'body' && i > 0 && i < out.length - 1).pop();
    if (!k) break;
    out.splice(k[1], 1);
  }
  return out;
}

/* * --target: LLM select paragraphs → {exclude:Set(number of unused characters), segments, seconds, warnings}. */
export async function selectSegments({ words, target, style, content, names, duration, callClaude, parse, log = console.log }) {
  const pause = Math.min(style.pause ?? 0.3, 0.3);
  let text = ''; let prev = null; const warnings = [];
  for (let round = 1; round <= 2; round++) {
    let checked;
    try {
      const r = await callClaude(buildSelectPrompt({ words, target, style, content, names, duration, errors: prev?.errors, previous: prev ? text.slice(0, 4000) : '' }), { log });
      text = r.text;
      checked = checkSelection(parse(text), words, target, pause);
    } catch (e) { checked = { errors: [`I can't read the JSON: ${e.message}`], clean: { segments: [] }, seconds: 0 }; }
    if (!checked.errors.length) { prev = checked; break; }
    log(`  choose the circle ${round}: ${checked.errors.slice(0, 3).join('; ')}`);
    prev = checked;
    if (round === 2) warnings.push(...checked.errors.map((e) => 'select the section: ' + e));
  }
  let segs = prev.clean.segments;
  if (!segs.length) throw new Error('LLM could not select any passage for --target');
  segs = trimSelection(segs, words, target, pause);
  const keepIdx = new Set();
  for (const s of segs) for (let i = s.from; i <= s.to; i++) keepIdx.add(i);
  const exclude = new Set(words.filter((w) => !keepIdx.has(w.i)).map((w) => w.i));
  const seconds = segs.reduce((a, s) => a + speechSeconds(words, s.from, s.to, pause), 0);
  return { exclude, segments: segs, seconds, warnings };
}

// The first one is the graphic plan
/* * This type of graphics is used (style.graphics.types; not listed, all nine types) */
export const allowedTypes = (style) => (Array.isArray(style?.graphics?.types) && style.graphics.types.length ? style.graphics.types.filter((t) => GRAPHIC_TYPES.includes(t)) : GRAPHIC_TYPES);

/* * What the engine itself draws on the style card, so that LLM doesn't overlap */
function engineNotes(style) {
  const n = [];
  if (style.graphics?.pinFirst) n.push('- title_card ONLY pinned at the edge throughout the clip (shrinking after 3 seconds): only one title_card in the first word is kept, no other large graphics are added.');
  if (style.graphics?.stepTracker) n.push('- Code draws the step progress bar at the edge throughout the clip, each title_card has a kicker "TICK N" is one dot (tick when moving on): write the correct kicker in the form of "TICKE 1", "TICKS 2"...');
  if (style.hook?.text) n.push('- Code automatically draws the first 0-2 seconds of hookText: DO NOT use title_card as a hook.');
  return n.length ? `\n# The engine made itself\n${n.join('\n')}\n` : '';
}

export function buildGraphicsPrompt({ words, exclude, style, content, names, errors, previous }) {
  const g = style.graphics;
  const types = allowedTypes(style);
  return `You're the graphic designer for a Vietnamese short.
Read the transcript (only the portion that is retained) and plan a diagram of the presentation in time for the speaker to speak.
It only returns ONE JSON block.

# Type of edit: ${style.name}
${style.guide}

# The user's instructions
${content?.trim() || '(no)'}

# Correct proper name (use the correct spelling on label)
${names?.length ? names.join(', ') : '(no)'}

# Transcript ([i] = number of letters; beginning of line is source second; listener may misspell proper name)
${linesWithIndex(words, { exclude })}
${engineNotes(style)}
# Graphic types used for this type (at/until/word is the letter index [i]; NO other type)
${[
    ['counter', "counter: the number that counts when a speaker reads a number<number>\"prefix\": \"suffix\": \"million\"|%|FPS|GB…\",\"label\":\"<≤ 26 ký tự>\"}"],
    ['price_tag', "the price tag is marked down<number>\"suffix\": \"million\", \"label\":<device name ≤ 24>\",\"old\":<giá cũ, optional>}"],
    ['sticker', "sticker: type the short letters down<≤ 16 ký tự>\"}"],
    ['bar_chart', "bar_chart: 2–5 comparison bars, bars rise as the speaker names each item. {\"type\":\"bar_chart\",\"at\":i,\"until\":j,\"title\":\"<≤ 30>\",\"unit\":\"triệu\",\"items\":[{\"label\":\"<≤ 12>\",\"value\":<number>,\"word\":i}]}"],
    ['line_chart', "line_chart: 3–7 price points moving over time/mốc. {\"type\":\"line_chart\",\"at\":i,\"until\":j,\"title\":\"<≤ 30>\",\"unit\":\"triệu\",\"points\":[{\"label\":\"<≤ 8>\",\"value\":<number>,\"word\":i}]}"],
    ['compare', "compare: A vs B table, dòng reveals gradually. {\"type\":\"compare\",\"at\":i,\"until\":j,\"title\":\"<≤ 30, optional>\",\"a\":\"<≤ 12>\",\"b\":\"<≤ 12>\",\"rows\":[{\"label\":\"<≤ 14>\",\"a\":\"<≤ 12>\",\"b\":\"<≤ 12>\",\"word\":i,\"winner\":\"a|b|null\"}]} (1–5 dòng)"],
    ['spec_table', "spec_table: spec table, dòng pops up with the words. {\"type\":\"spec_table\",\"at\":i,\"until\":j,\"title\":\"<≤ 30>\",\"unit\":\"<shared unit of the number cells, optional>\",\"rows\":[{\"label\":\"<≤ 14>\",\"value\":\"<≤ 14>\",\"word\":i}]} (1–6 dòng)"],
    ['checklist', "checklist: các ý tick dần. {\"type\":\"checklist\",\"at\":i,\"until\":j,\"title\":\"<≤ 30, optional>\",\"items\":[{\"text\":\"<≤ 30>\",\"word\":i,\"ok\":true|false}]} (2–5 ý)"],
    ['title_card', "title_card: the chapter card when you move a large object<≤ 20, optional>\",\"title\":\"<≤ 28>\"}"],
  ].filter(([t]) => types.includes(t)).map(([, l]) => '- ' + l).join('\n')}
Any type that accepts "estimate": true if there is a number you are not directly inferring.

# The format returns
{ "graphics": [ ... ], "notes": "<1 line>" }

The rules:
- What? every number on the graph must be the number of people who say TRUE in the text. It's not made up, it's not rounded, and it doesn't count. The person who says "9 1/2" → value 9.5, suffix "million". Approximately "22-23" → using a number that has been spoken or written "22-23".
- Thank you all numbers must be in the user unit (million, thousand, %, GB, FPS, W...): in the suffix/unit, or right in the box ("30 million"). The speaker omits the unit whose pre-/post sentence is speaking of the same number type (the person reading a value in millions) and still writes that unit. No record of the number of slips.
- What's that? "at" = the first letter of that idea (the current graph), "until" = the last word of the idea; each line/column/point has "word" = the speaker's word for that item (at ≤ word ≤ until). Counter/price_tag: "at" is the letter of the number itself.
- The graphs (bar_chart, line_chart compare, spec_table, checklist, title_card) are NOT overlapping. The small graphics (counter, price_tag, sticker) do not overlap, but represent the same large graphic only by adding to it.
- Each graph is present for at least 1.5 seconds (code keeps itself ~0.7 s after "until") ${g.perMinute[0]}–${g.perMinute[1]} it's not every sentence.
- Use only the words in the retained portion, short labels, spelled correctly (see "RTX 5070 Ti"), no full flower except for the sticker.
${errors ? `\n# The first time, the next\nJSON the last time:\n${previous}\nThe error:\n${errors.map((e) => '- ' + e).join('\n')}\n` : ''}`;
}

/* *
 * Graphic design check. words: whole letter (index = position). usable(i): the i is retained.
 * spoken: the numeric values in words (extractNumbers on each letter + numbers in the user's own name).
 * Returns {errors, clean: [valid field]}.
 */
export function checkGraphics(plan, words, usable, spoken, types = GRAPHIC_TYPES) {
  const errors = []; const clean = [];
  const list = Array.isArray(plan?.graphics) ? plan.graphics : null;
  if (!list) return { errors: ['it\'s a lack of graphics'], clean };
  const n = words.length;
  const idx = (i) => Number.isInteger(i) && i >= 0 && i < n;
  list.forEach((g, gi) => {
    const errs = []; const where = `graphics[${gi}] (${g?.type})`;
    const bad = (m) => errs.push(`${where}: ${m}`);
    if (!g || !GRAPHIC_TYPES.includes(g.type)) { errors.push(`${where}: type not valid (includes: ${types.join(', ')})`); return; }
    if (!types.includes(g.type)) { errors.push(`${where}This one doesn't work ${g.type} (Only: ${types.join(', ')})`); return; }
    if (!idx(g.at) || !idx(g.until) || g.at > g.until) { errors.push(`${where}: at/until is invalid (0..${n - 1}, at ≤ until)`); return; }
    if (!usable(g.at) || !usable(g.until)) bad(`at ${g.at}/until ${g.until} it's in the missing words`);
    const estimate = g.estimate === true;
    const numOk = (v, what) => { if (!estimate && !spokenMatch(v, spoken)) bad(`${what} ${v} it's not in the speaker`); };
    const textOk = (s, what, max, { need = true } = {}) => {
      const t = typeof s === 'string' || typeof s === 'number' ? String(s).trim() : '';
      if (!t) { if (need) bad(`lack of ${what}`); return ''; }
      if ([...t].length > max) bad(`${what} "${t}"too long ${max} characters`);
      for (const v of numbersInText(t)) numOk(v, `number in ${what} "${t}"`);
      return t;
    };
    const wordOk = (i, what) => {
      if (!idx(i)) { bad(`${what}: "word" is not valid`); return false; }
      if (i < g.at || i > g.until) bad(`${what}: word ${i} lies outside at..until (${g.at}..${g.until})`);
      if (!usable(i)) bad(`${what}: word ${i} it's in the missing words`);
      return true;
    };
    const num = (v, what) => { const x = Number(v); if (v === null || v === '' || !Number.isFinite(x)) { bad(`${what} it's a number`); return null; } numOk(x, what); return x; };
    const out = { type: g.type, at: g.at, until: g.until, estimate, data: {} };
    const d = out.data;
    switch (g.type) {
      case 'counter': case 'price_tag': {
        d.value = num(g.value, 'value');
        d.prefix = textOk(g.prefix, 'prefix', 6, { need: false });
        d.suffix = textOk(g.suffix, 'suffix', 10, { need: false });
        d.label = textOk(g.label, 'label', g.type === 'counter' ? 26 : 24, { need: false });
        if (g.type === 'price_tag' && g.old != null && g.old !== '') d.old = num(g.old, 'old');
        break;
      }
      case 'sticker': d.text = textOk(g.text, 'text', 16); break;
      case 'title_card': d.kicker = textOk(g.kicker, 'kicker', 20, { need: false }); d.title = textOk(g.title, 'title', 28); break;
      case 'bar_chart': case 'line_chart': {
        const arr = g.type === 'bar_chart' ? g.items : g.points;
        const [lo, hi] = g.type === 'bar_chart' ? [2, 5] : [3, 7];
        d.title = textOk(g.title, 'title', 30, { need: false }); d.unit = textOk(g.unit, 'unit', 10, { need: false });
        if (!Array.isArray(arr) || arr.length < lo || arr.length > hi) { bad(`I need it ${lo}–${hi} ${g.type === 'bar_chart' ? 'items' : 'points'}`); break; }
        d[g.type === 'bar_chart' ? 'items' : 'points'] = arr.map((it, k) => {
          wordOk(it?.word, `subject ${k}`);
          return { label: textOk(it?.label, `subject label ${k}`, g.type === 'bar_chart' ? 12 : 8), value: num(it?.value, `item value ${k}`), word: it?.word, hi: it?.highlight === true };
        });
        break;
      }
      case 'compare': {
        d.title = textOk(g.title, 'title', 30, { need: false }); d.unit = textOk(g.unit, 'unit', 10, { need: false }); d.a = textOk(g.a, 'a', 12); d.b = textOk(g.b, 'b', 12);
        if (!Array.isArray(g.rows) || g.rows.length < 1 || g.rows.length > 5) { bad('I need 1-5 rows'); break; }
        d.rows = g.rows.map((r, k) => { wordOk(r?.word, `line ${k}`); return { label: textOk(r?.label, `label line ${k}`, 14), a: textOk(r?.a, `a line ${k}`, 12), b: textOk(r?.b, `line b ${k}`, 12), word: r?.word, winner: ['a', 'b'].includes(r?.winner) ? r.winner : null }; });
        break;
      }
      case 'spec_table': {
        d.title = textOk(g.title, 'title', 30, { need: false }); d.unit = textOk(g.unit, 'unit', 10, { need: false });
        if (!Array.isArray(g.rows) || g.rows.length < 1 || g.rows.length > 6) { bad('it takes one to six rows'); break; }
        d.rows = g.rows.map((r, k) => { wordOk(r?.word, `line ${k}`); return { label: textOk(r?.label, `label line ${k}`, 14), value: textOk(r?.value, `value line ${k}`, 14), word: r?.word }; });
        break;
      }
      case 'checklist': {
        d.title = textOk(g.title, 'title', 30, { need: false });
        if (!Array.isArray(g.items) || g.items.length < 2 || g.items.length > 5) { bad('we need 2-5 items'); break; }
        d.items = g.items.map((r, k) => { wordOk(r?.word, `I mean ${k}`); return { text: textOk(r?.text, `I'm not sure ${k}`, 30), word: r?.word, ok: r?.ok !== false }; });
        break;
      }
      default: break;
    }
    if (errs.length) { errors.push(...errs); return; }
    clean.push(out);
  });
  // time series (according to the source of the word; code also keeps HOLD and checks back in seconds)
  const span = (g) => [words[g.at].s, words[g.until].e];
  const keepClean = [];
  for (const g of clean.sort((a, b) => a.at - b.at)) {
    const [s] = span(g);
    const clash = keepClean.find((o) => (BIG.has(o.type) === BIG.has(g.type)) && span(o)[1] > s - 0.05);
    if (clash) { errors.push(`${g.type} in the words ${g.at} husband time with ${clash.type} (${clash.at}..${clash.until}); graphics ${BIG.has(g.type) ? 'it\'s big' : 'small'} not be present at the same time`); continue; }
    keepClean.push(g);
  }
  return { errors, clean: keepClean };
}

/* * The value of the number of speakers (all letters, including unused paragraphs) + the number in the user's own name. */
export function spokenNumbers(words, names = []) {
  const vals = extractNumbers(words.map((w) => w.w)).map((x) => x.value);
  for (const nm of names) vals.push(...numbersInText(nm));
  return vals;
}

// 1c is the unit of reliability of a number on a graph
const UNIT_BACK = 45; const UNIT_FWD = 12; // second source: find the unit of speakers used for the same number type around it

/* * The character (initial..end) has a value of v nearest to the ref, in [lo, hi]; null if none exists. */
export function numberWordNear(words, v, ref, lo, hi) {
  lo = Math.max(0, lo); hi = Math.min(words.length - 1, hi);
  if (hi < lo) return null;
  const slice = words.slice(lo, hi + 1);
  let best = null;
  for (const x of extractNumbers(slice.map((w) => w.w))) {
    if (!spokenMatch(v, [x.value])) continue;
    const from = lo + x.from; const to = lo + x.to;
    const d = ref < from ? from - ref : ref > to ? ref - to : 0;
    if (!best || d < best.d || (d === best.d && to - from < best.to - best.from)) best = { from, to, d };
  }
  return best && { from: best.from, to: best.to };
}

/* * The unit of the speaker used for numbers in letters [from..to]: immediately after a number, or from a number of the same size nearby (≤ 45 s before, ≤ 12 s after). */
export function spokenUnit(words, from, to, v) {
  const toks = words.map((w) => w.w);
  const own = unitAfter(toks, to) || (from !== to ? unitAfter(toks, from) : null);
  if (own) return { unit: own.unit, inferred: false, from, to: own.at };
  const t0 = words[from].s; let best = null;
  let lo = from; while (lo > 0 && words[lo - 1].s >= t0 - UNIT_BACK) lo--;
  let hi = to; while (hi + 1 < words.length && words[hi + 1].s <= words[to].e + UNIT_FWD) hi++;
  for (let k = lo; k <= hi; k++) {
    if (k >= from && k <= to) continue;
    const dg = /\d/.test(words[k].w) ? numbersInText(words[k].w.replace(/^[-–]/, ''))[0] : null;
    if (dg == null || !(dg > 0)) continue;
    const ratio = dg / Math.abs(v || 1);
    if (ratio < 0.2 || ratio > 5) continue; // different size: not the same number type
    const u = unitAfter(toks, k);
    if (!u) continue;
    const dist = k < from ? t0 - words[k].s : 2 * (words[k].s - words[to].e);
    if (!best || dist < best.dist) best = { unit: u.unit, inferred: true, from: k, to: u.at, dist };
  }
  return best;
}
const spanText = (words, a, b) => words.slice(a, b + 1).map((w) => w.w).join(' ');
const sep = (u) => (/^[%°]/.test(u) ? '' : ' ');

/* *
 * Fill in the missing unit for the number on the graph (planned by word index, already checkedGraphics): counter/price_tag missing
 * suffix, chart without unit, table cell is the quantity without units
 * is talking the same size of number. Edit in place. Return [{type, text, unit, from: "word with units", at}] to log/notes.
 */
export function fillUnits(plan, words) {
  const notes = [];
  const near = (g, v, ref) => numberWordNear(words, v, ref ?? g.at, Math.min(ref ?? g.at, g.at) - 4, Math.max(ref ?? g.at, g.until) + 8);
  const note = (g, text, u) => notes.push({ type: g.type, text, unit: u.unit, from: spanText(words, Math.max(0, u.from - (u.inferred ? 1 : 0)), u.to), at: +words[u.from].s.toFixed(2), inferred: u.inferred });
  for (const g of plan || []) {
    const d = g.data;
    if ((g.type === 'counter' || g.type === 'price_tag') && !d.suffix && Number.isFinite(d.value)) {
      const n = near(g, d.value);
      const u = n && spokenUnit(words, n.from, n.to, d.value);
      if (u) { d.suffix = u.unit; note(g, fmtVi(d.value), u); }
    }
    if ((g.type === 'bar_chart' || g.type === 'line_chart') && !d.unit) {
      const arr = d.items || d.points || [];
      for (const it of arr) {
        const n = near(g, it.value, it.word);
        const u = n && spokenUnit(words, n.from, n.to, it.value);
        if (u) { d.unit = u.unit; note(g, fmtVi(it.value), u); break; }
      }
    }
    if (g.type === 'spec_table' || g.type === 'compare') {
      const cells = [];
      for (const r of d.rows || []) for (const f of g.type === 'spec_table' ? ['value'] : ['a', 'b']) {
        const q = quantityText(r[f]);
        if (q.quantity) cells.push({ r, f, q });
      }
      const need = cells.filter((c) => !c.q.unit);
      if (!need.length || d.unit) continue;
      const found = need.map((c) => {
        const v = numbersInText(c.r[c.f])[0];
        const n = v != null ? near(g, v, c.r.word) : null;
        return { c, u: n ? spokenUnit(words, n.from, n.to, v) : null };
      });
      const units = [...new Set(found.filter((x) => x.u).map((x) => x.u.unit))];
      const explicit = [...new Set(cells.filter((c) => c.q.unit).map((c) => c.q.unit))];
      if (units.length === 1 && found.every((x) => x.u) && explicit.every((x) => sameUnit(x, units[0]))) {
        if (!explicit.length) d.unit = units[0];
        else for (const x of found) x.c.r[x.c.f] = `${x.c.r[x.c.f]}${sep(units[0])}${units[0]}`;
        note(g, found.map((x) => x.c.r[x.c.f]).join(' / '), found[0].u);
      } else {
        for (const x of found) if (x.u) { x.c.r[x.c.f] = `${x.c.r[x.c.f]}${sep(x.u.unit)}${x.u.unit}`; note(g, x.c.r[x.c.f], x.u); }
      }
    }
  }
  return notes;
}

export const LOW_PROB = 0.6; // probability of whispering below this level: uncertain receiver number
const HEAR_BEFORE = 1.6; const HEAR_AFTER = 0.9;
/* * The numeric values in a cell, each value once, do not combine two consecutive numbers ("35", "37" does not make 3537). */
function cellNumbers(text) {
  const toks = String(text).split(/\s+/).filter(Boolean);
  const seen = new Set(); const out = [];
  for (const x of extractNumbers(toks)) {
    if (x.to === x.from + 1 && /^\d+[,.]?$/.test(toks[x.from]) && /^\d+[,.]?$/.test(toks[x.to]) && !/rưỡi|rưởi/.test(toks[x.to])) continue;
    if (!seen.has(x.value)) { seen.add(x.value); out.push(x.value); }
  }
  return out;
}

/* *
 * Any number printed on the graph (value, column/point, table box, checklist idea): {gi, where, value, unit), from, to
 * (speakers), span: [a, b] seconds source to listen back separately}.
 */
export function figureList(plan, words) {
  const out = [];
  const add = (gi, g, where, value, unit, ref) => {
    if (!Number.isFinite(value)) return;
    const n = numberWordNear(words, value, ref, Math.min(ref, g.at) - 6, Math.max(ref, g.until) + 8);
    const f = { gi, type: g.type, where, value, unit: unit || '', from: n?.from ?? null, to: n?.to ?? null, estimate: !!g.estimate };
    if (n) f.span = [+Math.max(0, words[n.from].s - HEAR_BEFORE).toFixed(2), +(words[n.to].e + HEAR_AFTER).toFixed(2)];
    out.push(f);
  };
  (plan || []).forEach((g, gi) => {
    const d = g.data;
    if (g.type === 'counter' || g.type === 'price_tag') { add(gi, g, 'value', d.value, d.suffix, g.at); if (d.old != null) add(gi, g, 'old', d.old, d.suffix, g.at); }
    for (const [arr, name] of [[d.items, 'subject'], [d.points, 'points']]) {
      if (!Array.isArray(arr) || g.type === 'checklist') continue;
      arr.forEach((it, k) => add(gi, g, `${name} ${k}`, it.value, d.unit, it.word));
    }
    if (g.type === 'spec_table' || g.type === 'compare') {
      (d.rows || []).forEach((r, k) => {
        for (const f of g.type === 'spec_table' ? ['value'] : ['a', 'b']) {
          const q = quantityText(r[f]);
          if (!q.quantity) continue;
          for (const v of cellNumbers(r[f])) add(gi, g, `line ${k}${g.type === 'compare' ? ' ' + f : ''}`, v, q.unit || d.unit, r.word);
        }
      });
    }
    if (g.type === 'checklist') (d.items || []).forEach((it, k) => { for (const v of cellNumbers(it.text)) add(gi, g, `I mean ${k}`, v, quantityText(it.text).unit, it.word); });
  });
  return out;
}

/* *
 * The reliability of each number (figureList). heard: {"a-b": [{text, words:[{w,s,e,p}]} = the individual reeledit hear intervals,
 * may be empty. The number "uncertain" when: only seen at the repeat/whisper probability < 0.6; repeated separately does not give that number;
 * play back another unit ("80%" which the graphic writes "80 GPU"); or another unit on the graphic that the speaker placed after the number.
 * Returns [{...figure, said, heard, why}] uncertain numbers.
 */
export function checkFigures(figs, words, heard = {}) {
  const low = [];
  const toks = words.map((w) => w.w);
  for (const f of figs) {
    const why = [];
    let said = ''; let heardText = '';
    if (f.from == null) { if (!f.estimate) why.push('I don\'t see this number in the diagram'); } // the estimated number (written "probable") which is not directly stated
    else {
      said = spanText(words, Math.max(0, f.from - 2), Math.min(words.length - 1, f.to + 2));
      const ws = words.slice(f.from, f.to + 1);
      if (ws.some((w) => w.unsure)) why.push('I can only hear it when I listen to it again');
      const p = Math.min(...ws.map((w) => (w.p == null ? 1 : w.p)));
      if (p < LOW_PROB) why.push(`the receiver is uncertain ${p.toFixed(2)})`);
      const spoken = unitAfter(toks, f.to)?.unit || null;
      if (f.unit && spoken && !sameUnit(f.unit, spoken) && unitOf(f.unit)) why.push(`the graph"${f.unit}"but the speaker said"${spoken}"`);
      const segs = f.span ? heard[`${f.span[0].toFixed(2)}-${f.span[1].toFixed(2)}`] : null;
      const hw0 = segs ? segs.flatMap((s) => s.words || []) : [];
      if (hw0.length) { // listen again without words (excessive length/music): no conclusion
        const hw = hw0;
        heardText = segs.map((s) => s.text).join(' ').trim();
        const nums = extractNumbers(hw.map((w) => w.w));
        const hit = nums.filter((x) => spokenMatch(f.value, [x.value]));
        if (!hit.length) why.push(`listen to it separately, no numbers ${fmtVi(f.value)} (nghe: "${heardText}")`);
        else {
          const hu = hit.map((x) => unitAfter(hw.map((w) => w.w), x.to)?.unit).find(Boolean) || null;
          const shown = f.unit || spoken;
          if (hu && shown && !sameUnit(hu, shown)) why.push(`it's called "${fmtVi(f.value)}${sep(hu)}${hu}"graphically written"${fmtVi(f.value)}${sep(shown)}${shown}"`);
          else if (hu && !shown) why.push(`I hear a unit"${hu}"who at first didn't hear`);
        }
      }
    }
    if (why.length) low.push({ ...f, said, heard: heardText, why: why.join('; ') });
  }
  return low;
}

/* *
 * Remove uncertain numbers from the graph (no suspicious print on the graph): counter/price_tag omits the entire graph; chart omits column/point
 * (even below 2 columns · 3 points are omitted); table is omitted (end of line is omitting); checklist is ignored (also below 2 is omitt
 * Paying {plan: new plan, dropped: ["..."]}.
 */
export function dropLowFigures(plan, low) {
  const dropped = [];
  const byG = new Map();
  for (const f of low) { if (!byG.has(f.gi)) byG.set(f.gi, []); byG.get(f.gi).push(f); }
  const out = [];
  (plan || []).forEach((g, gi) => {
    const fl = byG.get(gi);
    if (!fl) { out.push(g); return; }
    const d = g.data;
    const idxOf = (where) => Number((/(\d+)/.exec(where) || [])[1]);
    const drop = (why) => dropped.push(`${g.type} in the words ${g.at}: ${why}`);
    if (g.type === 'counter' || g.type === 'price_tag') {
      if (fl.some((f) => f.where === 'value')) { drop('I\'m not going to paint'); return; }
      delete d.old; out.push(g); drop('I\'m going to drop the old price'); return;
    }
    const rm = new Set(fl.map((f) => idxOf(f.where)));
    const key = g.type === 'bar_chart' || g.type === 'checklist' ? 'items' : g.type === 'line_chart' ? 'points' : 'rows';
    const min = { bar_chart: 2, line_chart: 3, checklist: 2 }[g.type] ?? 1;
    const left = (d[key] || []).filter((_, k) => !rm.has(k));
    if (left.length < min) { drop('I\'m not going to paint'); return; }
    d[key] = left; drop(`let it go ${rm.size} ${key === 'rows' ? 'line' : 'subject'}`);
    out.push(g);
  });
  return { plan: out, dropped };
}

/* * LLM planning graphics; wrong → correcting one round; still wrong → dropping the broken item. */
export async function planGraphics({ words, dropped, style, content, names, callClaude, parse, log = console.log }) {
  const usable = (i) => !dropped.has(i);
  const spoken = spokenNumbers(words, names);
  let text = ''; let prev = null; const warnings = [];
  for (let round = 1; round <= 2; round++) {
    let checked;
    try {
      const r = await callClaude(buildGraphicsPrompt({ words, exclude: dropped, style, content, names, errors: prev?.errors, previous: prev ? text.slice(0, 6000) : '' }), { log });
      text = r.text;
      checked = checkGraphics(parse(text), words, usable, spoken, allowedTypes(style));
    } catch (e) { checked = { errors: [`I can't read the JSON: ${e.message}`], clean: prev?.clean || [] }; }
    if (!checked.errors.length) return { graphics: checked.clean, rounds: round, warnings, raw: text };
    log(`  circle diagram ${round}: ${checked.errors.length} the error: ${checked.errors.slice(0, 3).join('; ')}`);
    prev = checked;
  }
  warnings.push(...prev.errors.map((e) => 'the painting is broken: ' + e));
  return { graphics: prev.clean, rounds: 2, warnings, raw: text };
}

// The second plan is the graphics of EDL
/* *
 * plan: items checked (state.graphics). keep: the hold of EDL. which items fall into the omitted section (corrected by a cut off)
 * is omitted. Drag to ≥ MIN_GRAPHIC second if there is space in front of the next-level graph; all space is omitting (warning).
 * Paying {graphics, zooms, sfx, warnings}.
 */
/* *
 * At the beginning of a word, clamp on to the middle stop: the end of the stop is set in real silence so it may be later
 * whisper pattern of the first few tens of ms; graphics/zoom/sfx pattern falling out of keep is filtered or corrupts EDL.
 */
export function wordStart(keep, w) {
  const mid = (w.s + w.e) / 2;
  const k = keep.find((x) => mid >= x.start - 1e-6 && mid <= x.end + 1e-6);
  return k ? Math.min(Math.max(w.s, k.start), k.end) : w.s;
}

export function compileGraphics({ plan, words, keep, style }) {
  const warnings = []; const gs = [];
  const byI = new Map(words.map((w) => [w.i, w]));
  const outEnd = outputDuration(keep);
  const items = [...(plan || [])].sort((a, b) => a.at - b.at);
  items.forEach((p, n) => {
    const wa = byI.get(p.at); const wu = byI.get(p.until);
    if (!wa || !wu || !inKeep(keep, (wa.s + wa.e) / 2)) { warnings.push(`painting ${p.type} in the words ${p.at}The words were omitted, not shown`); return; }
    const t = (i) => { const w = byI.get(i); return +wordStart(keep, w || wa).toFixed(3); };
    const data = JSON.parse(JSON.stringify(p.data));
    for (const arr of [data.items, data.points, data.rows]) if (Array.isArray(arr)) for (const it of arr) { it.at = t(it.word); delete it.word; }
    const a0 = wordStart(keep, wa);
    data.at = +a0.toFixed(3);
    gs.push({ id: `g${n + 1}`, type: p.type, start: +Math.max(0, a0 - 0.05).toFixed(3), end: +(wu.e + HOLD).toFixed(3), estimate: !!p.estimate, data, box: null, face: null, squeeze: null });
  });
  // title pin (pinFirst): first title_card present throughout the clip at the top edge → 14 s blank; other large graphics will load it should be removed
  const pinIdx = style.graphics?.pinFirst ? gs.findIndex((g) => g.type === 'title_card') : -1;
  if (pinIdx >= 0) {
    for (let k = gs.length - 1; k >= 0; k--) {
      if (k !== pinIdx && BIG.has(gs[k].type)) { warnings.push(`painting ${gs[k].type} stay there ${gs[k].start.toFixed(2)} s: title tag is pinned throughout the clip, omitted`); gs.splice(k, 1); }
    }
  }
  // output seconds: ≥ 1.5 s; not exceeding the next graph of the same class; ≤ 14 s
  const out = [];
  for (let k = 0; k < gs.length; k++) {
    const g = gs[k];
    const o0 = toOutputNearest(keep, g.start);
    if (pinIdx >= 0 && g.type === 'title_card') {
      g.end = +outputToSource(keep, outEnd).toFixed(3); g.data.pin = true;
      g.outStart = +o0.toFixed(3); g.outEnd = +outEnd.toFixed(3);
      out.push(g); continue;
    }
    const next = gs.slice(k + 1).find((x) => BIG.has(x.type) === BIG.has(g.type));
    const limit = Math.min(outEnd, next ? toOutputNearest(keep, next.start) - 0.05 : outEnd);
    let o1 = Math.min(toOutputNearest(keep, g.end), limit, o0 + MAX_GRAPHIC);
    if (o1 - o0 < MIN_GRAPHIC) o1 = Math.min(limit, o0 + MIN_GRAPHIC);
    if (o1 - o0 < MIN_GRAPHIC - 1e-6) { warnings.push(`painting ${g.type} stay there ${g.start.toFixed(2)} s: not enough ${MIN_GRAPHIC} s before the drawing, then leave`); continue; }
    g.end = +outputToSource(keep, o1).toFixed(3);
    g.outStart = +o0.toFixed(3); g.outEnd = +o1.toFixed(3);
    out.push(g);
  }
  // Zoom in slightly on a large graph, noise when entering
  const gz = style.graphics;
  const zooms = out.filter((g) => BIG.has(g.type) && gz.zoom).map((g) => ({ at: g.data.at, dur: +Math.min(8, Math.max(0.6, Math.min(2.4, g.outEnd - g.outStart))).toFixed(3), scale: gz.zoom, kind: 'push' }));
  const sfx = [];
  for (const g of out) {
    const name = BIG.has(g.type) ? gz.sfxBig : ['price_tag', 'sticker'].includes(g.type) ? gz.sfxStamp : gz.sfxSmall;
    if (name) sfx.push({ at: g.data.at, name, gainDb: gz.sfxGainDb });
    if (g.type === 'checklist' && gz.sfxTick) for (const it of g.data.items) if (it.at > g.data.at + 0.2) sfx.push({ at: it.at, name: gz.sfxTick, gainDb: gz.sfxGainDb - 4 });
  }
  for (const g of out) { delete g.outStart; delete g.outEnd; }
  return { graphics: out, zooms, sfx, warnings };
}

/* * Release → second source (in keep). */
export function outputToSource(keep, o) {
  let acc = hookDur(keep);
  if (o < acc) return keep.hook.start + Math.max(0, o);
  for (const k of keep) { const d = k.end - k.start; if (o <= acc + d + 1e-9) return k.start + Math.max(0, o - acc); acc += d; }
  return keep[keep.length - 1].end;
}

// The two-b mask is a face covering
const PAD = 20;
const rectHit = (a, b) => a.x < b[2] && a.x + a.w > b[0] && a.y < b[3] && a.y + a.h > b[1];
const boxHit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export const GOOD_SCALE = 0.8;   // below this level the text on the graph is hard to read on your phone → image
export const MIN_SCALE = 0.5;
export const MIN_SQUEEZE = 0.62; // the smallest image (ratio)
const WIDE_SQUEEZE = 0.62;       // horizontal frame: column side of the face indicates graph < this level → try to capture
/* * The surface after taking k around the point (540, ay). */
export const squeezeBox = (b, q) => (b && q ? [Math.round(OUT.width / 2 + (b[0] - OUT.width / 2) * q.scale), Math.round(q.anchorY + (b[1] - q.anchorY) * q.scale),
  Math.round(OUT.width / 2 + (b[2] - OUT.width / 2) * q.scale), Math.round(q.anchorY + (b[3] - q.anchorY) * q.scale)] : b);

/* *
 * Position each graph: take the face frame (s) during the current time, select the largest blank strip at the top
 * or under the face (in the safe area, on the subtitle), shortened to fit.
 * Front (blank band too narrow, graph to be captured < 0.8 x ): `squeeze` {scale, anchorY} while the graph appears,
 * reeledit includes the frame around the point (middle, chin) so the chin is standing still, the top of the head lowered down, the empty part filled with the shape itself
 * that dims, so the graphics have room to be readable without the face falling under the subtitle.
 * The miniature is simultaneously using the same captured face frame of the existing painting.
 * faces: {step, boxes:[[t,[x0,y0,x1,y1]|the title is a reference to the fact that the film was shot in the United States.
 */
export const STEP_BAR = { get y() { return Math.round(SAFE.y0 * OUT.height) + 4; }, h: 44 }; // steptracker: dashed band at the edge above the safe zone (9:16: y 196)
export function layoutGraphics(graphics, keep, faces, captionTop, { stepTracker = false } = {}) {
  const warnings = [];
  const Y0 = stepTracker ? STEP_BAR.y + STEP_BAR.h + 16 : Math.round(SAFE.y0 * OUT.height) + 8;
  const Y1 = Math.min(captionTop - 24, Math.round(SAFE.y1 * OUT.height));
  const X0 = Math.round(SAFE.x0 * OUT.width); const X1 = Math.round(SAFE.x1 * OUT.width);
  const wide = OUT.width > OUT.height; // So we're going to put the column next to the face
  const placed = [];
  const out = [];
  for (const g of graphics) {
    const o0 = toOutputNearest(keep, g.start); const o1 = toOutputNearest(keep, g.end);
    if (g.data?.pin) {
      // pin tag: fixed edge close to the safe area throughout the clip (no facial sliding at a time; podcast face is usually in the middle of frame)
      const { w, h } = baseSize(g); const s = +Math.min(1, (X1 - X0) / w).toFixed(3);
      const box = { x: Math.round(OUT.width / 2 - (w * s) / 2), y: Math.round(SAFE.y0 * OUT.height), w: Math.round(w * s), h: Math.round(h * s), scale: s };
      g.box = box; g.face = null; g.squeeze = null;
      placed.push({ o0, o1, box, squeeze: null });
      out.push(g); continue;
    }
    let fb = null;
    for (const [t, b] of faces?.boxes || []) {
      if (!b || t < o0 - 0.15 || t > o1 + 0.15) continue;
      fb = fb ? [Math.min(fb[0], b[0]), Math.min(fb[1], b[1]), Math.max(fb[2], b[2]), Math.max(fb[3], b[3])] : [...b];
    }
    const face0 = fb ? [Math.max(0, fb[0] - PAD), Math.max(0, fb[1] - PAD), Math.min(OUT.width, fb[2] + PAD), Math.min(OUT.height, fb[3] + PAD)] : null;
    const over = placed.filter((p) => p.o0 < o1 - 1e-3 && p.o1 > o0 + 1e-3);
    const inherited = over.find((p) => p.squeeze)?.squeeze || null;   // is taking a graph: the face is in its new place
    const { w, h } = baseSize(g);
    const fit = (face) => {
      let bands = [[Y0, Y1]];
      const blockers = [];
      if (face && face[2] > X0 && face[0] < X1) blockers.push([face[1], face[3]]);
      for (const p of over) blockers.push([p.box.y - 16, p.box.y + p.box.h + 16]);
      for (const [b0, b1] of blockers) bands = bands.flatMap(([a, b]) => (b1 <= a || b0 >= b ? [[a, b]] : [[a, Math.min(b, b0)], [Math.max(a, b1), b]].filter(([x, y]) => y - x > 40)));
      let best = null;
      for (const [a, b] of bands) {
        const s = Math.min(1, (b - a) / h, (X1 - X0) / w);
        if (!best || s > best.s + 1e-6) best = { a, b, s };
      }
      if (wide) {
        // horizontal frame: add left/right column of the face (full height of safety zone), face usually in the middle, above/below surface not high enough
        let cols = [[X0, X1]];
        const bx = [];
        if (face && face[3] > Y0 && face[1] < Y1) bx.push([face[0], face[2]]);
        for (const p of over) bx.push([p.box.x - 16, p.box.x + p.box.w + 16]);
        for (const [b0, b1] of bx) cols = cols.flatMap(([a, b]) => (b1 <= a || b0 >= b ? [[a, b]] : [[a, Math.min(b, b0)], [Math.max(a, b1), b]].filter(([x, y]) => y - x > 60)));
        for (const [a, b] of cols) {
          const s = Math.min(1, (b - a) / w, (Y1 - Y0) / h);
          if (!best || s > best.s + 0.02) best = { col: true, a, b, s };
        }
      }
      return best;
    };
    let squeeze = null; let face = squeezeBox(face0, inherited);
    let best = fit(face);
    // horizontal frame: column on the front side; column too narrow (4:3, large face) to capture the top of head
    if (face0 && (!wide || !best || best.s < WIDE_SQUEEZE) && !inherited && !over.length && (!best || best.s < GOOD_SCALE)) {
      // round (middle, chin) image: head tip downwards ay − (ay − top) /k; need a head tip ≥ Y0 + graph size
      const ay = Math.min(face0[3], Y1);
      for (const s of wide ? [1, 0.92, 0.85, GOOD_SCALE, 0.72, 0.64] : [1, 0.92, 0.85, GOOD_SCALE]) { // 1080 low horizontal frame: for more graphics
        const k = (ay - Y0 - s * h - 12) / Math.max(1, ay - face0[1]);
        if (k >= MIN_SQUEEZE && k < 1 && s * w <= X1 - X0) { squeeze = { scale: +Math.min(0.97, k).toFixed(3), anchorY: ay }; break; }
      }
      if (squeeze) { face = squeezeBox(face0, squeeze); best = fit(face); }
    }
    if (!best || best.s < MIN_SCALE) { warnings.push(`painting ${g.type} stay there ${o0.toFixed(1)} s: not enough face space (${best ? 'I just got it ' + best.s.toFixed(2) : 'no more free bands'}), leave`); continue; }
    const s = +best.s.toFixed(3);
    const bw = Math.round(w * s); const bh = Math.round(h * s);
    // upper face band: close to the bottom (near the face); lower face band: near the top; absent: middle of the band
    let y; let x = Math.round(OUT.width / 2 - bw / 2);
    if (best.col) {
      // side column: attached to the side of the face (left column → right edge column, right column → left edge), midway along the safety zone
      x = face && best.b <= face[0] + 1 ? Math.round(best.b - bw) : face && best.a >= face[2] - 1 ? Math.round(best.a) : Math.round((best.a + best.b - bw) / 2);
      y = Math.round(Math.max(Y0, Math.min(Y1 - bh, (Y0 + Y1 - bh) / 2)));
    } else if (face && best.b <= face[1] + 1) y = Math.round(best.b - bh);
    else if (face && best.a >= face[3] - 1) y = Math.round(best.a);
    else y = Math.round((best.a + best.b - bh) / 2);
    const box = { x, y, w: bw, h: bh, scale: s };
    g.box = box; g.face = face; g.squeeze = squeeze;
    placed.push({ o0, o1, box, squeeze: squeeze || inherited });
    out.push(g);
  }
  graphics.length = 0; graphics.push(...out);
  return warnings;
}

/* * EDL's graphics layer check (called validateEdl). */
export function graphicsErrors(edl) {
  const errs = []; const add = (p, m) => errs.push({ code: 'graphic', path: p, msg: m });
  const keep = timelineOf(edl); const gs = edl.graphics || [];
  const X0 = SAFE.x0 * OUT.width - 1; const X1 = SAFE.x1 * OUT.width + 1; const Y0 = SAFE.y0 * OUT.height - 1; const Y1 = SAFE.y1 * OUT.height + 1;
  const T = gs.map((g) => [toOutputNearest(keep, g.start), toOutputNearest(keep, g.end)]);
  gs.forEach((g, i) => {
    const p = `graphics.${i}`;
    if (!inKeep(keep, g.data.at ?? g.start)) add(p, `painting ${g.type} stay there ${g.start} s falls into the omitted section`);
    if (T[i][1] - T[i][0] < MIN_GRAPHIC - 1e-3) add(p, `painting ${g.type} only present ${(T[i][1] - T[i][0]).toFixed(2)} s (< ${MIN_GRAPHIC} s)`);
    if (!g.box) { add(p, `painting ${g.type} no location yet`); return; }
    const b = g.box;
    if (b.x < X0 || b.x + b.w > X1 || b.y < Y0 || b.y + b.h > Y1) add(p, `painting ${g.type} the safe area (${b.x},${b.y} ${b.w}×${b.h})`);
    if (g.face && rectHit(b, g.face)) add(p, `painting ${g.type} put your face down`);
    for (let k = 0; k < i; k++) {
      const o = gs[k];
      if (!(T[k][0] < T[i][1] - 1e-3 && T[k][1] > T[i][0] + 1e-3)) continue;
      if (BIG.has(o.type) && BIG.has(g.type)) add(p, `Two large graphs at once${o.type} and ${g.type})`);
      if (o.squeeze && g.squeeze) add(p, `Two photographs taken together${o.type} and ${g.type})`);
      if (o.box && boxHit(o.box, b)) add(p, `painting ${g.type} I'm going to kill you ${o.type}`);
    }
  });
  return errs;
}

// So, what's the point of this?
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const decimalsOf = (v) => (Number.isInteger(v) ? 0 : Math.min(2, (String(v).split('.')[1] || '').length));

/* * Static HTML of a graph (baseline size). The motion part set by GFX_RUNTIME is t. */
function graphicHtml(g, k) {
  const d = g.data; const { w, h } = baseSize(g);
  const est = g.estimate ? '<div class="est">estimated</div>' : '';
  const htxt = (d.title || '') + (d.unit ? ` · ${d.unit}` : '');
  const head = d.title || d.unit ? `<div class="hdr" style="font-size:${fitSize(htxt, w - 220, 40, 24) || 24}px">${esc(d.title || '')}${d.unit ? `<span class="u">${d.title ? ' · ' : ''}${esc(d.unit)}</span>` : ''}</div>` : '';
  const inner = w - 64;
  let body = '';
  switch (g.type) {
    case 'counter': {
      const big = fitSize(`${d.prefix}${fmtVi(d.value)}${d.suffix ? ' ' + d.suffix : ''}`, inner, 112, 48);
      body = `${d.label ? `<div class="lbl">${esc(d.label)}</div>` : ''}<div class="num big" style="font-size:${big || 48}px"><span>${esc(d.prefix)}</span><span class="v" data-v="${d.value}" data-dec="${decimalsOf(d.value)}">${fmtVi(d.value)}</span>${d.suffix ? `<span class="suf">${/^[%°]/.test(d.suffix) ? "" : " "}${esc(d.suffix)}</span>` : ''}</div>`;
      break;
    }
    case 'price_tag': {
      const big = fitSize(`${d.prefix}${fmtVi(d.value)} ${d.suffix}`, inner - 40, 104, 44);
      body = `<div class="tag">${d.label ? `<div class="lbl dark">${esc(d.label)}</div>` : ''}${d.old != null ? `<div class="old num">${fmtVi(d.old)} ${esc(d.suffix)}</div>` : ''}<div class="num big dark" style="font-size:${big || 44}px">${esc(d.prefix)}${fmtVi(d.value)}<span class="suf">${/^[%°]/.test(d.suffix) ? "" : " "}${esc(d.suffix)}</span></div><div class="hole"></div></div>`;
      break;
    }
    case 'sticker': body = `<div class="stk" style="font-size:${fitSize(d.text.toUpperCase(), w - 70, 62, 36, { upper: true }) || 36}px">${esc(d.text.toUpperCase())}</div>`; break;
    case 'title_card': body = `<div class="bar"></div>${d.kicker ? `<div class="kick">${esc(d.kicker)}</div>` : ''}<div class="ttl" style="font-size:${fitSize(d.title, inner - 30, 70, 40, { lines: 1 }) || 40}px">${esc(d.title)}</div>`; break;
    case 'bar_chart': {
      const n = d.items.length; const gap = 28; const cw = Math.floor((inner - gap * (n - 1)) / n);
      const maxV = Math.max(...d.items.map((x) => Math.abs(x.value))) || 1;
      const hiIdx = d.items.some((x) => x.hi) ? null : d.items.findIndex((x) => x.value === Math.max(...d.items.map((y) => y.value)));
      body = `${head}<div class="bars">${d.items.map((it, j) => {
        const vs = `${fmtVi(it.value)}`;
        return `<div class="col" style="width:${cw}px"><div class="bv num" style="font-size:${fitSize(vs + (d.unit ? ' ' : ''), cw, 40, 22) || 22}px"><span class="v" data-v="${it.value}" data-dec="${decimalsOf(it.value)}">${vs}</span></div>`
          + `<div class="bt"><div class="bf${it.hi || j === hiIdx ? ' acc' : ''}" data-h="${Math.round(256 * Math.abs(it.value) / maxV)}"></div></div>`
          + `<div class="bl" style="font-size:${fitSize(it.label, cw, 28, 18, { lines: 2 }) || 18}px">${esc(it.label)}</div></div>`;
      }).join('')}</div>`;
      break;
    }
    case 'line_chart': {
      const P = d.points; const cw = inner; const ch = 270; const vals = P.map((p) => p.value);
      const lo = Math.min(...vals); const hi = Math.max(...vals); const pad = (hi - lo) * 0.18 || Math.abs(hi) * 0.1 || 1;
      const y = (v) => Math.round(30 + (ch - 50) * (1 - (v - (lo - pad)) / ((hi + pad) - (lo - pad))));
      const x = (j) => Math.round(72 + (cw - 144) * (P.length === 1 ? 0.5 : j / (P.length - 1)));
      g._pts = P.map((p, j) => [x(j), y(p.value)]);
      body = `${head}<svg class="lc" width="${cw}" height="${ch + 70}" viewBox="0 0 ${cw} ${ch + 70}">
        ${[0, 1, 2, 3].map((q) => `<line x1="0" x2="${cw}" y1="${30 + q * (ch - 50) / 3}" y2="${30 + q * (ch - 50) / 3}" class="grid"/>`).join('')}
        <path class="area" d=""/><path class="line" d=""/>
        ${P.map((p, j) => `<g class="pt" data-j="${j}"><circle cx="${x(j)}" cy="${y(p.value)}" r="11"/><text class="pv num" x="${x(j)}" y="${y(p.value) - 24}" text-anchor="middle">${fmtVi(p.value)}</text><text class="px" x="${x(j)}" y="${ch + 52}" text-anchor="middle">${esc(p.label)}</text></g>`).join('')}
      </svg>`;
      break;
    }
    case 'compare': body = `${head}<div class="cmp-h"><div class="cn" style="font-size:${fitSize(d.a, 290, 38, 22) || 22}px">${esc(d.a)}</div><div class="vs">VS</div><div class="cn" style="font-size:${fitSize(d.b, 290, 38, 22) || 22}px">${esc(d.b)}</div></div>`
      + d.rows.map((r) => `<div class="row cmp"><div class="ca num${r.winner === 'a' ? ' win' : ''}" style="font-size:${fitSize(r.a, 280, 36, 20) || 20}px">${esc(r.a)}</div><div class="cl" style="font-size:${fitSize(r.label, 200, 25, 16) || 16}px">${esc(r.label)}</div><div class="cb num${r.winner === 'b' ? ' win' : ''}" style="font-size:${fitSize(r.b, 280, 36, 20) || 20}px">${esc(r.b)}</div></div>`).join('');
      break;
    case 'spec_table': body = head + d.rows.map((r) => `<div class="row spec"><div class="sl" style="font-size:${fitSize(r.label, 360, 30, 18) || 18}px">${esc(r.label)}</div><div class="sv num" style="font-size:${fitSize(r.value, 380, 38, 20) || 20}px">${esc(r.value)}</div></div>`).join(''); break;
    case 'checklist': body = head + d.items.map((r) => `<div class="row chk"><svg class="cb" width="52" height="52" viewBox="0 0 52 52"><rect x="3" y="3" width="46" height="46" rx="12"/><path class="${r.ok ? 'tick' : 'cross'}" d="${r.ok ? 'M14 27 L23 36 L39 17' : 'M16 16 L36 36 M36 16 L16 36'}"/></svg><div class="ct" style="font-size:${fitSize(r.text, inner - 90, 32, 20) || 20}px">${esc(r.text)}</div></div>`).join(''); break;
    default: break;
  }
  const b = g.box;
  const solid = ['price_tag', 'sticker'].includes(g.type);
  return `<div class="gw" id="g${k}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px${d.pin ? ';transform-origin:50% 0' : ''}"><div class="g ${g.type}${solid ? ' solid' : ''}" style="width:${w}px;height:${h}px;transform:scale(${b.scale})">${est}${body}</div></div>`;
}

/* * The subtitle insertion part: {css, html, data, runtime}. look.accent = single accent color */
/* * The title_card has a kicker "TITLE n" → the outline of each step, in order. */
export function stepTimes(edl) {
  const keep = timelineOf(edl);
  return (edl.graphics || []).filter((g) => g.type === 'title_card' && /^(bước|buoc)\s*\d+/u.test(String(g.data?.kicker || '').normalize('NFC').toLowerCase().trim()))
    .map((g) => +toOutputNearest(keep, g.start).toFixed(3)).sort((a, b) => a - b);
}

export const DEFAULT_ACCENT = '#FCE802';
/* * V7: accent goes straight to CSS → only recognizes the correct #RRGGBB, wrong uses the default color. */
export function safeAccent(v) {
  return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : DEFAULT_ACCENT;
}

export function graphicsScene(edl, { accent: accentIn = DEFAULT_ACCENT, stepTracker = false, dur = null } = {}) {
  const accent = safeAccent(accentIn);
  const gs = edl.graphics || [];
  const keep = timelineOf(edl);
  const st = stepTracker ? stepTimes(edl) : [];
  const steps = st.length >= 2 ? { t: st, end: +(dur ?? outputDuration(keep)).toFixed(3) } : null;
  const stepHtml = steps ? `<div id="stepbar" style="top:${STEP_BAR.y}px;height:${STEP_BAR.h}px">${st.map((_, k) => `${k ? '<i class="sl"></i>' : ''}<div class="sd" id="sd${k}"><span>${k + 1}</span><svg viewBox="0 0 40 40"><path d="M11 21 l6 6 l12 -13"/></svg></div>`).join('')}</div>` : '';
  const html = gs.map((g, k) => graphicHtml(g, k)).join('\n  ') + stepHtml;
  const data = gs.map((g) => {
    const tt = (s) => +toOutputNearest(keep, s).toFixed(3);
    const d = g.data;
    const items = (d.items || d.points || d.rows || []).map((it) => tt(it.at));
    const pts = g._pts || null; delete g._pts;
    return { type: g.type, t0: tt(g.start), t1: tt(g.end), at: tt(d.at ?? g.start), items, pts, pin: !!d.pin };
  });
  const css = `
  .gw { position:absolute; visibility:hidden; opacity:0; transform-origin:50% 50%; }
  .g { position:absolute; left:0; top:0; transform-origin:0 0; box-sizing:border-box; padding:30px 32px; border-radius:38px; color:#fff;
       font-family:'Be Vietnam Pro', sans-serif; font-weight:700; overflow:hidden;
       background:linear-gradient(160deg, rgba(34,38,48,.80), rgba(10,12,17,.74)); border:2px solid rgba(255,255,255,.14);
       box-shadow:0 22px 60px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.16); }
  .g.solid { background:none; border:none; box-shadow:none; padding:0; overflow:visible; }
  .num { font-family:'Manrope', sans-serif; font-weight:800; font-variant-numeric:tabular-nums; letter-spacing:-0.01em; }
  .est { position:absolute; right:26px; top:22px; font-size:22px; font-weight:600; padding:4px 14px; border-radius:99px; border:1.5px solid ${accent}; color:${accent}; }
  .hdr { font-weight:800; line-height:1.15; height:${HDR - 30}px; white-space:nowrap; padding-right:150px; }
  .lbl { font-size:32px; font-weight:600; opacity:.78; white-space:nowrap; margin-bottom:6px; }
  .lbl.dark, .num.dark { color:#111; opacity:1; }
  .big { line-height:1.08; white-space:nowrap; color:#fff; }
  .big .suf, .suf { color:${accent}; font-size:.52em; font-weight:800; }
  .counter .big .v { color:${accent}; }
  .hdr .u { color:${accent}; font-weight:700; font-size:.8em; }
  .bars { display:flex; gap:28px; align-items:flex-end; height:380px; }
  .col { display:flex; flex-direction:column; align-items:center; height:380px; justify-content:flex-end; }
  .bv { height:52px; line-height:52px; white-space:nowrap; }
  .bt { width:100%; display:flex; align-items:flex-end; }
  .bf { width:100%; height:0; border-radius:16px 16px 6px 6px; background:rgba(255,255,255,.34); }
  .bf.acc { background:${accent}; box-shadow:0 0 30px ${accent}55; }
  .bl { height:70px; box-sizing:border-box; padding-top:10px; text-align:center; line-height:1.15; font-weight:600; opacity:.9; }
  .lc .grid { stroke:rgba(255,255,255,.10); stroke-width:2; }
  .lc .line { fill:none; stroke:${accent}; stroke-width:7; stroke-linecap:round; stroke-linejoin:round; }
  .lc .area { fill:${accent}; opacity:.14; stroke:none; }
  .lc circle { fill:#11141b; stroke:${accent}; stroke-width:6; }
  .lc .pv { fill:#fff; font-size:30px; } .lc .px { fill:rgba(255,255,255,.72); font-size:24px; font-family:'Be Vietnam Pro'; font-weight:600; }
  .row { display:flex; align-items:center; box-sizing:border-box; }
  .cmp-h { display:flex; align-items:center; height:96px; margin-bottom:14px; border-bottom:2px solid rgba(255,255,255,.12); }
  .cmp-h .cn { width:300px; text-align:center; font-weight:800; white-space:nowrap; }
  .cmp-h .vs { width:176px; text-align:center; font-weight:800; font-size:30px; color:#111; }
  .cmp-h .vs { background:${accent}; border-radius:99px; height:54px; line-height:54px; width:96px; margin:0 40px; }
  .row.cmp { height:92px; }
  .cmp .ca, .cmp .cb { width:300px; text-align:center; white-space:nowrap; }
  .cmp .cl { width:176px; text-align:center; opacity:.68; font-weight:600; line-height:1.15; }
  .cmp .win { color:${accent}; }
  .row.spec { height:84px; justify-content:space-between; border-bottom:2px solid rgba(255,255,255,.09); padding-left:20px; position:relative; }
  .row.spec::before { content:''; position:absolute; left:0; top:24px; bottom:24px; width:6px; border-radius:4px; background:${accent}; }
  .spec .sl { opacity:.72; font-weight:600; white-space:nowrap; } .spec .sv { white-space:nowrap; }
  .row.chk { height:88px; gap:24px; }
  .chk .cb rect { fill:rgba(255,255,255,.08); stroke:rgba(255,255,255,.35); stroke-width:3; }
  .chk .cb path { fill:none; stroke-width:7; stroke-linecap:round; stroke-linejoin:round; }
  .chk .cb .tick { stroke:${accent}; } .chk .cb .cross { stroke:rgba(255,255,255,.55); }
  .chk .ct { font-weight:600; white-space:nowrap; }
  .g.title_card { display:flex; flex-direction:column; justify-content:center; }
  .title_card .bar { position:absolute; left:0; top:0; bottom:0; width:14px; background:${accent}; }
  .title_card .kick { color:${accent}; font-size:30px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; margin:0 0 10px 16px; }
  .title_card .ttl { font-weight:800; line-height:1.12; margin-left:16px; white-space:nowrap; }
  .tag { position:relative; background:${accent}; border-radius:30px 30px 30px 30px; padding:26px 36px 26px 76px; box-shadow:0 18px 44px rgba(0,0,0,.40); }
  .tag .hole { position:absolute; left:26px; top:50%; width:26px; height:26px; margin-top:-13px; border-radius:50%; background:rgba(0,0,0,.55); }
  .tag .old { color:#111; opacity:.6; font-size:36px; text-decoration:line-through; text-decoration-thickness:4px; }
  .tag .suf { color:#111; }
  .stk { display:inline-block; background:${accent}; color:#111; font-weight:800; padding:22px 36px; border-radius:22px; white-space:nowrap; line-height:1.1; box-shadow:0 16px 40px rgba(0,0,0,.42); border:5px solid #111; }`;
  const stepCss = steps ? `
  #stepbar { position:absolute; left:0; width:${OUT.width}px; display:flex; align-items:center; justify-content:center; gap:0; opacity:0; }
  #stepbar .sd { position:relative; width:${STEP_BAR.h}px; height:${STEP_BAR.h}px; border-radius:50%; box-sizing:border-box; border:3px solid rgba(255,255,255,.55);
    background:rgba(10,12,17,.55); color:#fff; font:800 22px/38px 'Be Vietnam Pro', sans-serif; text-align:center; }
  #stepbar .sd.on { background:${accent}; border-color:${accent}; color:#111; box-shadow:0 0 18px ${accent}88; }
  #stepbar .sd svg { position:absolute; left:0; top:0; width:100%; height:100%; opacity:0; }
  #stepbar .sd path { fill:none; stroke:#111; stroke-width:5; stroke-linecap:round; stroke-linejoin:round; stroke-dasharray:30; stroke-dashoffset:30; }
  #stepbar .sl { display:block; width:34px; height:4px; border-radius:2px; background:rgba(255,255,255,.35); }
  #stepbar .sl.on { background:${accent}; }` : '';
  return { css: css + stepCss, html, data, steps };
}

/* * The drawing function runs in the page: G = graphicsScene().data */
export const GFX_RUNTIME = String.raw`
function gfxRender(t, G) {
  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var prog = function (t, a, d) { return clamp((t - a) / d); };
  var outCubic = function (x) { return 1 - Math.pow(1 - x, 3); };
  var outBack = function (x) { var c = 1.9, c3 = c + 1; return 1 + c3 * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  var fmt = function (v, dec) { var s = Math.abs(v).toFixed(dec).split('.'); return (v < 0 ? '\u2212' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (s[1] ? ',' + s[1] : ''); };
  for (var k = 0; k < G.length; k++) {
    var g = G[k], el = document.getElementById('g' + k);
    if (!(t >= g.t0 && t < g.t1)) { el.style.visibility = 'hidden'; el.style.opacity = 0; continue; }
    el.style.visibility = 'visible';
    var u = t - g.t0, stamp = g.type === 'price_tag' || g.type === 'sticker';
    var a = Math.min(prog(t, g.t0, 0.15), clamp((g.t1 - t) / ${LEAVE}));
    var s, rot = 0;
    if (stamp) { var q = prog(t, g.t0, 0.26); s = q < 1 ? 1.65 - 0.65 * outCubic(q) - Math.sin(q * Math.PI) * 0.04 : 1; rot = g.type === 'sticker' ? -5 : -3; }
    else s = 0.86 + 0.14 * outBack(prog(t, g.t0, ${ENTER}));
    s *= 1 - 0.04 * (1 - clamp((g.t1 - t) / ${LEAVE}));
    if (g.pin) s *= 1 - 0.2 * outCubic(prog(t, g.t0 + 3, 0.4)); // pin card: 3 s of real size start, then return to 0.8
    el.style.opacity = a;
    el.style.transform = 'scale(' + s.toFixed(4) + ') rotate(' + rot + 'deg)';
    var vs = el.querySelectorAll('.v');
    if (g.type === 'counter') {
      var v = vs[0], k1 = outCubic(prog(t, g.at, 0.9));
      v.textContent = fmt(Number(v.dataset.v) * k1, Number(v.dataset.dec));
    }
    if (g.type === 'bar_chart') {
      var bf = el.querySelectorAll('.bf'), bl = el.querySelectorAll('.bl'), bv = el.querySelectorAll('.bv');
      for (var j = 0; j < bf.length; j++) {
        var kb = prog(t, g.items[j], 0.55), e = kb > 0 ? outBack(kb) : 0;
        bf[j].style.height = Math.max(0, Number(bf[j].dataset.h) * e).toFixed(1) + 'px';
        bv[j].style.opacity = prog(t, g.items[j] + 0.1, 0.2); bl[j].style.opacity = 0.35 + 0.65 * prog(t, g.items[j], 0.2);
        vs[j].textContent = fmt(Number(vs[j].dataset.v) * outCubic(kb), Number(vs[j].dataset.dec));
      }
    }
    if (g.type === 'compare' || g.type === 'spec_table' || g.type === 'checklist') {
      var rows = el.querySelectorAll('.row');
      for (var r = 0; r < rows.length; r++) {
        var kr = outCubic(prog(t, g.items[r], 0.32));
        rows[r].style.opacity = kr; rows[r].style.transform = 'translateY(' + ((1 - kr) * 26).toFixed(1) + 'px)';
        if (g.type === 'checklist') {
          var p = rows[r].querySelector('path'), kt = prog(t, g.items[r] + 0.12, 0.28);
          p.style.strokeDasharray = 80; p.style.strokeDashoffset = (80 * (1 - outCubic(kt))).toFixed(1);
        }
        if (g.type === 'compare') { var w = rows[r].querySelectorAll('.win'); for (var x = 0; x < w.length; x++) w[x].style.transform = 'scale(' + (1 + 0.12 * Math.sin(Math.PI * prog(t, g.items[r] + 0.3, 0.3))).toFixed(3) + ')'; }
      }
    }
    if (g.type === 'line_chart') {
      var P = g.pts, d = '', ar = '', last = null, base = 270 - 20;
      for (var i = 0; i < P.length; i++) {
        var kp = prog(t, g.items[i], 0.45);
        var pt = el.querySelector('.pt[data-j="' + i + '"]');
        if (kp <= 0) { pt.style.opacity = 0; continue; }
        var px = P[i][0], py = P[i][1];
        if (last) { var e2 = outCubic(kp); px = last[0] + (P[i][0] - last[0]) * e2; py = last[1] + (P[i][1] - last[1]) * e2; }
        d += (d ? ' L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1);
        ar += (ar ? ' L' : 'M') + px.toFixed(1) + ' ' + (ar ? py.toFixed(1) : base + ' L' + px.toFixed(1) + ' ' + py.toFixed(1));
        last = [px, py];
        pt.style.opacity = prog(t, g.items[i] + 0.3, 0.15);
        if (kp < 1) break;
      }
      el.querySelector('.line').setAttribute('d', d);
      el.querySelector('.area').setAttribute('d', last ? ar + ' L' + last[0].toFixed(1) + ' ' + base + ' Z' : '');
    }
    if (g.type === 'title_card') {
      var kc = outCubic(prog(t, g.t0, 0.45));
      el.querySelector('.bar').style.transform = 'scaleY(' + kc.toFixed(3) + ')';
      el.querySelector('.ttl').style.transform = 'translateX(' + (-(1 - kc) * 40).toFixed(1) + 'px)';
    }
  }
}
function stepsRender(t, S) {
  if (!S) return;
  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var bar = document.getElementById('stepbar');
  bar.style.opacity = clamp(t / 0.3) * clamp((S.end - t) / 0.25);
  var n = S.t.length, links = bar.querySelectorAll('.sl');
  for (var k = 0; k < n; k++) {
    var el = document.getElementById('sd' + k);
    var on = t >= S.t[k], doneAt = k + 1 < n ? S.t[k + 1] : S.end - 0.6, done = t >= doneAt;
    el.className = 'sd' + (on ? ' on' : '');
    var u = clamp((t - S.t[k]) / 0.25), pop = on ? 1 + 0.25 * Math.sin(Math.PI * u) : 1;
    el.style.transform = 'scale(' + pop.toFixed(3) + ')';
    var svg = el.querySelector('svg'), num = el.querySelector('span'), kt = clamp((t - doneAt) / 0.25);
    svg.style.opacity = done ? 1 : 0; num.style.opacity = done ? 0 : 1;
    el.querySelector('path').style.strokeDashoffset = (30 * (1 - kt)).toFixed(1);
    if (k) links[k - 1].className = 'sl' + (on ? ' on' : '');
  }
}`;

/* * Numbered keywords for subtitles: letters with digits, and units/digit numbers immediately after the digits. */
const UNIT_AFTER = new Set(['thousands of them', 'thousands of them', 'million', 'I\'m not going to', 'it\'s a billion', 'k', 'what?', 'copper', '%', 'section', 'one hundred', 'half', 'fps', 'gb', 'w', 'mhz', 'ghz']);
export function numberHighlights(capWords) {
  const out = [];
  capWords.forEach((w, k) => {
    if (/\d/.test(w.w)) out.push(w.i);
    else if (k && /\d/.test(capWords[k - 1].w) && UNIT_AFTER.has(key(w.w))) out.push(w.i);
  });
  return out;
}
