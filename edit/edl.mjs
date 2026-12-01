// ReelFactory Edit EDL (Figure 1): a JSON file describing the complete build from a source video.
// - All timestamps are the actual time, not the original seconds.
// Telephone video (VFR, rotated, HEVC, HDR) is pre-standardised as a 30 fps CFR proxy with the same time axis
// (proxy t = source PTS − start_time), so the mark in EDL can be read directly on the proxy.
// - Output: snap image at 30 fps, snap sound at 48 kHz; original sound through all cuts, 20 ms crossfade connection.
// The truth source of the schema is zod here; `node edit/edl.mjs --schema` ghi ra edl.schema.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import { graphicsErrors } from './graphics.mjs';
import { RATIO_IDS, DEFAULT_RATIO, normRatio, dimsOf, safeArea, isLandscape } from '../engine/ratio.mjs';

export const EDL_VERSION = 1;
export const REMOVE_REASONS = ['pause', 'filler', 'retake', 'false-start', 'aside', 'edge', 'by-hand', 'trim'];

// So the first thing that I want to do is to get this out of my system
// Each edit has a ratio (edl.output.ratio: 9:16 · 16:9 · 4:3 · 3:4)
// graph, check) read frame of current run: withFrame(edl | ratio, fn) set the frame for fn and all awaits inside
// (AsyncLocalStorage, two other edits run at a different rate).
const FRAME = new AsyncLocalStorage();
const frames = Object.fromEntries(RATIO_IDS.map((r) => [r, Object.freeze({ ratio: r, ...dimsOf(r), safe: Object.freeze(safeArea(r)), landscape: isLandscape(r) })]));
/* * The frame you're using is: {ratio, width, height, safe, landscape} */
export const frameNow = () => FRAME.getStore() || frames[DEFAULT_RATIO];
/* * edl | {output} | '16:9' | null → frame. */
export function frameOf(x) {
  const r = typeof x === 'string' ? x : x?.output?.ratio || x?.ratio || (x?.output ? ratioFromDims(x.output) : null);
  return frames[normRatio(r || DEFAULT_RATIO)];
}
const ratioFromDims = (o) => RATIO_IDS.find((r) => frames[r].width === o.width && frames[r].height === o.height) || DEFAULT_RATIO;
/* * Run fn in the frame of edl/ratio (fn can be synchronous or async; returns the correct value of fn). */
export const withFrame = (x, fn) => FRAME.run(frameOf(x), fn);
export const OUT = {
  get ratio() { return frameNow().ratio; },
  get width() { return frameNow().width; },
  get height() { return frameNow().height; },
  fps: 30, audioRate: 48000, lufs: -14,
};
/* * Safe area (part of frame): 9:16 reels/shorts/TikTok button (120..960 px, 10..80%); other frames are evenly spaced (engine/ratio.mjs). */
export const SAFE = {
  get x0() { return frameNow().safe.x0; }, get x1() { return frameNow().safe.x1; },
  get y0() { return frameNow().safe.y0; }, get y1() { return frameNow().safe.y1; },
};
/* *
 * Subtitle center (height part) of a type (LOOKS.cy, written for 9:16) on the frame being used: subtitle bottom (cy ≥ 0.62)
 * down near the bottom of the safety zone (horizontal frame/3:4 no push button at bottom), sub-frame holding close to center.
 */
export function frameCy(cy, f = frameNow()) {
  if (f.ratio === '9:16' || !Number.isFinite(cy)) return cy;
  if (cy >= 0.62) return +Math.min(f.safe.y1 - 0.06, (f.landscape ? 0.80 : 0.78) + (cy - 0.70) * 0.5).toFixed(3);
  return +(0.5 + (cy - 0.5) * (f.landscape ? 0.8 : 0.9)).toFixed(3);
}
/* * Maximum fire of sub-block (part height): 9:16 = bottom of safe zone (note of app depressed below); other frame 97%. */
export const captionFloor = (f = frameNow()) => (f.ratio === '9:16' ? f.safe.y1 : 0.97);

const sec = z.number().finite().min(0);
const span = z.object({ start: sec, end: sec }).strict();

// information graphics layer (edit/graphics.mjs). The milestone is the source second; data.at and at of each line/column/point are also the source seconds.
const item = z.object({ at: sec }).passthrough();
export const GraphicSchema = z.object({
  id: z.string(),
  type: z.enum(['counter', 'bar_chart', 'compare', 'spec_table', 'checklist', 'price_tag', 'sticker', 'line_chart', 'title_card']),
  start: sec, end: sec,
  estimate: z.boolean().describe('there are numbers that are derived, not directly → graphs that say "geometry"'),
  data: z.object({ at: sec, items: z.array(item).optional(), points: z.array(item).optional(), rows: z.array(item).optional() }).passthrough(),
  box: z.object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive(), scale: z.number().min(0.3).max(1) }).strict().nullable()
    .describe('position in the original frame (px), has been skipped'),
  face: z.array(z.number()).length(4).nullable().describe('frame the original face at present (+ edge, push calculated), to check for overlapping'),
  squeeze: z.object({ scale: z.number().min(0.5).max(1), anchorY: z.number().min(0).max(1920) }).strict().nullable().default(null)
    .describe('the frame is round (center, anchorY) while the graphic appears, near-face, not enough space above'),
}).strict();

