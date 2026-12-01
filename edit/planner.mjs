// LLM builds semantic propositions (which paragraph to omit, which word to press, zoom/sfx on which letter, correct spelling) → EDL build code.
// LLM only determines the meaning of the word by its index; all timing, cut-off buffer, silence intervals, zoom density are code (compileEdl).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnClaude, findClaude } from '../generator/claude.mjs';
import { MODEL_IDS } from '../generator/config.mjs';
import { ROOT } from './env.mjs';
import { EDL_VERSION, OUT, REMOVE_REASONS, toOutput, outputDuration, timelineOf, hookDur } from './edl.mjs';
import { compileGraphics, numberHighlights, wordStart } from './graphics.mjs';
import { soundOf, cutAfter, cutBefore, TAIL_Q, LEAD_Q } from './sound.mjs';
import crypto from 'node:crypto';
import { resolveEditStyle, listEditStyleRefs, wrapUntrusted } from '../packs/registry.mjs';
import { lintEditStyle } from '../packs/lint.mjs';

export const STYLES_DIR = path.join(ROOT, 'edit-styles');
const LLM_TIMEOUT_MS = 6 * 60 * 1000;

// The edit tags are the same as the edit tags
/* * edit-styles/<id>.md: block ```---json … ---``` the first file is the version preset; the rest is the instructions for the LLM.
 * id = reference code: how to build the original ("sach-gon") or package entry ("tac-gia.goi/slug", via packs/registry.mjs). */
export function loadStyle(id) {
  const r = resolveEditStyle(id);
  if (!r) throw new Error(`there is no edit "${id}" (there are: ${listStyles().join(', ')})`);
  const file = r.file;
  if (r.source !== 'builtin') {
    // package build: pre-set checked + clamp according to schema (L7), instruction section wrapped as stranger data (L5)
    const lint = lintEditStyle(fs.readFileSync(file), { slug: r.slug });
    if (lint.errors.length) throw new Error(`edit type "${id}"without checking: ${lint.errors[0]}`);
    return { ...lint.preset, id: r.ref, guide: wrapUntrusted(lint.guide, crypto.randomBytes(8).toString('hex'), 'The work is done'), file, source: r.source };
  }
  const text = fs.readFileSync(file, 'utf8');
  const m = /^---json\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) throw new Error(`${file}: missing block --- json at the top`);
  const preset = JSON.parse(m[1]);
  if (preset.id !== id) throw new Error(`${file}: id in the preset is "${preset.id}"`);
  return { ...preset, guide: m[2].trim(), file };
}
export function listStyles() {
  return listEditStyleRefs();
}

// ---- transcript cho LLM ------------------------------------------------------------------------------------------
const key = (w) => w.toLowerCase().normalize('NFC').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/* * Add the definite article + the uncertain article (repeat 2) to a time-series */
export function wordList(analysis) {
  // p: the probability of whispering for a word (the second time heard without a p); why: why that word is "uncertain"
  const all = analysis.words.map((w) => ({ w: w.w, s: w.s, e: w.e, unsure: false, p: w.p ?? null }))
    .concat((analysis.unsure || []).map((w) => ({ w: w.w, s: w.s, e: w.e, unsure: true, p: null, why: w.why || '' })));
  all.sort((a, b) => a.s - b.s || a.e - b.e);
  // whisper divides "50,000" into "50" + ".000": adds up to one word
  const merged = [];
  for (const w of all) {
    const prev = merged[merged.length - 1];
    if (prev && !prev.unsure && !w.unsure && /^[.,]\d{3}/.test(w.w) && /\d$/.test(prev.w)) {
      prev.w += w.w; prev.e = Math.max(prev.e, w.e);
      if (w.p != null) prev.p = prev.p == null ? w.p : Math.min(prev.p, w.p);
    } else merged.push({ ...w });
  }
  return merged.map((w, i) => ({ ...w, i }));
}

function transcriptText(words, exclude = null) {
  const lines = []; let line = []; let skipped = false;
  const flush = () => { if (line.length) { lines.push(line.join(' ')); line = []; } };
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (exclude?.has(w.i)) { if (!skipped) { flush(); lines.push('... (you don\'t use for shorts, you left) ...'); skipped = true; } continue; }
    skipped = false;
    if (!line.length) line.push(`(${w.s.toFixed(2)}s)`);
    line.push(`[${w.i}]${w.w}${w.unsure ? '?' : ''}`);
    const nx = words[k + 1];
    const gap = nx && !exclude?.has(nx.i) ? nx.s - w.e : 0;
    if (gap >= 0.6) { flush(); lines.push(`...shut up ${gap.toFixed(1)} s …`); }
    else if (/[.?!]$/.test(w.w) || line.length > 16) flush();
  }
  flush();
  return lines.join('\n');
}

