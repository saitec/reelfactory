// Voice reading. Vietnamese: VieNeu (run on the machine, default) → edge-tts (defence, need network).
// English: Kokoro-82M (run on machine) → edge-tts English (defense).
// Each 48 kHz mono 1 WAV output has been silenced and the RMS is set to −16 dBFS; there is a cache of content.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { run } from '../lib.mjs';
import { readWav, writeWav, normalizeRms, SR } from './dsp.mjs';
import { isCloneVoice, cloneRef } from './voice-store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_VOICE = 'Hải Đăng';
export const DEFAULT_VOICE_EN = 'af_heart';
const PY = process.env.REELFACTORY_PYTHON || 'python';

/* * Kokoro voice: a/b is for US/UK, f/m is for female/male (af_heart, bm_george...). */
export const isKokoroVoice = (v) => /^[ab][fm]_[a-z]+$/.test(String(v));
/* * The language of a vowel: Kokoro and edge en-* → 'en', remaining 'vi'. */
export function voiceLang(v) {
  const s = String(v || '').replace(/^edge:/, '');
  return isKokoroVoice(s) || /^en-[A-Z]{2}-/.test(s) ? 'en' : 'vi';
}
// The Vietnamese prefix has (not counting a/e/i... because Spanish/French also have).
const VI_CHARS = /[ăâđêôơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệỉĩịọỏõốồổỗộớờởỡợụủũứừửữựỳỵỷỹ]/i;
/* * Guess the language of the content: there is a Vietnamese sign → 'vi', otherwise 'en' */
export function detectLang(text) {
  const s = String(text || '');
  if (VI_CHARS.test(s)) return 'vi';
  return /[a-z]{2}/i.test(s) ? 'en' : 'vi';
}

// How to read TTS; the text on screen stays the same. "Lumphin" is the only way to whisper it sounds right "Lumfin" (tried 7 ways).
const SAY = [
  // founder key 28/11: ReelFactory = "Lum Riu", Lumtek = "Lulk", the creature LUM = "Lun"
  [/\breels\.lumtek\.net\b/gi, 'the point of light'],
  [/\breelfactory\b/gi, 'Lum Riu'],
  [/\blumtek\b/gi, 'Lum Tếch'],
  [/\blumfin\.net\b/gi, 'Lum fin with dots'],
  [/\blumfin\b/gi, 'Lum phin'],
  [/\blumi\b/gi, 'Lu mi'],
  [/&/g, ' and '],
  [/(\d+(?:[.,]\d+)?)\s*%/g, '$1 percent'],
];