export const EdlSchema = z.object({
  version: z.literal(EDL_VERSION),
  id: z.string().min(1),
  createdAt: z.string(),
  style: z.string().min(1).describe('id of the edit-styles tag<id>.md)'),
  source: z.object({
    file: z.string(), sha256: z.string().regex(/^[0-9a-f]{64}$/), size: z.number().int().nonnegative(),
    duration: sec, startTime: z.number().describe('start_time of the source, has been unless proxy'),
    fps: z.number().positive().describe('avg_frame_rate'), vfr: z.boolean(),
    rotation: z.number().describe('the rotation in metadata, pressed on the proxy'),
    width: z.number().int().positive().describe('horizontal when displayed (after rotation)'), height: z.number().int().positive(),
    codec: z.string(), hdr: z.boolean(), hasAudio: z.boolean(),
  }).strict(),
  proxy: z.object({
    file: z.string(), width: z.number().int().positive(), height: z.number().int().positive(),
    fps: z.literal(30), audioRate: z.literal(48000),
  }).strict(),
  output: z.object({
    ratio: z.enum(RATIO_IDS).default(DEFAULT_RATIO).describe('the frame ratio is 9:16 = 1080 x 1920, 16:9 = 1920 x 1080, 4:3 = 1440 x 1080, 3:4 = 1080 x 1440'),
    width: z.number().int().positive(), height: z.number().int().positive(), fps: z.literal(OUT.fps),
    audioRate: z.literal(OUT.audioRate), lufs: z.number().min(-30).max(-8),
  }).strict(),
  keep: z.array(span).min(1).describe('the source segments are kept, in order, not overlapping'),
  removed: z.array(span.extend({ reason: z.enum(REMOVE_REASONS), words: z.string().default('') }).strict())
    .describe('the missing section, for people to look at and put back'),
  reframe: z.object({ mode: z.enum(['face', 'center', 'fill', 'none']) }).strict(),
  zooms: z.array(z.object({
    at: sec.describe('the source seconds when the zoom touches'), dur: z.number().min(0.2).max(8),
    scale: z.number().min(1).max(1.6), kind: z.enum(['punch', 'push']),
    word: z.number().int().nonnegative().optional(),
  }).strict()),
  captions: z.object({
    style: z.string(), renderer: z.enum(['hyperframes', 'pil']),
    maxWords: z.number().int().min(1).max(8), position: z.enum(['lower', 'middle']),
    words: z.array(z.object({ i: z.number().int().nonnegative(), w: z.string().min(1), start: sec, end: sec }).strict()),
    highlights: z.array(z.number().int().nonnegative()).describe('the i-index of the keyword'),
    hiOff: z.boolean().default(false).describe('turn off all keywords'),
    off: z.boolean().default(false).describe('does not subtitle (reel input: the word is already in the scene); still keeps the word to play back'),
    lines: z.array(z.object({
      start: sec, end: sec,
      words: z.array(z.object({ w: z.string().min(1).max(80), o: sec, hi: z.boolean() }).strict()).min(1).max(40),
    }).strict()).max(600).optional()
      .describe('sub-line correction by hand, REPLACE (instead of automatic group; o: second output of each letter for karaoke)'),
  }).strict(),
  sfx: z.array(z.object({ at: sec, name: z.string(), gainDb: z.number().min(-30).max(6) }).strict()),
  music: z.object({
    file: z.string(), gainDb: z.number().min(-40).max(0), duckDb: z.number().min(0).max(30).describe('0: not lowering the music when talking'), fadeOut: z.number().min(0).max(10),
    start: z.number().min(0).max(600).default(0).describe('the second of the song playing at the top of the release'),
  }).strict().nullable(),
  graphics: z.array(GraphicSchema).default([]).describe('chart drawing (Tong-tin-do style)'),
  hook: z.object({
    start: sec, end: sec,
    repeat: z.boolean().describe('true: the hook is still in its original position; false: it has been removed from keep'),
    flash: z.boolean().describe('white flash 2 frames at hook → clip'),
    sfx: z.object({ name: z.string(), at: sec.describe('power seconds (in hook range)'), gainDb: z.number().min(-30).max(6) }).strict().nullable(),
  }).strict().nullable().default(null)
    .describe('hook pulls up to the head: output = [hook] + keep[]; all output patterns of keep move further (end − start)'),
  hookText: z.object({ text: z.string().min(1).max(40), until: z.number().min(0.5).max(5) }).strict().nullable().default(null)
    .describe('the keyword is 0 → until second of output (keyword in *...*)'),
  quote: z.object({
    start: sec, end: sec, dimTo: z.number().min(0.1).max(1), blurPx: z.number().min(0).max(30), dimIn: z.number().min(0.1).max(3),
  }).strict().nullable().default(null).describe('loud quotes in the middle of frame (source); dark + dim video at that time'),
  audio: z.object({
    crossfadeMs: z.number().min(5).max(80), keepSourceAudio: z.literal(true),
    voiceGainDb: z.number().min(-12).max(12).default(0).describe('raise/lower the original pitch relative to music (the original is still standard at −14 LUFS)'),
    sfxOff: z.boolean().default(false).describe('turn off all noise (keep sfx list)'),
  }).strict(),
  notes: z.string().optional(),
}).strict();