/* * Add a cut-out prompt for the type with hook/hook word/quote (the engine has done these fields). */
function extraFields(style) {
  const f = []; const rules = [];
  if (style.hook?.pullToFront) {
    f.push(`  "hook": {"from": <i>, "to": <i>}`);
    rules.push(`- "hook": a hook in the style of a card (initial, last, including both ends), one meaningful sentence, length ≤ ${style.hook.maxSec} the code pulls this phrase to the beginning of the output${style.hook.repeatInPlace ? ' and then you play the clip from the beginning' : ' and put it out of its place'}${style.hook.flash ? ', insert white lightning' : ''}${style.hook.sfx ? ` + "${style.hook.sfx}" (Don't add yourself)${style.hook.sfx}"in the "sfx")` : ''}. Select a sentence that is OR the opening phrase of the section being kept (a sentence that was standing right at the beginning if pulled up is meaningless, listen twice); only when there's no sentence strong enough to pick the first one. There's no need to put Hook in the notes.`);
  }
  if (style.hook?.text) {
    f.push(`  "hookText": "< hook text ≤ ${style.hook.text.maxChars} "one or two characters, pressed in the *...*"`);
    rules.push(`- "hookText": the hook is shown as 0 -${style.hook.text.until} first second (code drawing itself, not subtitle): the benefits/results of the tip to write down from the speaker's own words, e.g. "*3 GARY* IS GOOD". With this hook, you do NOT need title_card as a hook.`);
  }
  if (style.look?.quote) {
    f.push(`  "quote": {"from": <i>, "to": <i>}`);
    rules.push('- "quote": the keyword is a large citation type in the middle of the frame (code short subtitles usually, darkening + blurring video): A full sentence, six to 25 words, no drop in the middle, no word left out. No need to highlight the whole sentence, no need to quote in the notes.');
  }
  return { fields: f.length ? ',\n' + f.join(',\n') : '', rules: rules.join('\n') };
}

export function buildPrompt({ words, style, content, names, duration, errors, previous, exclude, extra }) {
  const sfx = style.sfxNames.join(', ');
  const ex = extraFields(style);
  return `You're a Vietnamese video editor, you shoot videos for yourself, speak in front of the camera, long videos ${duration.toFixed(1)} just a second.
Tasks: read the transcript (with a number in order for each letter) and decide according to the EDIT SYSTEM: which paragraphs to leave out, which letters to press, zoom in and put sound on which words, correct the spelling of the machine.
It only returns ONE JSON block, no explanation other than JSON.

# I'm not going to change ${style.name} (${style.id})
${style.guide}

# The user's instructions
${content?.trim() || '(no)'}

# Proper name / correct term (user declared)
${namesText(names)}

# Transcription (earphone, may be misspelled; [i] is the number of letters in a sequence; "?" is the second but uncertain transcription, usually in repeated or stumbled words)
${transcriptText(words, exclude)}

# The format returns
{
  "drop": [{"from": <i>, "to": <i>, "reason": "retake|false-start|filler|aside", "why": "<ngắn>"}],
  "highlights": [<i>, ...],
  "zooms": [<i>, ...],
  "sfx": [{"word": <i>, "name": "<one of: ${sfx}>"}],
  "fixes": [{"word": <i>, "text": "<correct text>"}],
  "notes": "<1–2 line: what was cut, vì sao>"${ex.fields}
}
The rules:
- "drop" is the spaces from... to (including both ends) that need to be removed. Repeat after me: leave the first one out, save the last. Not husband and wife. "filler" is only used for stand-alone padding.
- DO NOT use "drop" to correct the text: the proper name is split into two letters by the listener (vd "always phin") but keep the voice, using "fixes": first letter → proper name, last letter → "" (hidden from subtitles).
- No need to list the silence: code pulls itself.
- "highlights", "zooms", "sfx", "fixes" only use the letters NOT omitted${style.zoom.perMinute[0]}–${style.zoom.perMinute[1]} times per minute, separated by ≥ ${style.zoom.minGap} seconds).
- "fixes" (text "" = hide that word from subtitles, still keep the sound): I'm going to correct the spelling that was obviously wrong: the meaningless words in a sentence, or the proper noun/term that the user has specified. The words that make sense (even if you think they mean something else) are always wrong, corrected is worse than not corrected. Each item is 1 word → 1 word correct (maybe several hours).
${ex.rules ? ex.rules + '\n' : ''}${extra ? `\n# Love is the key\n${extra}\n` : ''}${errors ? `\n# The first time, the next\nJSON the last time:\n${previous}\nThe error:\n${errors.map((e) => '- ' + e).join('\n')}\n` : ''}`;
}

export const parseNames = (names) => (Array.isArray(names) ? names : String(names || '').split(/[,;\n]/))
  .map((x) => String(x).trim()).filter(Boolean).slice(0, 40);
function namesText(names) {
  const list = parseNames(names);
  return list.length ? list.map((x) => '- ' + x).join('\n') + '\nThe letters that sound closely to these names are corrected to the correct ones, except for those with obvious nonsense.'
    : 'Don\'t guess my name.';
}

// - I'm not going to call you
export function callClaude(prompt, { model = process.env.EDIT_MODEL || MODEL_IDS.sonnet, log = console.log } = {}) {
  if (!findClaude()) return Promise.reject(new Error('Claude command not found (type Claude Code or set CLAUDE_BIN)'));
  const args = ['-p', '--output-format', 'json', '--permission-mode', 'default', '--tools', '',
    '--setting-sources', 'project', '--strict-mcp-config', '--no-session-persistence', '--max-turns', '2', '--model', model];
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'reelfactory-edit-'));
  log(`LLM: ${model}`);
  return new Promise((resolve, reject) => {
    const p = spawnClaude(args, { cwd, windowsHide: true, env: (({ ANTHROPIC_API_KEY, ...e }) => e)(process.env) });
    let out = ''; let err = '';
    const timer = setTimeout(() => { p.kill(); reject(new Error(`Claude, that's right ${LLM_TIMEOUT_MS / 1000}s`)); }, LLM_TIMEOUT_MS);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(timer); reject(new Error('spayed by Claude ' + e.message)); });
    p.on('close', (code) => {
      clearTimeout(timer);
      fs.rm(cwd, { recursive: true, force: true }, () => {});
      let r = null;
      try { r = JSON.parse(out.trim().split(/\r?\n/).pop()); } catch { /* not JSON */ }
      if (code !== 0 || !r || r.is_error) return reject(new Error(`claude, get out of the code ${code}: ${(r?.result || err || out).toString().trim().slice(-500)}`));
      resolve({ text: String(r.result || ''), costUSD: r.total_cost_usd ?? null, usage: r.usage || {} });
    });
    p.stdin.end(prompt);
  });
}