// English: number, %, $, year
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
function under1000(n) {
  const h = Math.floor(n / 100), r = n % 100, out = [];
  if (h) out.push(ONES[h], 'hundred');
  if (r) out.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : ''));
  return out.join(' ');
}
/* * An integer ≥ 0 → English letter (to the trillionth). */
export function intToEnglish(n) {
  n = Math.floor(Math.abs(n));
  if (n < 20) return ONES[n];
  const out = [];
  for (const [v, w] of SCALES) if (n >= v) { out.push(under1000(Math.floor(n / v)), w); n %= v; }
  if (n) out.push(under1000(n));
  return out.join(' ');
}
/* * "3.5" → "three point five"; "1,200" → "one thousand two hundred". */
function numToEnglish(str) {
  const [i, d] = String(str).replace(/,/g, '').split('.');
  const w = intToEnglish(Number(i || 0));
  return d ? `${w} point ${[...d].map((c) => ONES[+c]).join(' ')}` : w;
}
/* * The year 1100-2099 English style: 1999 → nineteen ninety-nine, 2005 → two thousand five, 2024 → twenty twenty-four. */
function yearToEnglish(y) {
  const hi = Math.floor(y / 100), lo = y % 100;
  if (y >= 2000 && y < 2010) return intToEnglish(y);
  if (lo === 0) return `${intToEnglish(hi)} hundred`;
  return `${intToEnglish(hi)} ${lo < 10 ? 'oh ' + ONES[lo] : intToEnglish(lo)}`;
}
const MULT = { k: 'thousand', K: 'thousand', m: 'million', M: 'million', b: 'billion', B: 'billion', bn: 'billion', tn: 'trillion' };
const ORD = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
function ordinal(n) {
  const w = intToEnglish(n), parts = w.split(/([ -])/), last = parts.pop();
  const o = ORD[last] || (last.endsWith('y') ? last.slice(0, -1) + 'ieth' : last + 'th');
  return parts.join('') + o;
}
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const SAY_EN = [
  [/&/g, ' and '],
  [/\+/g, ' plus '],
  // $1.5M, $20k, $5, $4.99
  [new RegExp(String.raw`\$\s?(${NUM})(?:\s?(bn|tn|[kKmMbB]|thousand|million|billion|trillion)\b)?`, 'g'), (_, n, m) => {
    if (m) return `${numToEnglish(n)} ${MULT[m] || m} dollars`;
    const [i, c] = n.replace(/,/g, '').split('.');
    const d = `${intToEnglish(+i)} ${+i === 1 ? 'dollar' : 'dollars'}`;
    return c && +c ? `${d} and ${intToEnglish(+c.padEnd(2, '0').slice(0, 2))} cents` : d;
  }],
  [new RegExp(String.raw`(${NUM})\s?%`, 'g'), (_, n) => `${numToEnglish(n)} percent`],
  [/\b(\d+)(st|nd|rd|th)\b/gi, (_, n) => ordinal(+n)],
  [/\b(1[1-9]\d0|20\d0)s\b/g, (_, y) => yearToEnglish(+y).replace(/y$/, 'ies').replace(/(hundred|thousand)$/, '$1s')], // the 1990s
  [/\b(\d{2})s\b/g, (_, n) => (+n % 10 ? `${intToEnglish(+n)}s` : intToEnglish(+n).replace(/y$/, 'ies'))], // the 90s
  [/\b(1[1-9]\d\d|20\d\d)\b(?![.,]\d)/g, (_, y) => yearToEnglish(+y)],
  [new RegExp(String.raw`\b(${NUM})\s?(bn|tn|[kKmMbB])\b`, 'g'), (_, n, m) => `${numToEnglish(n)} ${MULT[m]}`],
  [new RegExp(String.raw`(${NUM})`, 'g'), (_, n) => numToEnglish(n)],
];
/* * Letters on screen → letters entered into TTS. lang 'en' reads number/%, $, five in English; 'vi' keeps reading Vietnamese. */
export function toSpeech(text, lang = 'vi') {
  let s = String(text);
  for (const [re, rep] of lang === 'en' ? SAY_EN : SAY) s = s.replace(re, rep);
  return s.replace(/[*_#]/g, '').replace(/\s+/g, ' ').trim();
}

/* * The corresponding edge-tts sound in case of emergency */
const EDGE = { female: 'vi-VN-HoaiMyNeural', male: 'vi-VN-NamMinhNeural' };
// Kokoro → edge-tts with regional + gender accent: a/b = US/UK, f/m = female/male.
const EDGE_EN = { af: 'en-US-AvaMultilingualNeural', am: 'en-US-AndrewNeural', bf: 'en-GB-SoniaNeural', bm: 'en-GB-RyanNeural' };
// Available female voices by VieNeu v3 Turbo (also male): Truc Ly, Mai Anh, Thuy Dung, Ngọc Huyền, Ngọc Trân,
// The name of the country is also used as a nickname for the state of Vietnam.
const FEMALE = /trúc ly|mai anh|thùy dung|ngọc|đoan|mỹ duyên|quỳnh anh|kim thanh/i;
/* * The name edge-tts is used as a reserve for any accent */
export function edgeVoiceFor(voice) {
  const v = String(voice || '');
  if (/^[a-z]{2}-[A-Z]{2}-\w+Neural$/.test(v)) return v;
  if (isKokoroVoice(v)) return EDGE_EN[v.slice(0, 2)];
  return FEMALE.test(v) ? EDGE.female : EDGE.male;
}

async function toWav48(src, dst) {
  const r = await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', dst]);
  if (r.code !== 0) throw new Error('ffmpeg changed voice to WAV error: ' + r.out.slice(-300));
}
/* * Cutting head/tail (amplitude −40 dBFS, barely 30 ms) and RMS normalization. */
function trimNormalize(file) {
  const { chans } = readWav(file), x = chans[0], th = 0.01, pad = Math.round(0.03 * SR);
  let a = 0, b = x.length - 1;
  while (a < x.length && Math.abs(x[a]) < th) a++;
  while (b > a && Math.abs(x[b]) < th) b--;
  const y = x.slice(Math.max(0, a - pad), Math.min(x.length, b + pad));
  normalizeRms([y], -16, -1);
  writeWav(file, [y]);
  return y.length / SR;
}

/* *
 * lines: [{t, text, say?}] → [{t. text, file, dur}]. workDir contains the voice cache-<hash>.wav.
 * engine: 'vieneu' | 'kokoro' | The VieNeu/Kokoro error automatically switches edges,
 * unless fallback = false (then throw). voice "vc-"... = human voice (VieNeu reads by ref.wav · ref.npz).
 */
// Only one TTS turn at a time: line up in progress.
let ttsChain = Promise.resolve();
export function synthVoice(...args) {
  const p = ttsChain.then(() => synthVoiceNow(...args));
  ttsChain = p.catch(() => {});
  return p;
}
async function synthVoiceNow(lines, workDir, { engine = 'vieneu', voice = DEFAULT_VOICE, log = console.log, fallback = true } = {}) {
  fs.mkdirSync(workDir, { recursive: true });
  if (engine === 'vieneu' && isKokoroVoice(voice)) engine = 'kokoro';
  // human voice: obvious error if deleted; cache by whole sample (refHash)
  const clone = engine === 'vieneu' && isCloneVoice(voice) ? cloneRef(voice) : null;
  if (isCloneVoice(voice) && engine === 'edge') log(`WARNING: the machine does not have VieNeu, human voice"${voice}"reads temporarily with edge-tts`);
  const lang = voiceLang(voice);
  const items = lines.map((l) => {
    const spoken = toSpeech(l.say || l.text, lang);
    const h = crypto.createHash('sha1').update(`${engine}|${voice}${clone ? '|' + clone.stamp : ''}|${spoken}`).digest('hex').slice(0, 12);
    return { ...l, spoken, file: path.join(workDir, `voice-${h}.wav`) };
  });
  const todo = items.filter((it) => !fs.existsSync(it.file));
  const LOCAL = { vieneu: ['VieNeu', 'tts_vieneu.py'], kokoro: ['Kokoro', 'tts_kokoro.py'] }[engine];
  if (todo.length && LOCAL) {
    const [label, script] = LOCAL;
    const raw = todo.map((it) => ({ text: it.spoken, voice: clone ? null : voice, out: it.file.replace(/\.wav$/, '.raw.wav'),
      ...(clone ? { clone: { wav: clone.wav, npz: clone.npz, text: clone.text } } : {}) }));
    const jf = path.join(workDir, 'tts-jobs.json');
    fs.writeFileSync(jf, JSON.stringify(raw, null, 1));
    log(`the voice: ${label} "${clone ? clone.name + ' (capital ' + voice + ')' : voice}"read ${todo.length} (laden the model for the first time a little long)...`);
    const r = await run(PY, [path.join(HERE, script), jf], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    let miss = 0;
    for (let i = 0; i < todo.length; i++) {
      if (fs.existsSync(raw[i].out)) { await toWav48(raw[i].out, todo[i].file); fs.rmSync(raw[i].out, { force: true }); } else miss++;
    }
    if (r.code !== 0 || miss) {
      const errs = r.out.split(/\r?\n/).filter((l) => l.includes('"ok": false')).slice(-1).map((l) => l.slice(0, 300)).join(' ');
      if (!fallback) throw new Error(`${label} I'm sorry about that${miss ? ` (${miss}/${todo.length} (laughs)` : ''}: ` + (errs || r.out.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 400)));
      log(`A word of caution: ${label} I'm sorry about that${miss ? ` (${miss}/${todo.length} (laughs)` : ''}- Move the edges. ` + (errs || r.out.trim().split(/\r?\n/).pop().slice(0, 300)));
    }
  }
  for (const it of items.filter((x) => !fs.existsSync(x.file))) {
    if (!fallback) throw new Error(`Couldn't make a sound ${engine} cho "${it.spoken}"`);
    const ev = edgeVoiceFor(voice), mp3 = it.file.replace(/\.wav$/, '.mp3');
    log(`I'm not going to do it ${ev}: "${it.spoken}"`);
    const r = await run(PY, ['-m', 'edge_tts', '--voice', ev, '--text', it.spoken, '--write-media', mp3], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    if (r.code !== 0 || !fs.existsSync(mp3)) throw new Error(`It can't produce a reading voice${LOCAL ? LOCAL[0] + ' and ' : ''}edge-tts are all errors): ` + r.out.slice(-300));
    await toWav48(mp3, it.file); fs.rmSync(mp3, { force: true });
  }
  const out = [];
  const meta = path.join(workDir, 'voice-meta.json');
  const cache = fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta, 'utf8')) : {};
  for (const it of items) {
    const key = path.basename(it.file);
    if (!cache[key]) cache[key] = { dur: trimNormalize(it.file), spoken: it.spoken };
    out.push({ t: it.t, text: it.text, spoken: it.spoken, file: it.file, dur: cache[key].dur });
  }
  fs.writeFileSync(meta, JSON.stringify(cache, null, 1));
  return out;
}