// ---- time mapping of the source → output
// Sub-functions received `keep` (hold segment) There is a hook (edl.hook) that transmits timelineOf(edl): with the keep array, attached
// hook, output = [hook] + keep, every shape of keep moves further hookDur
// hook (repeat) takes place in keep; the only shape in hook (Repeat: false) is about 0 ... hookDur.
export const hookDur = (keep) => (keep?.hook ? keep.hook.end - keep.hook.start : 0);
/* * The keep array of EDL (copy) carries .hook so that mapping functions know the hook at the beginning of the output. */
export function timelineOf(edl) {
  const k = edl.keep.map((x) => ({ start: x.start, end: x.end }));
  if (edl.hook) Object.defineProperty(k, 'hook', { value: { ...edl.hook }, enumerable: false });
  return k;
}
const inHook = (keep, t) => !!keep?.hook && t >= keep.hook.start - 1e-9 && t <= keep.hook.end + 1e-9;
export function outputDuration(keep) { return hookDur(keep) + keep.reduce((s, k) => s + (k.end - k.start), 0); }
/* * Source → output second; null if it falls into the omitted section. */
export function toOutput(keep, t) {
  let acc = hookDur(keep);
  for (const k of keep) {
    if (t < k.start - 1e-9) break;
    if (t <= k.end + 1e-9) return acc + (t - k.start);
    acc += k.end - k.start;
  }
  return inHook(keep, t) ? t - keep.hook.start : null;
}
/* * Like toOutput but the shaft falls into the discarded section then moves to the nearest holding edge. */
export function toOutputNearest(keep, t) {
  const got = toOutput(keep, t);
  if (got !== null) return got;
  let best = 0; let bd = Infinity; let acc = hookDur(keep);
  for (const k of keep) {
    for (const [src, o] of [[k.start, acc], [k.end, acc + k.end - k.start]]) {
      if (Math.abs(src - t) < bd) { bd = Math.abs(src - t); best = o; }
    }
    acc += k.end - k.start;
  }
  return best;
}
export const inKeep = (keep, t) => keep.some((k) => t >= k.start - 1e-6 && t <= k.end + 1e-6) || inHook(keep, t);

/* *
 * EDL score: schema + time rule. Returns {ok, errors:[{code, path, msg}], edl}.
 * opts.sfxNames: the name of the valid sfx file; opts.checkFiles: check if the source/music file is real.
 */