export function parseProposal(text) {
  const m = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const raw = (m ? m[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).trim();
  return JSON.parse(raw);
}

// I'm going to check the proposal
/* * Returns {errors[], clean}: clean is a suggested deleted broken item (used when LLM corrects one round still incorrect). */
export function checkProposal(p, words, style, exclude = null) {
  const errors = []; const n = words.length;
  const ex = exclude || new Set();
  const isIdx = (i) => Number.isInteger(i) && i >= 0 && i < n;
  const clean = { drop: [], highlights: [], zooms: [], sfx: [], fixes: [], notes: typeof p?.notes === 'string' ? p.notes : '' };
  if (!p || typeof p !== 'object') return { errors: ['not a JSON object'], clean };
  const dropped = new Set();
  const drops = Array.isArray(p.drop) ? [...p.drop].sort((a, b) => a.from - b.from) : [];
  if (p.drop !== undefined && !Array.isArray(p.drop)) errors.push('"drop" should be an array');
  let lastTo = -1;
  for (const d of drops) {
    if (!isIdx(d.from) || !isIdx(d.to) || d.from > d.to) { errors.push(`drop ${JSON.stringify(d)}: from/to not valid (0..${n - 1}, from ≤ to)`); continue; }
    if (d.from <= lastTo) { errors.push(`drop ${d.from}–${d.to} husband's up about the front`); continue; }
    if (ex.has(d.from) || ex.has(d.to)) { errors.push(`drop ${d.from}–${d.to}: is outside the section selected for short`); continue; }
    const reason = ['retake', 'false-start', 'filler', 'aside'].includes(d.reason) ? d.reason : 'retake';
    if (reason !== d.reason) errors.push(`drop ${d.from}–${d.to}: reason "${d.reason}"is not valid`);
    if (reason === 'filler') {
      const notFiller = words.slice(d.from, d.to + 1).filter((w) => !style.hesitations.has(key(w.w)));
      if (notFiller.length) { errors.push(`drop ${d.from}–${d.to} (filler): "${notFiller.map((w) => w.w).join(' ')}"not from a buffer; correction is done with fixes`); continue; }
    }
    clean.drop.push({ from: d.from, to: d.to, reason, why: String(d.why || '') });
    for (let i = d.from; i <= d.to; i++) dropped.add(i);
    lastTo = d.to;
  }
  const live = n - ex.size;
  const sure = words.filter((w) => !w.unsure && !ex.has(w.i)).length;
  if (dropped.size > Math.max(3, 0.5 * live)) errors.push(`let it go ${dropped.size}/${live} it's a half-word`);
  if (sure && words.filter((w) => !w.unsure && !dropped.has(w.i) && !ex.has(w.i)).length === 0) errors.push('no more words to keep');
  const keptIdx = (i, what) => {
    if (!isIdx(i)) { errors.push(`${what} ${i}There's no such word`); return false; }
    if (dropped.has(i) || ex.has(i)) { errors.push(`${what} ${i} ("${words[i].w}") is in the omitted section`); return false; }
    return true;
  };
  for (const i of p.highlights || []) if (keptIdx(i, 'highlight')) clean.highlights.push(i);
  for (const i of p.zooms || []) if (keptIdx(i, 'zoom')) clean.zooms.push(i);
  for (const s of p.sfx || []) {
    if (!style.sfxNames.includes(s?.name)) { errors.push(`sfx "${s?.name}"not on the list`); continue; }
    if (keptIdx(s.word, 'sfx')) clean.sfx.push({ word: s.word, name: s.name });
  }
  for (const f of p.fixes || []) {
    const t = typeof f?.text === 'string' ? f.text.trim() : '';
    if (typeof f?.text !== 'string' || t.length > 40) { errors.push(`fix ${JSON.stringify(f)}: correction is invalid or too long`); continue; }
    if (keptIdx(f.word, 'fix')) clean.fixes.push({ word: f.word, text: t });
  }
  // hook · quote: LLM pays its own fees; old guidance says "HOOK: [i] - [j]" · "QUOTE: [i) - [j"] in notes
  const spanOf = (field, tag) => {
    if (p[field] && typeof p[field] === 'object') return p[field];
    const m = new RegExp(String.raw`${tag}\s*:?\s*\[?(\d+)\]?\s*[–—-]+\s*\[?(\d+)\]?`, 'i').exec(clean.notes);
    return m ? { from: Number(m[1]), to: Number(m[2]) } : null;
  };
  const checkSpan = (sp, what, maxSec) => {
    if (!isIdx(sp?.from) || !isIdx(sp?.to) || sp.from > sp.to) { errors.push(`${what} ${JSON.stringify(sp)}: from/to not valid (0..${n - 1}, from ≤ to)`); return null; }
    for (let i = sp.from; i <= sp.to; i++) if (dropped.has(i) || ex.has(i)) { errors.push(`${what} ${sp.from}–${sp.to}Letters ${i} ("${words[i].w}") is in the omitted section`); return null; }
    const sec = words[sp.to].e - words[sp.from].s;
    if (maxSec && sec > maxSec + 1e-6) { errors.push(`${what} ${sp.from}–${sp.to} it's long ${sec.toFixed(1)} S, too ${maxSec} s: choose a shorter sentence`); return null; }
    return { from: sp.from, to: sp.to };
  };
  if (style.hook?.pullToFront) {
    const sp = spanOf('hook', 'HOOK');
    if (sp) clean.hook = checkSpan(sp, 'hook', style.hook.maxSec);
    else errors.push('no hook');
  }
  if (style.look?.quote) {
    const sp = spanOf('quote', 'QUOTE');
    if (sp) clean.quote = checkSpan(sp, 'quote', null);
    else errors.push('missing the "quote"');
  }
  if (style.hook?.text) {
    const t = typeof p.hookText === 'string' ? p.hookText.trim() : '';
    const plain = t.replace(/\*/g, '');
    if (!plain) errors.push('missing "hookText"');
    else if ([...plain].length > style.hook.text.maxChars) errors.push(`hookText "${plain}"too long ${style.hook.text.maxChars} characters`);
    else clean.hookText = t;
  }
  return { errors, clean };
}

/* * Type with maximum sec length: output too long → LLM request omitted; not too long → null. */
export function maxSecRequest(style, outSec) {
  if (!style.maxSec || outSec <= style.maxSec + 1e-6) return null;
  const need = Math.ceil((outSec - style.maxSec) * 10) / 10;
  const vi = (x) => x.toFixed(1).replace('.', ',');
  return `Released by long advance proposal ${vi(outSec)} one second ${style.maxSec} so let's say that we have a second of this kind ${vi(need)} second words (drop additional explanatory sentences, sub-sentence; hold hooks, action steps, numbers and result sentence).`;
}

/* * Recommended when not using LLM (--llm off, or LLM error): no letters left out, zoom in at the type card density. */
export function fallbackProposal(words, style, exclude = null) {
  const zooms = []; let last = -Infinity;
  const gap = Math.max(style.zoom.minGap, 60 / style.zoom.perMinute[0] / 1.5);
  for (const w of words) {
    if (w.unsure || key(w.w).length < 3 || exclude?.has(w.i)) continue;
    if (w.s - last >= gap) { zooms.push(w.i); last = w.s; }
  }
  return { drop: [], highlights: [], zooms, sfx: [], fixes: [], notes: 'no LLM: just zoom in and out' };
}

/* * LLM makes a proposal; wrong sends error to LLM correct one round; still wrong, delete the item. */
export async function propose({ words, style, content, names, duration, llm = 'on', log = console.log, exclude = null, extra = '' }) {
  if (llm === 'off') return { proposal: fallbackProposal(words, style, exclude), rounds: 0, warnings: ['LLM off'], costUSD: 0 };
  const warnings = [];
  let text = ''; let cost = 0; let prev = null;
  for (let round = 1; round <= 2; round++) {
    const prompt = buildPrompt({ words, style, content, names, duration, errors: prev?.errors, previous: prev ? text.slice(0, 6000) : '', exclude, extra });
    let checked;
    try {
      const r = await callClaude(prompt, { log });
      text = r.text; cost += r.costUSD || 0;
      checked = checkProposal(parseProposal(text), words, style, exclude);
    } catch (e) {
      checked = { errors: [`I can't read the JSON: ${e.message}`], clean: null };
    }
    if (!checked.errors.length) return { proposal: checked.clean, rounds: round, warnings, costUSD: cost, raw: text };
    log(`LLM round ${round}: ${checked.errors.length} the error: ${checked.errors.slice(0, 3).join('; ')}`);
    prev = checked;
  }
  warnings.push(...prev.errors.map((e) => 'I\'m going to leave the broken box: ' + e));
  return { proposal: prev.clean || fallbackProposal(words, style, exclude), rounds: 2, warnings, costUSD: cost, raw: text };
}

// ---- code builds EDL from the proposal
const LEAD = 0.10;      // keep the first letter of each paragraph
const TAIL = 0.22;      // holds after the last word (whisper or call off early ~0.15 s; spike measures 0.10-0.21 s)
const MIN_CUT = 0.12;   // cutting it any shorter than that is not worth a jump
const EDGE_END = 0.35;  // keep after the last word of the video
const HOOK_AT_START = 1.0; // the hook starts in this second. The first one is considered to be at the top, not pulling

/* *
 * A gap (of LLM or buffer) is only left when at each end of the letter, the voice has a real interruption (silent interval or
 If you say it straight to the word "hold", then it's almost certainly part of the same word/number that whisper separates
 * or listen twice ("Year 0" + "5070T" = once read "5070 Ti"): omit it is cut in the middle of a word. Return reasons for rejection or null.
 */
export function dropEdgeProblem(snd, words, from, to, isRemoved) {
  if (!snd.env && !snd.quiet.length) return null;
  const span = words.slice(from, to + 1);
  const s0 = Math.min(...span.map((w) => w.s)); const e1 = Math.max(...span.map((w) => w.e));
  const prev = from > 0 && !isRemoved(from - 1) ? words[from - 1] : null;
  const next = to + 1 < words.length && !isRemoved(to + 1) ? words[to + 1] : null;
  if (prev && prev.e > s0 - 0.6 && !snd.hasBreak(Math.min(prev.e, s0) - 0.05, Math.max(prev.e, s0) + 0.08)) return `I said to him,${prev.w}"in front of him, no interruption`;
  if (next && next.s < e1 + 0.6 && !snd.hasBreak(Math.min(e1, next.s) - 0.08, Math.max(e1, next.s) + 0.05)) return `I said, "No${next.w}"after it, there's no stopping`;
  return null;
}

/* * Combine the intervals [start, end] (approximately in time, adding the points of contact) */
function unionSpans(spans) {
  const s = spans.filter((x) => x.end - x.start > 1e-3).map((x) => ({ start: x.start, end: x.end })).sort((a, b) => a.start - b.start);
  const out = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x.start <= last.end + 1e-3) last.end = Math.max(last.end, x.end);
    else out.push({ ...x });
  }
  return out;
}

/* *
 * restore: [{start, end}] seconds the source must be retained even if it has been removed (correct after listening to the cut, repairCuts).
 * EDL return (+ _warnings internally: gaps are rejected for speaking out, graphics removed...).
 */
export function compileEdl({ id, ingestRes, analysis, words, proposal, style, music, draft, exclude = [], graphics = null, restore = [] }) {
  const dur = ingestRes.source.duration;
  const hes = new Set(analysis.hesitations || []);
  const snd = soundOf(analysis);
  const cutWarnings = [];
  const reasonOf = new Map();
  for (const i of exclude) reasonOf.set(i, 'trim');
  const removedNow = (i) => reasonOf.has(i);
  for (const d of proposal.drop) {
    const why = dropEdgeProblem(snd, words, d.from, d.to, removedNow);
    if (why) { cutWarnings.push(`I'm not leaving"${words.slice(d.from, d.to + 1).map((w) => w.w).join(' ')}" (${d.reason}): ${why}, could be part of the word/number`); continue; }
    for (let i = d.from; i <= d.to; i++) reasonOf.set(i, d.reason);
  }
  for (const w of words) {
    if (!style.cutFillers || !hes.has(key(w.w)) || reasonOf.has(w.i)) continue;
    if (dropEdgeProblem(snd, words, w.i, w.i, removedNow)) continue; // "uh" says another word: let it be
    reasonOf.set(w.i, 'filler');
  }
  const kept = words.filter((w) => !reasonOf.has(w.i));
  if (!kept.length) throw new Error('no more words to hold');
  let keep = []; let removed = [];
  const before0 = words.filter((w) => w.i < kept[0].i);
  const first = cutBefore(snd, kept[0], before0.length ? Math.max(...before0.map((w) => w.e)) : kept[0].s - 0.6, before0.length ? Math.max(...before0.map((w) => w.s)) : 0);
  let segStart = Math.max(0, first ?? kept[0].s - LEAD);
  if (segStart > 0.3) removed.push({ start: 0, end: +segStart.toFixed(3), reason: 'edge', words: words.filter((w) => w.e <= segStart).map((w) => w.w).join(' ') });
  for (let k = 0; k + 1 < kept.length; k++) {
    const a = kept[k]; const b = kept[k + 1];
    const between = words.filter((w) => w.i > a.i && w.i < b.i);
    const gap = b.s - a.e;
    if (!between.length && gap <= style.pause) continue;
    let cs = a.e + TAIL; let ce = b.s - LEAD;
    if (between.length) {
      // whisper ordered at the beginning; last omitted word may end later than its next
      const f = between[0]; const lEnd = Math.max(...between.map((w) => w.e)); const lS = Math.max(...between.map((w) => w.s));
      cs = Math.max(a.e + 0.04, Math.min(cs, f.s - 0.005));
      ce = Math.min(b.s - 0.04, Math.max(ce, lEnd + 0.005));
      const sa = cutAfter(snd, a, f.s, f.e); const sb = cutBefore(snd, b, lEnd, lS);
      if (sa != null) cs = Math.max(segStart + 0.04, sa);
      if (sb != null) ce = Math.min(b.e - 0.02, sb);
    } else if (snd.env) {
      // the gap between two words hold: pull in real silence; whisper openings that voice does not turn off do not cut
      const q = snd.quietTouching(a.e - 0.06, b.s + 0.06);
      if (!q) continue;
      cs = Math.max(a.e - 0.06, Math.min(Math.max(q.q0, a.s + 0.02) + TAIL_Q, q.q1));
      ce = Math.min(b.s + 0.06, Math.max(Math.min(q.q1, b.e - 0.02) - LEAD_Q, q.q0));
      // storytelling/vlog: the remaining long pauseKeep, still in the real quiet
      if (style.pauseKeep) { cs = Math.min(q.q1, Math.max(cs, a.e + style.pauseKeep / 2)); ce = Math.max(q.q0, Math.min(ce, b.s - style.pauseKeep / 2)); }
    } else if (style.pauseKeep) {
      cs = a.e + Math.max(TAIL, style.pauseKeep / 2); ce = b.s - Math.max(LEAD, style.pauseKeep / 2);
    }
    if (ce - cs < MIN_CUT) continue;
    keep.push({ start: +segStart.toFixed(3), end: +cs.toFixed(3) });
    const reasons = [...new Set(between.map((w) => reasonOf.get(w.i)).filter(Boolean))];
    removed.push({ start: +cs.toFixed(3), end: +ce.toFixed(3), reason: reasons[0] || 'pause', words: between.map((w) => w.w).join(' ') });
    segStart = ce;
  }
  const last = kept[kept.length - 1];
  const endQ = snd.quietTouching(last.e - 0.06, last.e + 0.6);
  const endT = Math.min(dur, Math.max(last.e + EDGE_END, endQ ? Math.min(endQ.q0 + EDGE_END, endQ.q1) : 0));
  keep.push({ start: +segStart.toFixed(3), end: +endT.toFixed(3) });
  if (dur - endT > 0.3) removed.push({ start: +endT.toFixed(3), end: +dur.toFixed(3), reason: 'edge', words: '' });
  // retain the correction spaces: join to keep, except from removed; firm text in which re-up subtitles
  const restored = unionSpans((restore || []).map((r) => ({ start: Math.max(0, r.start), end: Math.min(dur, r.end) })));
  if (restored.length) {
    keep = unionSpans([...keep, ...restored]).map((k) => ({ start: +k.start.toFixed(3), end: +k.end.toFixed(3) }));
    removed = removed.flatMap((r) => {
      let parts = [{ ...r }];
      for (const x of restored) parts = parts.flatMap((p) => (x.end <= p.start || x.start >= p.end ? [p] : [{ ...p, end: x.start }, { ...p, start: x.end }].filter((q) => q.end - q.start >= 0.01)));
      return parts.map((p) => ({ ...p, start: +p.start.toFixed(3), end: +p.end.toFixed(3) }));
    });
    for (const w of words) {
      const mid = (w.s + w.e) / 2;
      if (reasonOf.has(w.i) && !w.unsure && restored.some((x) => mid >= x.start && mid <= x.end)) reasonOf.delete(w.i);
    }
  }
  const byIdx = new Map(words.map((w) => [w.i, w]));
  // hook pulls up to the head: output = [hook] + keep.
  let hook = null;
  const hp = style.hook?.pullToFront ? proposal.hook : null;
  if (hp && byIdx.has(hp.from) && byIdx.has(hp.to)) {
    const wf = byIdx.get(hp.from); const wt = byIdx.get(hp.to);
    const prev = byIdx.get(hp.from - 1); const next = byIdx.get(hp.to + 1);
    let hs = cutBefore(snd, wf, prev ? prev.e : wf.s - 0.6, prev ? prev.s : 0) ?? wf.s - LEAD;
    let he = cutAfter(snd, wt, next ? next.s : wt.e + 0.6, next ? next.e : dur) ?? wt.e + TAIL;
    if (prev && prev.e <= wf.s) hs = Math.max(hs, prev.e + 0.01);
    if (next && next.s >= wt.e) he = Math.min(he, next.s - 0.01);
    hs = Math.max(0, Math.min(hs, wf.s - 0.02)); he = Math.min(dur, Math.max(he, wt.e + 0.05));
    // the hook that was at the beginning of the text (the selected section opens with the same sentence): do not pull anymore, otherwise you will hear two times in a row;
    // The sound of the hook is still at the end of the sentence
    const at0 = toOutput(keep, Math.max(hs, keep[0].start));
    if (at0 !== null && at0 <= HOOK_AT_START) {
      if (style.hook.sfx) proposal = { ...proposal, sfx: [...proposal.sfx, { word: hp.to, name: style.hook.sfx }] };
      cutWarnings.push(`the hook"${words.slice(hp.from, hp.to + 1).map((x) => x.w).join(' ')}"was at the beginning of the clip (${at0.toFixed(1)} s: does not pull up`);
    } else if (he - hs > 6) cutWarnings.push(`the hook ${hp.from}–${hp.to} it's long ${(he - hs).toFixed(1)} s (> 6 s), not pulling up`);
    else {
      const repeat = style.hook.repeatInPlace !== false;
      hook = { start: +hs.toFixed(3), end: +he.toFixed(3), repeat, flash: !!style.hook.flash,
        sfx: style.hook.sfx ? { name: style.hook.sfx, at: +wt.s.toFixed(3), gainDb: style.sfx.gainDb } : null };
      if (!repeat) {
        // non-repeating: minus the hook interval from keep (the letter in which remains on the subtitle, at the beginning of the print)
        keep = keep.flatMap((k) => (hook.end <= k.start || hook.start >= k.end ? [k]
          : [{ start: k.start, end: hook.start }, { start: hook.end, end: k.end }].filter((x) => x.end - x.start >= 1 / 30)));
      }
    }
  }
  const inHookT = (t) => !!hook && t >= hook.start - 1e-6 && t <= hook.end + 1e-6;
  const inKeepT = (t) => keep.some((k) => t >= k.start - 1e-6 && t <= k.end + 1e-6) || inHookT(t);
  const keptAll = words.filter((w) => !reasonOf.has(w.i) && inKeepT((w.s + w.e) / 2));
  if (!keep.length) throw new Error('the hook takes up the entire hold');
  const tlKeep = hook ? [...keep, { start: hook.start, end: hook.end }] : keep; // character: clamp to the hold (or hook)

  // zoom: as suggested, compress the minimum distance of the style card
  const zooms = []; let lastZ = -Infinity;
  for (const i of [...new Set(proposal.zooms)].sort((x, y) => x - y)) {
    const w = byIdx.get(i);
    if (!w || reasonOf.has(i) || w.s - lastZ < style.zoom.minGap) continue;
    zooms.push({ at: +wordStart(tlKeep, w).toFixed(3), dur: style.zoom.dur, scale: style.zoom.scale, kind: style.zoom.kind, word: i });
    lastZ = w.s;
  }
  // graphics (style.graphics): source seconds by keep, slight zoom + sfx when entered; zoom of LLM near yield
  let gfx = { graphics: [], zooms: [], sfx: [], warnings: [] };
  if (style.graphics && graphics?.length) {
    gfx = compileGraphics({ plan: graphics, words, keep: timelineOf({ keep, hook }), style });
    const near = (t) => gfx.zooms.some((g) => t > g.at - style.zoom.minGap && t < g.at + g.dur + style.zoom.minGap / 2);
    const merged = zooms.filter((z) => !near(z.at)).concat(gfx.zooms).sort((a, b) => a.at - b.at);
    zooms.length = 0; zooms.push(...merged);
  }
  // zoom is not overloaded to the back
  for (let k = 0; k + 1 < zooms.length; k++) zooms[k].dur = +Math.max(0.2, Math.min(zooms[k].dur, zooms[k + 1].at - zooms[k].at - 0.05)).toFixed(3);

  const fixes = new Map(proposal.fixes.map((f) => [f.word, f.text]));
  const capWords = keptAll.filter((w) => !hes.has(key(w.w)) && fixes.get(w.i) !== '')
    .map((w) => ({ i: w.i, w: fixes.get(w.i) || w.w, start: +w.s.toFixed(3), end: +Math.max(w.e, w.s + 0.05).toFixed(3) }));
  const capIds = new Set(capWords.map((w) => w.i));
  const numHi = style.captions.numbers ? numberHighlights(capWords) : [];

  const sfx = [];
  for (const s of proposal.sfx) { const w = byIdx.get(s.word); if (w && !reasonOf.has(s.word)) sfx.push({ at: +wordStart(tlKeep, w).toFixed(3), name: s.name, gainDb: style.sfx.gainDb }); }
  if (style.sfx.onZoom) for (const z of zooms) sfx.push({ at: z.at, name: style.sfx.onZoom, gainDb: style.sfx.gainDb });
  sfx.push(...gfx.sfx);
  sfx.sort((a, b) => a.at - b.at);
  const sfxOut = sfx.filter((s, k) => k === 0 || s.at - sfx[k - 1].at > 0.15).slice(0, style.sfx.max);

  return {
    version: EDL_VERSION, id, createdAt: new Date().toISOString(), style: style.id,
    source: ingestRes.source, proxy: ingestRes.proxy,
    output: { ...OUT },
    keep, removed: removed.filter((r) => REMOVE_REASONS.includes(r.reason)),
    reframe: { mode: 'face' },
    zooms,
    captions: {
      style: style.captions.style, renderer: draft ? 'pil' : 'hyperframes', maxWords: style.captions.maxWords,
      position: style.captions.position, words: capWords, highlights: [...new Set([...proposal.highlights, ...numHi])].filter((i) => capIds.has(i)).sort((a, b) => a - b),
    },
    sfx: sfxOut,
    graphics: gfx.graphics,
    hook,
    hookText: style.hook?.text && proposal.hookText ? { text: proposal.hookText, until: style.hook.text.until } : null,
    quote: style.look?.quote && proposal.quote && byIdx.has(proposal.quote.from) && byIdx.has(proposal.quote.to)
      ? { start: +byIdx.get(proposal.quote.from).s.toFixed(3), end: +byIdx.get(proposal.quote.to).e.toFixed(3), dimTo: style.look.quote.dimTo, blurPx: style.look.quote.blurPx, dimIn: style.look.quote.dimIn }
      : null,
    music: music ? { file: path.resolve(music), gainDb: style.music.gainDb, duckDb: style.music.duckDb, fadeOut: style.music.fadeOut } : null,
    audio: { crossfadeMs: 20, keepSourceAudio: true },
    notes: proposal.notes || '',
    ...(gfx.warnings.length || cutWarnings.length ? { _warnings: [...cutWarnings, ...gfx.warnings] } : {}),
  };
}