export function validateEdl(input, opts = {}) {
  let f;
  try { f = frameOf(input); } catch { f = null; } // unusual scale: schema error reporting
  return f ? FRAME.run(f, () => validateIn(input, opts)) : validateIn(input, opts);
}
function validateIn(input, { sfxNames, checkFiles = true } = {}) {
  const errors = [];
  const add = (code, p, msg) => errors.push({ code, path: p, msg });
  const parsed = EdlSchema.safeParse(input);
  if (!parsed.success) {
    for (const i of parsed.error.issues) add('schema', i.path.join('.'), i.message);
    return { ok: false, errors };
  }
  const e = parsed.data;
  const want = dimsOf(e.output.ratio);
  if (e.output.width !== want.width || e.output.height !== want.height) add('output', 'output', `frame ${e.output.width}×${e.output.height} it's not in scale ${e.output.ratio} (${want.width}×${want.height})`);
  const dur = e.source.duration;
  const tl = timelineOf(e);
  const frame = 1 / e.output.fps;
  e.keep.forEach((k, i) => {
    if (k.end - k.start < frame) add('keep-short', `keep.${i}`, `holding section ${k.start}–${k.end} shorter than one frame`);
    if (k.end > dur + 0.05) add('keep-out', `keep.${i}`, `the holding section exceeds the source length (${dur.toFixed(2)} s)`);
    if (i && k.start < e.keep[i - 1].end - 1e-6) add('keep-overlap', `keep.${i}`, `the sequence of succession/opposite sequence to the previous one`);
  });
  if (e.hook) {
    const h = e.hook; const hd = h.end - h.start;
    if (hd < 0.3 || hd > 6) add('hook-len', 'hook', `the long hook ${hd.toFixed(2)} s (needs 0.3-6 s)`);
    if (h.end > dur + 0.05) add('hook-out', 'hook', 'the hook exceeds the source length');
    if (h.sfx && (h.sfx.at < h.start - 1e-6 || h.sfx.at > h.end + 1e-6)) add('hook-sfx', 'hook.sfx', 'the sound of the hook is outside the hook');
    if (h.sfx && sfxNames && !sfxNames.includes(h.sfx.name)) add('sfx-name', 'hook.sfx', `there's no sound"${h.sfx.name}"`);
    if (!h.repeat && e.keep.some((k) => k.start < h.end - 1e-3 && k.end > h.start + 1e-3)) add('hook-overlap', 'hook', 'the repeat: false hook is still in the keep');
  }
  if (e.quote) {
    if (e.quote.end <= e.quote.start) add('quote', 'quote', 'the quote ends before it begins');
    else if (!inKeep(tl, e.quote.start) || !inKeep(tl, e.quote.end)) add('quote-cut', 'quote', 'the quotation falls into the omitted paragraph');
  }
  const outDur = outputDuration(tl);
  if (outDur < 1) add('too-short', 'keep', `only ${outDur.toFixed(2)} s`);
  e.zooms.forEach((zm, i) => {
    if (!inKeep(tl, zm.at)) add('zoom-cut', `zooms.${i}`, `zoom in ${zm.at} s falls into the omitted section`);
    if (i && zm.at < e.zooms[i - 1].at) add('zoom-order', `zooms.${i}`, 'zoom in the right order');
  });
  const ids = new Set();
  e.captions.words.forEach((w, i) => {
    if (w.end < w.start) add('word-time', `captions.words.${i}`, `the letter "${w.w}"finished before it began`);
    if (!inKeep(tl, (w.start + w.end) / 2)) add('word-cut', `captions.words.${i}`, `the letter "${w.w}"in the ${w.start} s is in the omitted section`);
    if (i && w.start < e.captions.words[i - 1].start - 1e-6) add('word-order', `captions.words.${i}`, 'letters in chronological order');
    ids.add(w.i);
  });
  (e.captions.lines || []).forEach((l, i) => {
    if (l.end - l.start < 0.05) add('line-time', `captions.lines.${i}`, 'subtitles end before they begin');
    if (l.start > outDur + 0.05) add('line-out', `captions.lines.${i}`, `subtitles in ${l.start} s, after the end of the output (${outDur.toFixed(2)} s)`);
    if (i && l.start < e.captions.lines[i - 1].end - 1e-6) add('line-overlap', `captions.lines.${i}`, 'subtitles override the first line');
  });
  e.captions.highlights.forEach((h, i) => { if (!ids.has(h)) add('highlight', `captions.highlights.${i}`, `the keyword ${h} not in the subtitle`); });
  e.sfx.forEach((s, i) => {
    if (sfxNames && !sfxNames.includes(s.name)) add('sfx-name', `sfx.${i}`, `there's no sound"${s.name}"`);
    if (!inKeep(tl, s.at)) add('sfx-cut', `sfx.${i}`, `the voice"${s.name}"in the ${s.at} s falls into the omitted section`);
  });
  for (const g of graphicsErrors(e)) errors.push(g);
  if (checkFiles) {
    if (!fs.existsSync(e.proxy.file)) add('file', 'proxy.file', `I can't see the proxy ${e.proxy.file}`);
    if (e.music && !fs.existsSync(e.music.file)) add('file', 'music.file', `I can't see the music file ${e.music.file}`);
  }
  return { ok: errors.length === 0, errors, edl: e };
}

export function writeJsonSchema(file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'edl.schema.json')) {
  const schema = z.toJSONSchema(EdlSchema, { target: 'draft-2020-12', io: 'input' });
  schema.$id = 'https://5aitec.com/schema/edl-v1.json';
  schema.title = 'ReelFactory Edit EDL v1';
  schema.description = 'All timeframes are seconds of the source (excluding start_time).';
  fs.writeFileSync(file, JSON.stringify(schema, null, 2) + '\n');
  return file;
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  if (a[0] === '--schema') console.log(writeJsonSchema());
  else if (a[0]) {
    const r = validateEdl(JSON.parse(fs.readFileSync(a[0], 'utf8')));
    console.log(r.ok ? 'EDL is valid' : r.errors.map((x) => `${x.code} ${x.path}: ${x.msg}`).join('\n'));
    process.exit(r.ok ? 0 : 1);
  } else console.log('node edit/edl.mjs --schema | <edl.json>');
}