// I'm sorry, but you have to go
// User says "omit 12s", "zoom in less", "omit the first 3 seconds"... → LLM returns: new proposal (same form as propose),
// the spacing needs to be cut according to the time of the next video, and some styling adjustments
// current), lower the cut-off edge for full text, rebuild EDL.

// ---- correct the spelling after hearing the cut again
const RESTORE_MAX = 2.5; // the interval is shorter than that (speak, talk stupidly, be quiet) and the punctuation keeps the whole interval
const NO_RESTORE = new Set(['trim', 'edge', 'by-hand']);
const PHRASE = 1.6;      // long-tail: find where the speaker stops for a few seconds
/* *
 * overcut: results from "recording the cut" of reeledit render ({lost, chopped}: word, second output, intersection)
 * in a line: short gap (repeat, speak nonsense, be quiet) → keep the whole gap (whisper has misplaced letters); long gap
 * (except for the selection, cut-out) → release the edge of the sticky side to the next interrupted voice (≤ 0.5 s).
 * Returns [{start, end, why}] source seconds to compileEdl restore.
 */
export function repairCuts(edl, overcut, analysis) {
  const snd = soundOf(analysis);
  const keep = edl.keep; const out = [];
  const ends = []; let acc = edl.hook ? edl.hook.end - edl.hook.start : 0; // hooked → clip not counting
  for (const k of keep) { acc += k.end - k.start; ends.push(acc); }
  for (const item of [...(overcut?.lost || []), ...(overcut?.chopped || [])]) {
    if (typeof item.join !== 'number') continue;
    let k = -1; let bd = 0.06;
    ends.forEach((e, j) => { if (Math.abs(e - item.join) < bd) { bd = Math.abs(e - item.join); k = j; } });
    if (k < 0 || k + 1 >= keep.length) continue;
    const g0 = keep[k].end; const g1 = keep[k + 1].start;
    const inGap = (edl.removed || []).filter((r) => r.start < g1 - 1e-3 && r.end > g0 + 1e-3);
    const why = `"${item.word}"clinging to the junction ${item.join.toFixed(2)} s${item.heard_as ? ` (sounds back to "${item.heard_as}")` : ''}`;
    if (g1 - g0 <= RESTORE_MAX && !inGap.some((r) => NO_RESTORE.has(r.reason))) { out.push({ start: g0, end: g1, why: `${why}Hold on to it ${g0.toFixed(2)}–${g1.toFixed(2)} s source` }); continue; }
    // Selection intervals fall in between sentences: bring to the point where the speaker actually stops (interval ≥ 0.15 s, for 1.6 s) so that
    // full sentence; no pause, then come right before the next letter (without pulling that word in half).
    const heardW = analysis?.words || [];
    const pauses = snd.quiet.filter(([a, b]) => b - a >= 0.15);
    if (item.at < item.join - 1e-3) {
      const p = pauses.find(([a]) => a > g0 + 0.02 && a < g0 + PHRASE && a < g1);
      if (p) { const to = Math.min(p[0] + TAIL_Q, p[1]); out.push({ start: g0, end: Math.min(to, g1), why: `${why}The end of the section to stop ${g0.toFixed(2)} → ${to.toFixed(2)} s source` }); continue; }
      // the letter is pasted (source) → the letter immediately after it: bring it before that letter
      const src = g0 - (item.join - item.at);
      const me = heardW.reduce((b, w) => (Math.abs(w.s - src) < Math.abs((b?.s ?? Infinity) - src) ? w : b), null);
      const nx = heardW.find((w) => w.s > Math.max(g0 + 0.02, (me?.s ?? g0) + 0.02) && w !== me);
      const lim = Math.min(g0 + 0.5, nx ? nx.s + 0.03 : Infinity);
      const q = snd.quietTouching(g0, lim);
      const to = q ? Math.min(Math.max(q.q0, g0) + TAIL_Q, q.q1, lim) : snd.env ? snd.quietest(g0 + 0.06, Math.max(g0 + 0.08, lim), true) : Math.min(g0 + 0.2, lim);
      if (to > g0 + 0.01) out.push({ start: g0, end: Math.min(to, g1), why: `${why}The end of the line ${g0.toFixed(2)} → ${to.toFixed(2)} s source` });
    } else {
      const p = [...pauses].reverse().find(([, b]) => b < g1 - 0.02 && b > g1 - PHRASE && b > g0);
      if (p) { const from = Math.max(p[1] - LEAD_Q, p[0]); out.push({ start: Math.max(from, g0), end: g1, why: `${why}: relieve the beginning of the section from where it stopped ${g1.toFixed(2)} → ${from.toFixed(2)} s source` }); continue; }
      const src = g1 + (item.at - item.join);
      const me = heardW.reduce((b, w) => (Math.abs(w.s - src) < Math.abs((b?.s ?? Infinity) - src) ? w : b), null);
      const pv = [...heardW].reverse().find((w) => w.e < Math.min(g1 - 0.02, (me?.e ?? g1) - 0.02) && w !== me && w.s < (me?.s ?? g1));
      const lim = Math.max(g1 - 0.5, pv ? pv.e - 0.03 : -Infinity);
      const q = snd.quietTouching(lim, g1);
      const from = q ? Math.max(Math.min(q.q1, g1) - LEAD_Q, q.q0, lim) : snd.env ? snd.quietest(Math.min(g1 - 0.08, lim), g1 - 0.06, false) : Math.max(g1 - 0.2, lim);
      if (from < g1 - 0.01) out.push({ start: Math.max(from, g0), end: g1, why: `${why}The beginning of the paragraph ${g1.toFixed(2)} → ${from.toFixed(2)} s source` });
    }
  }
  const seen = new Set();
  return out.map((r) => ({ start: +r.start.toFixed(3), end: +r.end.toFixed(3), why: r.why }))
    .filter((r) => { const k = `${r.start}-${r.end}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/* * The secondary intervals [a,b] → the source intervals (in keep); the edge falls between letters and releases the entire letter. */
export function outputCutToSource(keep, a, b, words) {
  const res = [];
  let acc = hookDur(keep); // keep has .hook (timelineOf): the second of the release of keep starts after the hook
  for (const k of keep) {
    const d = k.end - k.start;
    const lo = Math.max(a, acc); const hi = Math.min(b, acc + d);
    if (hi > lo) res.push({ start: k.start + (lo - acc), end: k.start + (hi - acc) });
    acc += d;
  }
  for (const c of res) {
    for (const w of words) {
      if (w.s < c.start && w.e > c.start) c.start = Math.max(0, w.s - 0.02);
      if (w.s < c.end && w.e > c.end) c.end = w.e + 0.02;
    }
  }
  return res;
}

/* * Except for the source gaps from EDL (keep), the subtitle/zoom/sfx filter falls into the omission. */
export function applyExtraCuts(edl, cuts) {
  if (!cuts?.length) return edl;
  let keep = edl.keep.map((k) => ({ ...k }));
  for (const c of cuts) {
    const next = [];
    for (const k of keep) {
      if (c.end <= k.start || c.start >= k.end) { next.push(k); continue; }
      if (c.start > k.start) next.push({ start: k.start, end: +c.start.toFixed(3) });
      if (c.end < k.end) next.push({ start: +c.end.toFixed(3), end: k.end });
    }
    keep = next.filter((k) => k.end - k.start >= 1 / 30);
  }
  const inK = (t) => keep.some((k) => t >= k.start - 1e-6 && t <= k.end + 1e-6);
  const words = edl.captions.words.filter((w) => inK((w.start + w.end) / 2));
  const ids = new Set(words.map((w) => w.i));
  return {
    ...edl, keep,
    removed: [...edl.removed, ...cuts.map((c) => ({ start: +c.start.toFixed(3), end: +c.end.toFixed(3), reason: 'by-hand', words: '' }))].sort((x, y) => x.start - y.start),
    zooms: edl.zooms.filter((z) => inK(z.at)),
    sfx: edl.sfx.filter((x) => inK(x.at)),
    captions: { ...edl.captions, words, highlights: edl.captions.highlights.filter((i) => ids.has(i)) },
  };
}

/* * Set the type of modification that is allowed (close to safe range). */
export function applyOverrides(style, ov = {}) {
  const { guide, hesitations, sfxNames, ...rest } = style;
  const st = { ...JSON.parse(JSON.stringify(rest)), guide, hesitations, sfxNames };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v)));
  if (ov.zoomScale != null) st.zoom.scale = clamp(ov.zoomScale, 1, 1.6);
  if (ov.zoomMinGap != null) st.zoom.minGap = clamp(ov.zoomMinGap, 0.8, 60);
  if (ov.captionsMaxWords != null) st.captions.maxWords = Math.round(clamp(ov.captionsMaxWords, 1, 8));
  if (ov.musicGainDb != null) st.music.gainDb = clamp(ov.musicGainDb, -40, 0);
  if (ov.pause != null) st.pause = clamp(ov.pause, 0.15, 3);
  if (ov.sfxOff) { st.sfx.onZoom = null; st.sfx.max = 0; }
  return st;
}

function reviseText(words, keep) {
  // transcription with a secondary symbol BEST for the retained word; the unmarked letter
  const lines = []; let line = [];
  const flush = () => { if (line.length) { lines.push(line.join(' ')); line = []; } };
  for (const w of words) {
    const to = toOutput(keep, (w.s + w.e) / 2);
    if (!line.length) line.push(to === null ? '(missing)' : `(${to.toFixed(1)}s)`);
    line.push(`[${w.i}]${w.w}${to === null ? '✗' : ''}`);
    if (/[.?!]$/.test(w.w) || line.length > 16) flush();
  }
  flush();
  return lines.join('\n');
}

export function buildRevisePrompt({ words, edl, proposal, style, overrides, instruction, names, errors, previous }) {
  const outDur = outputDuration(timelineOf(edl));
  return `You're the video editor for a short Vietnamese video ${outDur.toFixed(1)} the user wants to edit:
"${instruction}"

It only returns ONE JSON block, which is the second of the next image.

# Copy ([i] = number of letters; the beginning of the line is the current secondary marker;  is omitted)
${reviseText(words, timelineOf(edl))}

# The present proposition
${JSON.stringify({ drop: proposal.drop, highlights: proposal.highlights, zooms: proposal.zooms, sfx: proposal.sfx, fixes: proposal.fixes, ...(proposal.hook ? { hook: proposal.hook } : {}), ...(proposal.quote ? { quote: proposal.quote } : {}), ...(proposal.hookText ? { hookText: proposal.hookText } : {}) })}

# Adjusting to the current style${style.name})
${JSON.stringify({ zoomScale: style.zoom.scale, zoomMinGap: style.zoom.minGap, captionsMaxWords: style.captions.maxWords, musicGainDb: style.music.gainDb, pause: style.pause, ...overrides })}

# The name's right
${namesText(names)}

# The format returns
{
  "proposal": { "drop": [...], "highlights": [...], "zooms": [...], "sfx": [...], "fixes": [...] },
  "cut_output": [{"start": <seconds in the current cut>, "end": <seconds>}],
  "style": { "zoomScale"?: 1-1.6, "zoomMinGap"?: seconds, "captionsMaxWords"?: 1-8, "musicGainDb"?: -40-0, "pause"?: seconds , "sfxOff"?: true },
  "notes": "<1 line: what changed>"
}
The rules:
- "proposal" is the DECLARED version after correction (rules like when constructing: drop by index, "filler" for buffer, correct with fixes).
- Request in time ("left the first 3 seconds", "left 12s-15s") → "cut_output" in current second.
- "zoom down" → zoom down and/or zoom up MinGap; "zoom stronger" → zooms up. Only include the "style" knob that actually changes.
- Nothing but the user's word.
${errors ? `\n# The first time, the next\nJSON the last time:\n${previous}\nThe error:\n${errors.map((e) => '- ' + e).join('\n')}\n` : ''}`;
}

/* * LLM read correction → {proposal, cutsOut, overrides, notes} */
export async function proposeRevision({ words, edl, proposal, style, overrides = {}, instruction, names, log = console.log, exclude = null }) {
  let text = ''; let prev = null; let cost = 0;
  const outDur = outputDuration(timelineOf(edl));
  for (let round = 1; round <= 2; round++) {
    const prompt = buildRevisePrompt({ words, edl, proposal, style, overrides, instruction, names, errors: prev?.errors, previous: prev ? text.slice(0, 6000) : '' });
    let errors = []; let out = null;
    try {
      const r = await callClaude(prompt, { log });
      text = r.text; cost += r.costUSD || 0;
      const j = parseProposal(text);
      // quotation · quotation: the correction does not mention it, so keep it as is
      const keepExtra = Object.fromEntries(['hook', 'quote', 'hookText'].filter((k) => proposal[k] != null).map((k) => [k, proposal[k]]));
      const checked = checkProposal({ ...keepExtra, ...(j.proposal || proposal) }, words, style, exclude);
      errors = checked.errors;
      const cuts = Array.isArray(j.cut_output) ? j.cut_output : [];
      for (const c of cuts) {
        if (!(Number.isFinite(c?.start) && Number.isFinite(c?.end) && c.start >= 0 && c.end > c.start && c.start < outDur)) {
          errors.push(`cut_output ${JSON.stringify(c)} not valid (0 -${outDur.toFixed(1)} s, start < end)`);
        }
      }
      const ov = {};
      for (const k of ['zoomScale', 'zoomMinGap', 'captionsMaxWords', 'musicGainDb', 'pause']) {
        if (j.style?.[k] == null) continue;
        if (!Number.isFinite(Number(j.style[k]))) errors.push(`style.${k} it's not a number`); else ov[k] = Number(j.style[k]);
      }
      if (j.style?.sfxOff) ov.sfxOff = true;
      out = {
        proposal: { ...checked.clean, notes: String(j.notes || '') },
        cutsOut: cuts.map((c) => ({ start: c.start, end: Math.min(c.end, outDur) })),
        overrides: { ...overrides, ...ov }, notes: String(j.notes || ''), costUSD: cost, rounds: round,
      };
    } catch (e) { errors = [`I can't read the JSON: ${e.message}`]; }
    if (!errors.length) return out;
    log(`LLM repair circle ${round}: ${errors.slice(0, 3).join('; ')}`);
    prev = { errors };
  }
  throw new Error('LLM doesn\'t understand the correction after two rounds: ' + prev.errors.slice(0, 3).join('; '));
}
