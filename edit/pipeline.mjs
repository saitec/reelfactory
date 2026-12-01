// ReelFactory Edit, a user-created video stream that automatically spins itself with an edit tag.
// 1 load (probe, hash, CFR proxy 30) 2 analyzes (whisper large-v3 in Vietnamese, silence interval, face)
// 3 LLM proposals → EDL code builds → check 4 see grid 16 frames
// 5 one-time background renders (cut + reframe 9:16 + zoom; original sound connected 20 ms) + check of the text
// 6 subheadings: HyperFrames transparent layer (main) or PIL drawing directly (--draft)
// 7 hours: original voice + music down + sfx → −14 LUFS 8 coupled → out.mp4 9 checks (qc-check + size + grid)
// ReviseEdit: LLM edit suggestion/cut by second output/number → rebuild EDL → step 4-9.
// Input: edits/<id>/ (edl.json, preview.jpg, out.mp4, preview-final.jpg, qc.json, result.json, state.json, log.txt,
// every time n corrects out-r<n>.mp4 MI (Windows file key is playing so not overwritten), the original kept,
//          versions/edl-<n>.json = EDL before the nth edition; state.json.out = most recent filename)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { run, runHF } from '../engine/lib.mjs';
import { SFX_NAMES } from '../engine/audio/sfx.mjs';
import { measureLoudness } from '../engine/audio/mix.mjs';
import { ROOT, runReeledit } from './env.mjs';
import { ingest, makeProxy } from './ingest.mjs';
import {
  loadStyle, wordList, propose, compileEdl, parseNames, proposeRevision, applyOverrides, applyExtraCuts, outputCutToSource,
  callClaude, parseProposal, repairCuts, maxSecRequest,
} from './planner.mjs';
import { selectSegments, planGraphics, layoutGraphics, fillUnits, figureList, checkFigures, dropLowFigures } from './graphics.mjs';
import { fmtVi } from './numbers.mjs';
import { validateEdl, toOutputNearest, outputDuration, timelineOf, inKeep, OUT, SAFE, captionFloor, withFrame, frameOf } from './edl.mjs';
import { writeCaptionScene, writeGraphicScene, renderCaptionLayer, captionTop, LAYER, LAYERS, layerInput } from './captions-hf.mjs';
import { buildEditMix } from './audio.mjs';
import { pickEncoder, videoArgs } from './encoder.mjs';
import { applyPatch, applyManual } from './manual.mjs';
import { scriptFixes } from './reel.mjs';

export const EDITS = path.join(ROOT, 'edits');
const wordKey = (w) => w.toLowerCase().normalize('NFC').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
/* * Steps (for UI to draw progress bar). Corrected by the word starting with "LLM set EDL". */
export const STEPS = ['loading', 'analyzed', 'LLM founded EDL', 'let\'s see', 'rendering the background', 'subtitles', 'the voice', 'the combination', 'check it out'];

export function newEditId() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${crypto.randomBytes(2).toString('hex')}`;
}
export const editDir = (id) => path.join(EDITS, id);
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/* * The general framework for a run: log, time step by step, progress report */
function runner(dir, opts) {
  fs.mkdirSync(dir, { recursive: true });
  const logFile = path.join(dir, 'log.txt');
  const log = (s) => { const line = `[${new Date().toISOString().slice(11, 19)}] ${s}`; fs.appendFileSync(logFile, line + '\n'); (opts.log || console.log)(line); };
  const timings = {}; const checks = {}; const warnings = [];
  const progress = (step, pct = 0, note = '') => { try { opts.progress?.({ step, index: STEPS.indexOf(step), total: STEPS.length, pct, note }); } catch { /* Let it go */ } };
  const step = async (name, fn) => {
    const t = Date.now(); log(`— ${name}`); progress(name, 0);
    const r = await fn((pct, note) => progress(name, pct, note));
    const took = +((Date.now() - t) / 1000).toFixed(1);
    timings[name] = +((timings[name] || 0) + took).toFixed(1); log(`  done ${name}: ${took} s`); progress(name, 100); // step back (correct spelling) plus
    return r;
  };
  return { log, timings, checks, warnings, step };
}

/* *
 * New vocabulary. opts: {style, music?, noMusic? (not using the default music of the style), content?, names?, draft?, llm?: 'on'|'off', target?: seconds, id?, log?, progress?
 * target: long source clip → LLM selects the best clips (hook ... end) paired into short ~ second target, then cuts off hesitantly.
 * Paying {ok, id, dir, out, edl, timings, checks, warnings, error?} What is the name of this song?
 */
export function editVideo(video, opts = {}) {
  // frame ratio of the output (9:16 default): every step inside reads OUT/SAFE according to this frame (edl.mjs withFrame)
  return withFrame(opts.ratio || '9:16', () => editVideoIn(video, opts));
}
async function editVideoIn(video, opts) {
  const id = opts.id || newEditId();
  const dir = editDir(id);
  const R = runner(dir, opts);
  const { log, timings, checks, warnings, step } = R;
  const result = { ok: false, id, dir, video: path.resolve(video), style: opts.style, draft: !!opts.draft, timings, checks, warnings };
  try {
    if (!fs.existsSync(video)) throw new Error(`I can't see the video ${video}`);
    if (opts.music && !fs.existsSync(opts.music)) throw new Error(`I can't see the music file ${opts.music}`);
    const style = { ...loadStyle(opts.style || 'sach-gon'), sfxNames: SFX_NAMES };
    const names = parseNames(opts.names);
    log(`edit ${id}: ${path.basename(video)} · frame ${OUT.ratio} (${OUT.width}×${OUT.height}- I'm not sure ${style.id}${opts.draft ? ' / draft (subject PIL)' : ''}${opts.music ? ' / music ' + path.basename(opts.music) : ''}${names.length ? ' / first name: ' + names.join(', ') : ''}`);

    const ing = await step('loading', () => ingest(path.resolve(video), path.join(dir, 'proxy.mov'), { log }));
    fs.writeFileSync(path.join(dir, 'ingest.json'), JSON.stringify(ing, null, 1));
    (checks.encoders ||= {}).proxy = ing.encoder === 'gpu' ? 'h264_nvenc' : 'libx264';

    const analysisFile = path.join(dir, 'analysis.json');
    const an = await step('analyzed', async (pg) => {
      const r = await runReeledit(['analyze', ing.proxy.file, '--out', analysisFile], {
        onProgress: (p) => { log(`  ${p.step}${p.note ? ': ' + p.note : ''}`); pg({ words: 10, quiet: 70, face: 80 }[p.step] ?? 50, p.step); },
      });
      if (!r.ok) throw new Error('the error analysis: ' + r.error);
      checks.whisperDevice = r.result.device || null;
      return { ...r.result, data: JSON.parse(fs.readFileSync(analysisFile, 'utf8')) };
    });
    log(`  ${an.words} letters are positive + ${an.unsure} uncertain words · whisper ${an.seconds.words} s (${an.device || '?'}) · face ${an.seconds.face} s (see face ${Math.round(an.data.face.found_share * 100)}% frame)`);
    if (!an.words && !opts.keepAll) throw new Error('I can\'t hear a word in the video');

    const words = wordList(an.data);
    style.hesitations = new Set(an.data.hesitations || []);
    // length: --target of the user, no style.target; short source is ignored as usual
    const target = Number(opts.target) > 0 ? Math.round(Number(opts.target)) : Number(style.target) > 0 ? Math.round(style.target) : null;
    if (!(Number(opts.target) > 0) && target) log(`  lengths in the following order: ${target} s${style.maxSec ? ` (the ceiling ${style.maxSec} s)` : ''}`);
    const llmOn = (opts.llm || 'on') !== 'off' && !opts.keepAll;
    let selection = null;
    // imported from reel (continuous): no LLM, no cut; whisper corrected to the reel's TTS reading
    const plan = opts.keepAll ? { proposal: { drop: [], highlights: [], zooms: [], sfx: [], fixes: scriptFixes(words, opts.script), notes: 'Reel input: keep the same, don\'t self-cut, don\' t self-subtitle' }, warnings: [], rounds: 0, graphics: [] } : await step('LLM founded EDL', async (pg) => {
      if (target && !llmOn) warnings.push('--target needs LLM: override (LLM off)');
      else if (target && ing.source.duration < target * 1.15) log(`  the source ${ing.source.duration.toFixed(0)} it's close ${target} s: not selected`);
      else if (target) {
        pg(5, 'pick the right part');
        selection = await selectSegments({ words, target, style, content: opts.content, names, duration: ing.source.duration, callClaude, parse: parseProposal, log });
        warnings.push(...selection.warnings);
        log(`  select ${selection.segments.length} the section ~ ${selection.seconds.toFixed(1)} s says: ${selection.segments.map((x) => `${x.role} ${words[x.from].s.toFixed(1)}–${words[x.to].e.toFixed(1)} s`).join(', ')}`);
      }
      pg(35, 'I\'m not sure');
      const p = await propose({ words, style, content: opts.content, names, duration: ing.source.duration, llm: opts.llm || 'on', log, exclude: selection?.exclude });
      if (style.graphics && llmOn) {
        pg(70, 'the graphic plan');
        const dropped = new Set(selection?.exclude || []);
        for (const d of p.proposal.drop) for (let i = d.from; i <= d.to; i++) dropped.add(i);
        if (style.cutFillers) for (const w of words) if (style.hesitations.has(wordKey(w.w))) dropped.add(w.i);
        const gp = await planGraphics({ words, dropped, style, content: opts.content, names, callClaude, parse: parseProposal, log });
        p.warnings.push(...gp.warnings);
        log(`  graphic (circle) ${gp.rounds}): ${gp.graphics.map((g) => `${g.type}@${words[g.at].s.toFixed(1)}s`).join(', ') || 'no, not really'}`);
        pg(85, 'unit + listen to the number again');
        const fc = await checkGraphicNumbers({ graphics: gp.graphics, words, proxy: ing.proxy.file, dir, log, warnings: p.warnings });
        p.graphics = fc.graphics; p.figures = fc.figures; p.units = fc.units;
      }
      return p;
    });
    fs.writeFileSync(path.join(dir, 'proposal.json'), JSON.stringify({ ...plan, words: words.map((w) => `${w.i}:${w.w}${w.unsure ? '?' : ''}`) }, null, 1));
    warnings.push(...plan.warnings);
    log(`  proposal (s) ${plan.rounds}): left ${plan.proposal.drop.length} about, ${plan.proposal.zooms.length} zoom, ${plan.proposal.highlights.length} the emphasis, ${plan.proposal.fixes.length} corrected${plan.proposal.notes ? ' · ' + plan.proposal.notes : ''}`);

    // type with default music (vd thong-tin-do-hoa: light lofi) where the user does not select music → synthesized music, repeated in length
    let music = opts.music ? path.resolve(opts.music) : null;
    if (!music && !opts.noMusic && style.music?.default) {
      const { writeMusic, MUSIC_STYLES } = await import('../engine/audio/music.mjs');
      if (MUSIC_STYLES.includes(style.music.default)) { music = writeMusic(style.music.default, path.join(dir, `music-${style.music.default}.wav`), 60, 1); log(`  the default background music is: ${style.music.default}`); }
    }
    const state = {
      version: 1, style: style.id, ratio: OUT.ratio, music, content: opts.content || '', names,
      draft: !!opts.draft, llm: opts.llm || 'on', proposal: plan.proposal, overrides: {}, extraCuts: [], revisions: [],
      target, segments: selection?.segments || null, exclude: selection ? [...selection.exclude] : [], graphics: plan.graphics || [],
      figures: plan.figures || [], units: plan.units || [], cutRepairs: [],
      ...(opts.keepAll ? { keepAll: true, reel: opts.reel || null, musicGainDb: Number.isFinite(opts.musicGainDb) ? opts.musicGainDb : null } : {}),
    };
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 1));
    let edl = await buildEdl({ id, dir, ing, analysis: an.data, words, style, state, checks, warnings, log });
    // type with ceiling length (maxSec, vd meo-15s 20 s): too much then LLM correct one loop "minus X seconds"; still too much then only warning
    const over = maxSecRequest(style, outputDuration(timelineOf(edl)));
    if (over && llmOn) {
      log('  ' + over);
      const p2 = await step('LLM founded EDL', () => propose({ words, style, content: opts.content, names, duration: ing.source.duration, llm: 'on', log, exclude: selection?.exclude,
        extra: `${over}\nMy first suggestion: ${JSON.stringify(state.proposal)}` }));
      warnings.push(...p2.warnings);
      state.proposal = p2.proposal; state.maxSecRetry = { before: +outputDuration(timelineOf(edl)).toFixed(2) };
      edl = await buildEdl({ id, dir, ing, analysis: an.data, words, style, state, checks, warnings, log });
      state.maxSecRetry.after = +outputDuration(timelineOf(edl)).toFixed(2);
      fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 1));
      checks.maxSec = { max: style.maxSec, ...state.maxSecRetry };
    }
    const still = maxSecRequest(style, outputDuration(timelineOf(edl)));
    if (still) warnings.push(`I got it ${outputDuration(timelineOf(edl)).toFixed(1)} it's still too dry ${style.maxSec} s of the type ${style.id} (Do not cut yourself, need someone to review)`);
    const repair = cutRepairer({ id, dir, ing, analysis: an.data, words, style, state, checks, warnings, log });
    const r = await renderEdl({ dir, edl, draft: state.draft, R, outName: 'out.mp4', repair });
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ ...state, out: 'out.mp4' }, null, 1));
    Object.assign(result, r, { ok: true });
  } catch (e) {
    result.error = e.message;
    log('The answer: ' + e.message);
  }
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result, null, 2));
  return result;
}

/* *
 * Reel input (in-place): keep the source full, no zoom/sfx/hook/auto quote, subtitle TALK (words already in the scene;
 * user turned on in Studio), uncut frames (editing to the reel's correct scale), reel music at the same old volume.
 */
function keepWhole(edl, ing, state) {
  const d = ing.source.duration;
  const e = { ...edl, keep: [{ start: 0, end: +d.toFixed(3) }], removed: [], zooms: [], sfx: [], hook: null, hookText: null, quote: null, graphics: [], reframe: { mode: 'center' } };
  e.captions = { ...edl.captions, off: true };
  if (e.music && Number.isFinite(state.musicGainDb)) e.music = { ...e.music, gainDb: state.musicGainDb };
  return e;
}

/* *
 * Number on the graph (planned by word index): fill in the unit the speaker uses (just after the number or phrase surrounding it), listen again
 * each place is numbered (reeledit hear), uncertain numbers are not printed on the graph.
 */
async function checkGraphicNumbers({ graphics, words, proxy, dir, log, warnings }) {
  const units = fillUnits(graphics, words);
  for (const u of units) log(`  the unit ${u.inferred ? 'deduced from the context' : 'I\'m on my way'}: ${u.type} "${u.text}" → ${u.unit} (Word: "I'm not going to lie${u.from}"in the ${u.at.toFixed(1)} s)`);
  const figs = figureList(graphics, words);
  const spans = [...new Set(figs.filter((f) => f.span).map((f) => `${f.span[0].toFixed(2)}-${f.span[1].toFixed(2)}`))];
  let heard = {};
  if (spans.length) {
    const hf = path.join(dir, 'figures.heard.json');
    const r = await runReeledit(['hear', proxy, '--spans', spans.join(','), '--out', hf]);
    if (r.ok) heard = readJson(hf, {});
    else warnings.push('listen to the error number, just consider the probability of whispering: ' + r.error);
  }
  const low = checkFigures(figs, words, heard);
  const dl = dropLowFigures(graphics, low);
  const figures = low.map((f) => ({
    value: f.value, unit: f.unit, type: f.type, where: f.where, at: f.from != null ? +words[f.from].s.toFixed(2) : null,
    said: f.said, heard: f.heard, why: f.why, text: `${fmtVi(f.value)}${f.unit ? (/^[%°]/.test(f.unit) ? '' : ' ') + f.unit : ''}`,
  }));
  for (const f of figures) log(`  uncertain number, not printed on the graph: ${f.text} (${f.type}${f.at != null ? ` stay there ${f.at.toFixed(1)} s` : ''}"the word"${f.said}"): ${f.why}`);
  for (const d of dl.dropped) log(`    → ${d}`);
  log(`  the countdown: ${figs.length} the number on the graph, ${spans.length} the listening area, ${figures.length} the number is unknown`);
  return { graphics: dl.plan, figures, units };
}

/* * EDL notes: LLM notes + what the user needs to know (uncertain numbers, units deduced, spelling correction). */
function edlNotes(base, state) {
  const parts = [base || ''];
  if (state.figures?.length) parts.push(`Uncertain number of receivers, not printed on the graphics (reviewer needed): ${state.figures.map((f) => `${f.text}${f.at != null ? ` stay there ${f.at.toFixed(1)} s source` : ''} — ${f.why}`).join('; ')}.`);
  if (state.units?.length) parts.push(`Additional filling unit: ${state.units.map((u) => `"${u.text}" → ${u.unit}${u.inferred ? ` (from "${u.from}")` : ''}`).join('; ')}.`);
  if (state.cutRepairs?.length) parts.push(`Corrected spelling after listening to the clip: ${state.cutRepairs.map((r) => r.why).join('; ')}.`);
  return parts.filter(Boolean).join(' ');
}

/* * After background rendering: missing/missing text in the link → repairCuts, rebuild EDL. Once; return new or null EDL. */
function cutRepairer(ctx, rounds = 2) {
  let used = 0;
  return async (overcut) => {
    if (used >= rounds) return null;
    used++;
    const cur = readJson(path.join(ctx.dir, 'edl.json'));
    const fixes = repairCuts(cur, overcut, ctx.analysis);
    if (!fixes.length) return null;
    ctx.state.cutRepairs = [...(ctx.state.cutRepairs || []), ...fixes];
    for (const f of fixes) ctx.log(`  correction of spelling ${f.why}`);
    return buildEdl(ctx);
  };
}

/* *
 * Placing the face-up graphic on the EDL's frame: drop the image into the drop section, measure the original face (reeledit faces, after reframe +
 * zoom → faces-out.json, Studio also reads), then layoutGraphics.
 */
async function placeGraphics(edl, dir, st, gw) {
  const tlk = timelineOf(edl);
  const lost = edl.graphics.filter((g) => !inKeep(tlk, g.data.at));
  for (const g of lost) gw.push(`painting ${g.type} stay there ${g.data.at} s falls into the omitted section, not shown`);
  edl.graphics = edl.graphics.filter((g) => inKeep(tlk, g.data.at));
  const tmp = path.join(dir, 'edl.faces.json');
  // old position (other frame) is no longer correct: remove the old image before measurement
  fs.writeFileSync(tmp, JSON.stringify({ ...edl, graphics: edl.graphics.map((g) => ({ ...g, squeeze: null })) }));
  const facesFile = path.join(dir, 'faces-out.json');
  const fr = await runReeledit(['faces', tmp, '--out', facesFile, '--step', '0.25']);
  fs.rmSync(tmp, { force: true });
  if (!fr.ok) throw new Error('measure the face frame for faulty graphics: ' + fr.error);
  const faces = JSON.parse(fs.readFileSync(facesFile, 'utf8'));
  for (const g of edl.graphics) { g.box = null; g.face = null; g.squeeze = null; }
  gw.push(...layoutGraphics(edl.graphics, tlk, faces, captionTop(edl.captions.style), { stepTracker: !!st?.graphics?.stepTracker }));
  return faces;
}

/* * state (suggestion + typeface + cut + graphics) → EDL checked (graphics has set the face). */
async function buildEdl({ id, dir, ing, analysis, words, style, state, checks, warnings, log }) {
  const st = applyOverrides(style, state.overrides);
  const byI = new Map(words.map((w) => [w.i, w.w]));
  checks.fixes = state.proposal.fixes.map((f) => ({ word: f.word, heard: byI.get(f.word), text: f.text }));
  if (checks.fixes.length) log(`  LLM corrected (reviewed): ${checks.fixes.map((f) => `${f.heard} → ${f.text || '(screaming)'}`).join(', ')}`);
  checks.figures = state.figures || [];
  checks.units = state.units || [];
  if (state.cutRepairs?.length) checks.cutRepairs = state.cutRepairs;
  let edl = compileEdl({ id, ingestRes: ing, analysis, words, proposal: state.proposal, style: st, music: state.music, draft: state.draft,
    exclude: state.exclude || [], graphics: state.graphics || [], restore: state.cutRepairs || [] });
  const gw = edl._warnings || []; delete edl._warnings;
  if (state.keepAll) edl = keepWhole(edl, ing, state);
  const kept = gw.filter((w) => w.startsWith('not going away '));
  edl.notes = edlNotes(edl.notes, state) + (kept.length ? ` Code holds (speaks directly, cuts in the middle of words): ${kept.map((w) => w.slice('not going away '.length)).join('; ')}.` : '');
  edl = applyExtraCuts(edl, state.extraCuts);
  gw.push(...applyManual(edl, state.manual)); // hand-ed down (music, voice, look, zoom/graphics deleted...) keep it through reconstruction
  if (edl.graphics.length) {
    // graphics: measure the original frame (after reframe + zoom) and place the face, above the subtitle
    const tlk = timelineOf(edl);
    const faces = await placeGraphics(edl, dir, st, gw);
    checks.graphics = {
      count: edl.graphics.length, faceFound: faces.found_share,
      items: edl.graphics.map((g) => ({ type: g.type, at: +toOutputNearest(tlk, g.start).toFixed(2), until: +toOutputNearest(tlk, g.end).toFixed(2), estimate: g.estimate, box: g.box, faceAvoided: !!g.face, pinned: !!g.data.pin })),
      dropped: gw,
    };
    log(`  the graphics: ${edl.graphics.map((g) => `${g.type} ${toOutputNearest(tlk, g.start).toFixed(1)}–${toOutputNearest(tlk, g.end).toFixed(1)} s @y${g.box.y}×${g.box.scale}`).join(', ')}`);
  }
  for (const w of gw) { log('  ' + w); warnings?.push(w); }
  const v = validateEdl(edl, { sfxNames: SFX_NAMES });
  if (!v.ok) throw new Error('EDL is invalid: ' + v.errors.map((e) => `${e.code} ${e.path}: ${e.msg}`).join('; '));
  const outDur = outputDuration(timelineOf(edl));
  if (state.segments) checks.selection = { target: state.target, segments: state.segments.map((x) => ({ role: x.role, from: x.from, to: x.to, why: x.why })) };
  checks.edl = { keep: edl.keep.length, removed: edl.removed.length, removedSeconds: +(ing.source.duration - outDur).toFixed(2), outSeconds: +outDur.toFixed(2), zooms: edl.zooms.length, sfx: edl.sfx.length, captionWords: edl.captions.words.length };
  if (edl.hook) checks.hook = { start: edl.hook.start, end: edl.hook.end, seconds: +(edl.hook.end - edl.hook.start).toFixed(2), repeat: edl.hook.repeat, text: edl.captions.words.filter((w) => w.start >= edl.hook.start - 0.05 && w.end <= edl.hook.end + 0.05).map((w) => w.w).join(' ') };
  if (edl.quote) checks.quote = { start: edl.quote.start, end: edl.quote.end, text: edl.captions.words.filter((w) => (w.start + w.end) / 2 >= edl.quote.start && (w.start + w.end) / 2 <= edl.quote.end).map((w) => w.w).join(' ') };
  if (edl.hookText) checks.hookText = edl.hookText.text;
  log(`  EDL: ${ing.source.duration.toFixed(2)} s → ${outDur.toFixed(2)} s, ${edl.keep.length} the holding section, ${edl.zooms.length} zoom, ${edl.sfx.length} sfx${edl.hook ? `The hook ${edl.hook.start.toFixed(2)}–${edl.hook.end.toFixed(2)} s upstream ("${checks.hook.text}")` : ''}${edl.quote ? `, quoted in "${checks.quote.text}"` : ''}${edl.hookText ? `The hook"${edl.hookText.text}"` : ''}`);
  for (const r of edl.removed) log(`    let it go ${r.start.toFixed(2)}–${r.end.toFixed(2)} s (${r.reason})${r.words ? ': ' + r.words : ''}`);
  return edl;
}

/* *
 * Step 4-9 from 1 EDL <outName>...paying out, edl, ..
 * repair ((overcut): after rendering the background, listen again for missing/overwritten text in the link → return EDL corrected (rendered back once) or null.
 */
async function renderEdl({ dir, edl, draft, R, outName = 'out.mp4', repair = null }) {
  const { log, checks, warnings, step } = R;
  const edlFile = path.join(dir, 'edl.json');
  fs.writeFileSync(edlFile, JSON.stringify(edl, null, 1));
  const preview = () => step('let\'s see', async () => {
    const r = await runReeledit(['stills', edlFile, '--out', path.join(dir, 'preview.jpg'), '--count', '16', '--draft-captions']);
    if (!r.ok) throw new Error('let\'s see the error: ' + r.error);
  });
  await preview();

  const base = path.join(dir, 'base.mp4');
  let rb = await renderBase({ edlFile, base, draft, R });
  const bad = (oc) => (oc?.lost?.length || 0) + (oc?.chopped?.length || 0);
  // re-hear the clip → correct the cut, reconstruct the background (up to 2 times; each time ~1.5 minutes for 45 s clip)
  while (repair && bad(rb.overcut)) {
    const next = await repair(rb.overcut);
    if (!next) break;
    edl = next;
    fs.writeFileSync(edlFile, JSON.stringify(edl, null, 1));
    (checks.overcutBefore ||= []).push(rb.overcut);
    log('  rebuild the background after correction of the text');
    await preview();
    rb = await renderBase({ edlFile, base, draft, R });
  }
  if (bad(rb.overcut)) {
    const left = [...(rb.overcut.lost || []), ...(rb.overcut.chopped || [])].map((x) => `"${x.word}"in the ${x.at} s`).join(', ');
    warnings.push(`and it says (review needed): ${left}`);
    edl.notes = `${edl.notes ? edl.notes + ' ' : ''}Listen to the clip, and see the caption: ${left}.`;
    fs.writeFileSync(edlFile, JSON.stringify(edl, null, 1));
  }
  return finishRender({ dir, edl, edlFile, base, rb, draft, R, outName });
}

/* *
 * 1 turn background render + playback of the cut. check=false: not playback (keep your hand on the cut).
 * Encoding: NVENC if there is (edit/encoder.mjs, FX_VCODEC_ARGS), error is then reproduced with libx264.
 */
async function renderBase({ edlFile, base, draft, R, check = true }) {
  const { log, timings, checks, step } = R;
  const enc = await pickEncoder();
  const dir = path.dirname(base);
  const edl = readJson(edlFile);
  // clean version 540 x 960 for Studio (before zoom/photo/view): only record when cut/converted (simultaneous playback, almost free)
  const cSig = cleanSig(edl);
  const wantClean = !(sigOk(dir, 'clean', cSig) && fs.existsSync(path.join(dir, CLEAN)));
  const cleanTmp = path.join(dir, 'preview-clean.v.mp4');
  const rb = await step('rendering the background', async (pg) => {
    const go = (kind) => runReeledit(['render', edlFile, '--out', base, '--no-glass', ...(wantClean ? ['--clean-out', cleanTmp] : []),
      ...(draft ? ['--draft-captions'] : []), ...(check ? [] : ['--no-check'])], {
      env: kind === 'gpu' ? { FX_VCODEC_ARGS: JSON.stringify(videoArgs('gpu', { quality: 18 })) } : {},
      onProgress: (p) => {
        if (p.step === 'render') { pg(Math.round(p.pct * 0.6), `${p.done}/${p.total} frame`); if (p.pct % 25 === 0) log(`  render ${p.pct}% (${p.done}/${p.total})`); }
        else { pg(65, 'listen to the cut again'); log(`  ${p.step}${p.note ? ': ' + p.note : ''}`); }
      },
    });
    let r = await go(enc.kind);
    if (!r.ok && enc.kind === 'gpu') { log(`  render the background with an NVENC error (${String(r.error).split(/\r?\n/).pop()}), reworked with libx264`); r = await go('cpu'); r.kind = 'cpu'; }
    if (!r.ok) throw new Error('rendering error: ' + r.error);
    return { ...r.result, encoder: r.kind || enc.kind };
  });
  timings['rendering of the background'] = rb.seconds.render;
  if (rb.seconds.overcut_check !== undefined) timings['check the spelling'] = rb.seconds.overcut_check;
  (checks.encoders ||= {}).base = rb.encoder === 'gpu' ? 'h264_nvenc' : 'libx264';
  if (check) { checks.overcut = rb.overcut; log(`  it says: ${rb.overcut?.verdict}`); }
  saveSig(dir, 'base', baseSig(edl, draft));
  saveSig(dir, 'baseSeconds', rb.seconds_out);
  if (wantClean && fs.existsSync(cleanTmp)) {
    // the original background sound into the clean version (streaming, no re-encoding)
    const tmp = path.join(dir, 'preview-clean.part.mp4');
    const r = await run('ffmpeg', ['-hide_banner', '-y', '-i', cleanTmp, '-i', base, '-map', '0:v:0', '-map', '1:a:0?', '-c', 'copy', '-shortest', '-movflags', '+faststart', tmp]);
    fs.rmSync(cleanTmp, { force: true });
    try {
      if (r.code !== 0) throw new Error(r.out.trim().split(/\r?\n/).pop());
      fs.rmSync(path.join(dir, CLEAN), { force: true }); fs.renameSync(tmp, path.join(dir, CLEAN));
      saveSig(dir, 'clean', cSig);
    } catch (e) { log(`  clean preview: not recorded (${e.message})`); fs.rmSync(tmp, { force: true }); }
  }
  return rb;
}

/* * The preview is not zoomed in */
export const CLEAN = 'preview-clean.mp4';

// ---- under-graphed glazing: drawing in combined steps using ffmpeg (as reeledit Glass: dimmed 1⁄4 σ6 size, covering angle 38/scale, dimmed at 0.15 s/out 0.22 s) ----
/* * The area of each painting (original, px) */
export function glassItems(edl) {
  const tl = timelineOf(edl); const out = [];
  for (const g of edl.graphics || []) {
    const b = g.box;
    if (!b || ['price_tag', 'sticker'].includes(g.type) || g.data?.pin) continue;
    const x0 = Math.max(0, Math.round(b.x)); const y0 = Math.max(0, Math.round(b.y));
    const x1 = Math.min(OUT.width, Math.round(b.x + b.w)); const y1 = Math.min(OUT.height, Math.round(b.y + b.h));
    if (x1 - x0 < 8 || y1 - y0 < 8) continue;
    out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: Math.max(4, Math.trunc(38 * (b.scale ?? 1))), t0: +toOutputNearest(tl, g.start).toFixed(3), t1: +toOutputNearest(tl, g.end).toFixed(3) });
  }
  return out;
}
async function glassMask(dir, { w, h, r }) {
  const f = path.join(dir, 'glass', `mask-${w}x${h}-${r}.png`);
  if (fs.existsSync(f)) return f;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const R = r;
  const expr = `255*clip(${R}+0.5-hypot(max(max(${R}-X\\,X-(W-1-${R}))\\,0)\\,max(max(${R}-Y\\,Y-(H-1-${R}))\\,0))\\,0\\,1)`;
  const q = await run('ffmpeg', ['-hide_banner', '-y', '-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:d=1:r=1,format=gray,geq=lum='${expr}'`, '-frames:v', '1', f]);
  if (q.code !== 0) throw new Error('the glass mask is faulty: ' + q.out.trim().split(/\r?\n/).pop());
  return f;
}

/* * Approximate output of a graph, by frame */
export function gfxWindow(edl, g) {
  const tl = timelineOf(edl); const dur = outputDuration(tl);
  const a = Math.max(0, Math.floor(toOutputNearest(tl, g.start) * OUT.fps) / OUT.fps);
  const b = Math.min(Math.ceil(dur * OUT.fps) / OUT.fps, Math.ceil(toOutputNearest(tl, g.end) * OUT.fps) / OUT.fps);
  return { from: +a.toFixed(4), dur: +Math.max(1 / OUT.fps, b - a).toFixed(4) };
}
/* *
 * Approximately (original release) must render the subtitle class: tags present in this version that are not identical to previous versions, and vice versa
 * (+0.05 s before, +0.35 s after for input/output effect). null = render the entire class (change typeface, quotation, hook, length,
 * or intervals account for > 55% of time).
 */
export function dirtyRanges(prev, sc) {
  if (!prev || prev.global !== sc.global || Math.abs(prev.duration - sc.duration) > 1e-6 || !Array.isArray(prev.cards)) return null;
  const key = (c) => `${c.s}|${c.e}|${c.k}`;
  const left = new Map(); for (const c of prev.cards) left.set(key(c), (left.get(key(c)) || 0) + 1);
  const spans = [];
  for (const c of sc.cardsMeta) { const n = left.get(key(c)) || 0; if (n) left.set(key(c), n - 1); else spans.push([c.s, c.e]); }
  for (const c of prev.cards) { const n = left.get(key(c)) || 0; if (n) { left.set(key(c), n - 1); spans.push([c.s, c.e]); } }
  if (!spans.length) return [];
  const d = sc.duration;
  const rs = spans.map(([a, b]) => [Math.max(0, Math.floor((a - 0.05) * OUT.fps) / OUT.fps), Math.min(d, Math.ceil((b + 0.35) * OUT.fps) / OUT.fps)]).sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const r of rs) { const m = merged[merged.length - 1]; if (m && r[0] <= m[1] + 3) m[1] = Math.max(m[1], r[1]); else merged.push([...r]); }
  // each HyperFrames turn takes ~15 seconds to start: many intervals add up to 1
  const out = merged.length > 2 ? [[merged[0][0], merged[merged.length - 1][1]]] : merged;
  return out.reduce((s, [a, b]) => s + b - a, 0) > 0.55 * d ? null : out;
}
async function renderLayerRange(sceneDir, layerDir, a, b, { onPct } = {}) {
  const tmp = layerDir + '.part';
  fs.rmSync(tmp, { recursive: true, force: true });
  const r = await runHF(['render', sceneDir, '-o', tmp, ...LAYERS.png.hf, '-f', String(OUT.fps), '-q', 'looks', '--quiet', '--start', a.toFixed(3), '--end', b.toFixed(3)], {
    onLine: (l) => { const m = /^@hf-progress (.*)$/.exec(l); if (m) { try { onPct?.(JSON.parse(m[1]).pct); } catch { /* Let it go */ } } },
  });
  if (r.code !== 0 || !fs.existsSync(tmp)) throw new Error('HyperFrames rendered the following subtitle error: ' + r.out.trim().split(/\r?\n/).slice(-3).join(' | '));
  const first = Math.round(a * OUT.fps); // frame k (from 1) of the segment = first frame + k of the full class
  for (const f of fs.readdirSync(tmp)) {
    const m = /^frame_(\d+)\.png$/.exec(f); if (!m) continue;
    const dst = path.join(layerDir, `frame_${String(first + Number(m[1])).padStart(6, '0')}.png`);
    if (fs.existsSync(dst)) fs.copyFileSync(path.join(tmp, f), dst);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* * Graphs are drawn with the sub-layer (old) when the style has a steptracker. */
const gfxInCaptions = (style) => !!style?.graphics?.stepTracker;

/* *
 ♪ The sound moves in seconds. ♪**
 * Repeat: the sound is in between the hooks at both the clip end and the original location;
 * the hook's own sound (hook.sfx, vd "boom") is played only at the beginning of the clip.
 */
export function outputSfx(edl) {
  const tl = timelineOf(edl); const H = edl.hook;
  const out = edl.sfx.map((s) => ({ t: toOutputNearest(tl, s.at), name: s.name, gainDb: s.gainDb }));
  if (H?.repeat) for (const s of edl.sfx) if (s.at >= H.start && s.at <= H.end) out.push({ t: s.at - H.start, name: s.name, gainDb: s.gainDb });
  if (H?.sfx) out.push({ t: Math.max(0, H.sfx.at - H.start), name: H.sfx.name, gainDb: H.sfx.gainDb });
  return out.sort((a, b) => a.t - b.t);
}

/* *
 * Steps 6-9: subtitles, sound, pairing, checking. reuse.layer · reuse.mix: reuse the word/sound mix of the previous round
 * (hands-off only changes the music, not the text, only changes the text, not the sound). qc=false: omits qc-check.
 */
async function finishRender({ dir, edl, edlFile, base, rb, draft, R, outName, reuse = {}, qc = true }) {
  const { log, timings, checks, warnings, step } = R;
  const layerFile = path.join(dir, LAYER.file);
  const mixFile = path.join(dir, 'audio', 'mix.wav');
  let style = null; try { style = loadStyle(edl.style); } catch { /* type has been deleted: default color */ }
  const accent = style?.graphics?.accent;
  const comb = gfxInCaptions(style);
  // Reuse only if the signature matches the current EDL correctly (slide in before it crashes in between if the old file does not match → rebuild)
  const lSig = layerSig(edl, draft, comb); const mSig = mixSig(edl);
  const capEdl = comb ? edl : { ...edl, graphics: [] };
  const capsOn = !draft && !edl.captions.off;
  const hasLayer = () => (comb && (edl.graphics || []).length > 0) || (capsOn && (edl.captions.words.length > 0 || !!edl.hookText || !!edl.quote));
  const capFresh = reuse.layer !== false && sigOk(dir, 'layer', lSig) && (!hasLayer() || fs.existsSync(layerFile));
  // separate layer for each graph: only about it present, separate signature (correct one graph without rendering another sub-graph/graph)
  const gl = comb ? [] : (edl.graphics || []).map((g) => {
    const w = gfxWindow(edl, g); const sig = gfxSig(g, accent, w);
    return { g, ...w, sig, dir: path.join(dir, 'gfx-layers', sig.slice(0, 16)) };
  });
  const gfxFresh = (x) => { try { return fs.readdirSync(x.dir).some((f) => /\.png$/i.test(f)); } catch { return false; } };
  const todo = gl.filter((x) => !gfxFresh(x));
  let overlay = capFresh ? (hasLayer() ? layerFile : null) : null;
  if (capFresh) log('  subtitle: reuse of the previous turn letter class (unchanged)');
  if (gl.length && !todo.length) log(`  graphics: recycled ${gl.length} graphic class (not changed)`);
  if (!capFresh || todo.length) await step('subtitles', async (pg) => {
    const parts = (capFresh ? 0 : 1) + todo.length; let done = 0;
    const sub = (p) => pg(Math.round(((done + p / 100) / Math.max(1, parts)) * 100), 'HyperFrames');
    if (!capFresh) {
      if (!hasLayer()) { fs.rmSync(layerFile, { force: true, recursive: true }); overlay = null; saveSig(dir, 'layer', lSig); }
      else {
        const sc = writeCaptionScene(capEdl, path.join(dir, 'captions'), { captions: capsOn, accent, style });
        checks.captions = { cards: sc.cards, graphics: (edl.graphics || []).length, overlaps: 0, box: sc.box, safeZone: `${OUT.ratio}: ${Math.round(SAFE.x0 * OUT.width)}–${Math.round(SAFE.x1 * OUT.width)} px horizontal, bottom ≤ ${Math.round(captionFloor() * 100)}% frame`, quote: sc.quote, hookText: sc.hookText, ticker: sc.ticker, layer: LAYER.name, gfxLayers: comb ? 0 : gl.length };
        const metaFile = path.join(dir, 'captions.meta.json');
        const prev = readJson(metaFile);
        const ranges = LAYER.name === 'png' && fs.existsSync(layerFile) && sigOk(dir, 'layerMeta', prev ? sha(prev) : '-') ? dirtyRanges(prev, sc) : null;
        fs.rmSync(metaFile, { force: true });
        if (ranges) {
          // only rendered the range with a swap tag (HyperFrames --start/--end), copying overriding frames to the old class
          const t = Date.now();
          for (const [a, b] of ranges) await renderLayerRange(path.join(dir, 'captions'), layerFile, a, b, { onPct: sub });
          log(`  subtitles by: ${ranges.map(([a, b]) => `${a.toFixed(2)}–${b.toFixed(2)} s`).join(', ')} (${((Date.now() - t) / 1000).toFixed(1)} s), keep the rest`);
          overlay = layerFile;
        } else {
          fs.rmSync(layerFile, { force: true, recursive: true });
          overlay = await renderCaptionLayer(path.join(dir, 'captions'), layerFile, { log, onPct: sub, format: LAYER.hf });
        }
        const meta = { global: sc.global, cards: sc.cardsMeta, duration: sc.duration };
        fs.writeFileSync(metaFile, JSON.stringify(meta));
        saveSig(dir, 'layer', lSig); saveSig(dir, 'layerMeta', sha(meta));
      }
      done++;
    }
    for (const x of todo) {
      const scene = path.join(dir, 'gfx-scene');
      fs.rmSync(scene, { recursive: true, force: true }); fs.rmSync(x.dir, { recursive: true, force: true });
      writeGraphicScene(edl, x.g, scene, { accent, from: x.from, dur: x.dur });
      const t = Date.now();
      await renderCaptionLayer(scene, x.dir, { log: () => {}, onPct: sub, format: LAYERS.png.hf });
      log(`  painting ${x.g.id} (${x.g.type}) ${x.from.toFixed(2)}–${(x.from + x.dur).toFixed(2)} s: ${((Date.now() - t) / 1000).toFixed(1)} s`);
      done++;
    }
  });
  // clears the graphics layer that is no longer used
  try { const keepDirs = new Set(gl.map((x) => path.basename(x.dir))); for (const f of fs.readdirSync(path.join(dir, 'gfx-layers'))) if (!keepDirs.has(f)) fs.rmSync(path.join(dir, 'gfx-layers', f), { recursive: true, force: true }); } catch { /* Not yet */ }
  const glass = glassItems(edl);

  const duration = rb.seconds_out;
  let mix;
  if (reuse.mix !== false && sigOk(dir, 'mix', mSig) && fs.existsSync(mixFile)) { mix = { wav: mixFile }; log('  voice: re-mixing the previous round (unchanged)'); }
  else {
    mix = await step('the voice', () => buildEditMix({
      base, duration, workDir: path.join(dir, 'audio'), lufs: edl.output.lufs, log,
      sfx: edl.audio?.sfxOff ? [] : outputSfx(edl), music: edl.music, voiceGainDb: edl.audio?.voiceGainDb || 0,
    }));
    saveSig(dir, 'mix', mSig);
  }

  const out = path.join(dir, outName);
  const enc = await pickEncoder();
  // image = background + type: both unchanged from the previous version (only voice correction) → copy the image stream of the previous version, without re-encoding
  const sigs = readJson(sigFile(dir), {});
  const vSig = sha([sigs.base || null, lSig, !!overlay, gl.map((x) => [x.sig, x.from]), glass]);
  const masks = [];
  for (const gi of glass) masks.push(await glassMask(dir, gi));
  const fx = !!overlay || gl.length > 0 || glass.length > 0;
  const prevVideo = sigs.video === vSig && sigs.videoFile && sigs.videoFile !== outName && fs.existsSync(path.join(dir, sigs.videoFile)) ? path.join(dir, sigs.videoFile) : null;
  await step('the combination', async () => {
    const tmp = out.replace(/\.mp4$/, '.part.mp4');
    const mux = (kind) => {
      if (kind === 'reuse') {
        return run('ffmpeg', ['-hide_banner', '-y', '-i', prevVideo, '-i', mix.wav, '-map', '0:v:0', '-c:v', 'copy', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
          '-shortest', '-movflags', '+faststart', tmp], { timeoutMs: 60 * 60e3 });
      }
      const args = ['-hide_banner', '-y', '-i', base];
      const D = (rb.seconds_out + 1).toFixed(2);
      let n = 1; const fc = []; let cur = '[0:v]';
      // dimmed glass (one-quarter area, gblur σ6, corner mask, alpha dimmed in/out), on the background, under graphics card
      glass.forEach((gi, k) => {
        args.push('-loop', '1', '-framerate', String(OUT.fps), '-t', D, '-i', masks[k]);
        const m = n++; const t1o = Math.max(gi.t0, gi.t1 - 0.22);
        fc.push(`${cur}split[gk${k}][gs${k}]`,
          `[gs${k}]crop=${gi.w}:${gi.h}:${gi.x}:${gi.y},scale=${Math.max(1, Math.floor(gi.w / 4))}:${Math.max(1, Math.floor(gi.h / 4))}:flags=area,gblur=sigma=6,scale=${gi.w}:${gi.h}:flags=bilinear,format=yuva420p[gb${k}]`,
          `[${m}:v]format=gray,scale=${gi.w}:${gi.h}[gm${k}]`,
          `[gb${k}][gm${k}]alphamerge,fade=t=in:st=${gi.t0.toFixed(3)}:d=0.15:alpha=1,fade=t=out:st=${t1o.toFixed(3)}:d=0.22:alpha=1[ga${k}]`,
          `[gk${k}][ga${k}]overlay=${gi.x}:${gi.y}:format=auto:enable='between(t,${gi.t0.toFixed(3)},${gi.t1.toFixed(3)})'[gv${k}]`);
        cur = `[gv${k}]`;
      });
      gl.forEach((x, k) => {
        args.push('-itsoffset', x.from.toFixed(4), ...layerInput(LAYERS.png, x.dir));
        const i = n++; fc.push(`${cur}[${i}:v]overlay=0:0:format=auto:eof_action=pass[ov${k}]`); cur = `[ov${k}]`;
      });
      if (overlay) { args.push(...layerInput(LAYER, overlay)); const i = n++; fc.push(`${cur}[${i}:v]overlay=0:0:format=auto:eof_action=pass[oc]`); cur = '[oc]'; }
      args.push('-i', mix.wav);
      const ai = n;
      if (fx) { fc.push(`${cur}format=yuv420p[v]`); args.push('-filter_complex', fc.join(';'), '-map', '[v]', ...videoArgs(kind, { quality: 18 }), '-pix_fmt', 'yuv420p', '-r', String(OUT.fps)); }
      else args.push('-map', '0:v:0', '-c:v', 'copy');
      args.push('-map', `${ai}:a:0`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', tmp);
      return run('ffmpeg', args, { timeoutMs: 60 * 60e3 });
    };
    let kind = prevVideo ? 'reuse' : fx ? enc.kind : 'copy';
    if (prevVideo) log(`  in this case, we're going to use the following equation: ${path.basename(prevVideo)} (not re-encrypted)`);
    let r = await mux(kind);
    if (r.code !== 0 && kind === 'reuse') { kind = fx ? enc.kind : 'copy'; r = await mux(kind); }
    if (r.code !== 0 && kind === 'gpu') { log(`  paired with the NVENC error (${r.out.trim().split(/\r?\n/).pop()}), reworked with libx264`); kind = 'cpu'; r = await mux('cpu'); }
    if (r.code !== 0) throw new Error('I\'m sorry, but this is not the time ' + r.out.trim().split(/\r?\n/).slice(-3).join(' | '));
    (checks.encoders ||= {}).mux = kind === 'gpu' ? 'h264_nvenc' : kind === 'cpu' ? 'libx264' : kind === 'reuse' ? 'copy the original' : 'copy';
    fs.renameSync(tmp, out);
    saveSig(dir, 'video', vSig); saveSig(dir, 'videoFile', outName);
  });

  await step('check it out', async () => {
    const pr = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate:format=duration,size', '-of', 'json', out]);
    const j = JSON.parse(pr.out);
    const vs = j.streams.find((s) => s.codec_type === 'video'); const as = j.streams.find((s) => s.codec_type === 'audio');
    checks.file = { width: vs.width, height: vs.height, fps: vs.r_frame_rate, video: vs.codec_name, audio: as?.codec_name || null, duration: +Number(j.format.duration).toFixed(2), bytes: Number(j.format.size) || null };
    checks.file.ok = vs.width === OUT.width && vs.height === OUT.height && vs.r_frame_rate === '30/1' && !!as;
    const loud = await measureLoudness(out);
    checks.loudness = { lufs: +loud.lufs.toFixed(1), truePeak: +loud.truePeak.toFixed(1), ok: Math.abs(loud.lufs - OUT.lufs) <= 1 && loud.truePeak <= -1 };
    const n = 16; const d = checks.file.duration;
    const sel = Array.from({ length: n }, (_, k) => `eq(n\\,${Math.floor(((k + 0.5) / n) * d * OUT.fps)})`).join('+');
    await run('ffmpeg', ['-hide_banner', '-y', '-i', out, '-vf', `select='${sel}',scale=${Math.round(OUT.width / 4)}:${Math.round(OUT.height / 4)},tile=4x4:padding=6:color=0x181818`, '-frames:v', '1', '-q:v', '3', path.join(dir, 'preview-final.jpg')]);
    if (qc) {
      const q = await runReeledit(['qc', out, '--out', path.join(dir, 'qc.json')]);
      if (q.ok) {
        checks.qc = { verdict: q.result.verdict, fails: q.result.findings.filter((f) => f.level === 'fail').map((f) => `${f.check}: ${f.what}`), warns: q.result.findings.filter((f) => f.level === 'warn').map((f) => `${f.check}: ${f.what}`) };
      } else warnings.push('qc-check is wrong: ' + q.error);
    }
    log(`  file ${checks.file.width}×${checks.file.height} ${checks.file.fps} ${checks.file.duration} s · ${checks.loudness.lufs} LUFS / ${checks.loudness.truePeak} dBTP · qc ${qc ? checks.qc?.verdict || '?' : 'I\'m not going to'}`);
    for (const f of checks.qc?.fails || []) log(`    qc FAIL ${f}`);
  });
  timings.total = +Object.entries(timings).filter(([k]) => !k.includes('(') && k !== 'total').reduce((s, [, v]) => s + v, 0).toFixed(1);
  log(`XONG ${out} (${timings.total} s)`);
  return { out, edl: edlFile };
}

/* *
 * Corrected with words: no re-analysis<n>.mp4 new; old EDL → versions/edl-<n>.json.
 * opts: {log?, progress?}. Returns as editVideo (+ revision) is the first step in this process.
 */
export function reviseEdit(id, instruction, opts = {}) {
  return withFrame(ratioOfEdit(id), () => reviseEditIn(id, instruction, opts));
}
/* * Current frame rate of an edit: state.ratio (changed in Studio when recorded), no edl.json, then 9:16. */
export function ratioOfEdit(id, patch = null) {
  if (patch?.ratio) return patch.ratio;
  const dir = editDir(id);
  const st = readJson(path.join(dir, 'state.json'), {});
  if (st.ratio) return st.ratio;
  return frameOf(readJson(path.join(dir, 'edl.json'), null) || '9:16').ratio;
}
async function reviseEditIn(id, instruction, opts) {
  const dir = editDir(id);
  const R = runner(dir, opts);
  const { log, timings, checks, warnings, step } = R;
  const result = { ok: false, id, dir, revision: null, timings, checks, warnings };
  let backup = null;
  try {
    instruction = String(instruction || '').trim();
    if (!instruction) throw new Error('there\'s no need to correct me');
    if (instruction.length > 1000) throw new Error('correction is too long (maximum 1000 characters)');
    const state = readJson(path.join(dir, 'state.json'));
    const ing = readJson(path.join(dir, 'ingest.json'));
    const analysis = readJson(path.join(dir, 'analysis.json'));
    const curEdl = readJson(path.join(dir, 'edl.json'));
    if (!state || !ing || !analysis || !curEdl) throw new Error('this build is not finished the first time');
    const style = { ...loadStyle(state.style), sfxNames: SFX_NAMES, hesitations: new Set(analysis.hesitations || []) };
    const words = wordList(analysis);
    const n = (state.revisions?.length || 0) + 1;
    log(`fix that ${n}: "${instruction}"`);
    const rev = await step('LLM founded EDL', () => proposeRevision({
      words, edl: curEdl, proposal: state.proposal, style: applyOverrides(style, state.overrides), overrides: state.overrides, instruction, names: state.names, log,
      exclude: new Set(state.exclude || []),
    }));
    const newCuts = rev.cutsOut.flatMap((c) => outputCutToSource(timelineOf(curEdl), c.start, c.end, words));
    log(`  LLM: ${rev.notes || '(not in writing)'}${newCuts.length ? ` - Cut it out ${newCuts.map((c) => `${c.start.toFixed(2)}–${c.end.toFixed(2)} s source`).join(', ')}` : ''}`);
    // keep the old version
    const vdir = path.join(dir, 'versions');
    fs.mkdirSync(vdir, { recursive: true });
    backup = path.join(vdir, `edl-${n}.json`);
    fs.copyFileSync(path.join(dir, 'edl.json'), backup);
    const next = { ...state, proposal: rev.proposal, overrides: rev.overrides, extraCuts: [...(state.extraCuts || []), ...newCuts] };
    if (!fs.existsSync(ing.proxy.file)) {
      // proxy removed after the previous turn (jobs.cleanupEdit): rebuilt from source, same parameter → same file (x264 default),
      // so the cache of words/faces (proxy.words.json, proxy.face.json) is reused, not copied
      if (!fs.existsSync(ing.source.file)) throw new Error('no more source files ' + ing.source.file);
      const t = Date.now();
      await makeProxy(ing.source.file, ing.info, ing.proxy.file, { log, encoder: ing.encoder || 'cpu' });
      log(`  rebuild the proxy from source: ${((Date.now() - t) / 1000).toFixed(1)} s`);
    }
    const edl = await buildEdl({ id, dir, ing, analysis, words, style, state: next, checks, warnings, log });
    const outName = `out-r${n}.mp4`;
    next.revisions = [...(state.revisions || []), { n, instruction, notes: rev.notes, at: new Date().toISOString(), previous: state.out || 'out.mp4', out: outName }];
    const repair = cutRepairer({ id, dir, ing, analysis, words, style, state: next, checks, warnings, log });
    const r = await renderEdl({ dir, edl, draft: state.draft, R, outName, repair });
    next.out = outName;
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(next, null, 1));
    Object.assign(result, r, { ok: true, revision: next.revisions[next.revisions.length - 1] });
  } catch (e) {
    result.error = e.message;
    log('The answer: ' + e.message);
    // error in the middle: return edl.json to the previous version (state.json writes only when rendered so it is still the old version)
    if (backup && fs.existsSync(backup)) fs.copyFileSync(backup, path.join(dir, 'edl.json'));
  }
  const prevResult = readJson(path.join(dir, 'result.json'), {});
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ ...prevResult, ...(result.ok ? result : {}), lastRevise: { ok: result.ok, error: result.error || null, at: new Date().toISOString() } }, null, 2));
  return result;
}

// for test script: rebuild EDL + render from existing state.json (no LLM call, no re-parse)
// ---- signature of each class (render.sig.json): any class that has not changed from the current EDL can be manually reused -------------
const sha = (x) => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex');
/* *
 * Background: What is drawn in the background, cut-out, hook, zoom, frame, squeeze of graphics, quotes, subtitles.
 * Letters/numbers/graph clock and blurred glass are missing (separate graphics layer + paired drawing glasses) → edit the graphics without rendering the background.
 */
const squeezes = (edl) => (edl.graphics || []).filter((g) => g.squeeze).map((g) => [g.start, g.end, g.squeeze]);
// frame ratio: only added to the signature when other 9:16 (the old 9:16 retains signature, not rendering)
const fr = (x) => { const r = typeof x === 'string' ? x : x?.output?.ratio || '9:16'; return r === '9:16' ? [] : [r]; };
export const baseSig = (edl, draft) => sha(['the basis of v2', edl.proxy.file, edl.keep, edl.hook, edl.zooms, edl.reframe, squeezes(edl), edl.quote, draft ? edl.captions : null, !!draft, ...fr(edl)]);
/* * Clean preview: cutting section + frame. */
export const cleanSig = (edl) => sha(['clean-v1', edl.proxy.file, edl.keep, edl.hook, edl.reframe, ...fr(edl)]);
/* * Subtitle class: subtitle + hook + quotation (+ graphic when style has a step bar). */
export const layerSig = (edl, draft, comb = false) => sha([LAYER.name, 'the letter -v2', edl.style, edl.keep, edl.hook, edl.captions, comb ? edl.graphics || [] : null, edl.hookText, edl.quote, !!draft, ...fr(edl)]);
/* * Layer 1 graphics: the graphic itself (letters, numbers, shapes, positions) + emphasis color + render approximation (+ frame ratio being used). */
export const gfxSig = (g, accent, w) => sha([LAYERS.png.name, 'this is a v1', g, accent || null, w.from, w.dur, ...fr(OUT.ratio)]);
/* * Voice: original voice (according to the cut) + music + sfx + voice/sfx adjusted by hand + LUFS. */
export const mixSig = (edl) => sha([edl.keep, edl.hook, edl.audio, edl.music, edl.audio?.sfxOff ? [] : outputSfx(edl), edl.output.lufs]);
const sigFile = (dir) => path.join(dir, 'render.sig.json');
const sigOk = (dir, k, v) => readJson(sigFile(dir), {})[k] === v;
function saveSig(dir, k, v) { const all = readJson(sigFile(dir), {}); all[k] = v; fs.writeFileSync(sigFile(dir), JSON.stringify(all, null, 1)); }

/* * Number of seconds of background video (frame count · 30): the length of the sound mix when no background is rendered. */
async function baseSeconds(base) {
  const r = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', base]);
  const n = parseInt(r.out, 10);
  if (!Number.isFinite(n) || n <= 0) throw new Error('I can\'t read the video in the background ' + path.basename(base));
  return +(n / OUT.fps).toFixed(3);
}

/* *
 * edit/manual.mjs: no LLM, no re-parsing, only the necessary class reconstruction,
 * zoom out → render the background (no playback); subtitles/look/keywords/graphics → text layer; music/sound/sfx → mixing sound; always paired.
 * Ra out-r<n>.mp4 new, EDL old → versions/edl-<n>.json. patch has been parseManual. opts: {log?, progress?, uploads?}.
 */
export function manualEdit(id, patch, opts = {}) {
  return withFrame(ratioOfEdit(id, patch), () => manualEditIn(id, patch, opts));
}
async function manualEditIn(id, patch, opts) {
  const dir = editDir(id);
  const R = runner(dir, opts);
  const { log, checks, warnings } = R;
  const result = { ok: false, id, dir, revision: null, timings: R.timings, checks, warnings };
  let backup = null;
  try {
    const state = readJson(path.join(dir, 'state.json'));
    const ing = readJson(path.join(dir, 'ingest.json'));
    const curEdl = readJson(path.join(dir, 'edl.json'));
    if (!state || !ing || !curEdl) throw new Error('this build is not finished the first time');
    let style = null;
    try { style = loadStyle(state.style); } catch { /* type has been deleted: music default −22 dB */ }
    const ap = applyPatch(curEdl, state, patch, { dir, style, uploads: opts.uploads || {} });
    const n = (state.revisions?.length || 0) + 1;
    log(`I'm going to adjust my arm ${n}: ${ap.summary.join('; ')}`);
    for (const w of ap.warnings) { log('  ' + w); warnings.push(w); }
    const edl = ap.edl;
    const base = path.join(dir, 'base.mp4');
    const ensureProxy = async () => {
      if (fs.existsSync(ing.proxy.file)) return;
      if (!fs.existsSync(ing.source.file)) throw new Error('no more source files ' + ing.source.file);
      const t = Date.now();
      await makeProxy(ing.source.file, ing.info, ing.proxy.file, { log, encoder: ing.encoder || 'cpu' });
      R.timings['re-establish the proxy'] = +((Date.now() - t) / 1000).toFixed(1); // proxy was cleaned after the last round (jobs.cleanupEdit)
      log(`  rebuild the proxy from source: ${R.timings['re-establish the proxy']} s`);
    };
    if (ap.relayout) {
      // change the frame ratio: original frame → re-measurement, reset of the face on new frame
      log(`  new frame ${OUT.ratio} (${OUT.width}×${OUT.height}): reframe sideways, reset subtitle/graph`);
      if ((edl.graphics || []).length || fs.existsSync(path.join(dir, 'faces-out.json'))) {
        await ensureProxy();
        const gw = [];
        await placeGraphics(edl, dir, style, gw);
        for (const w of gw) { log('  ' + w); warnings.push(w); }
      }
    }
    // only reconstruct the background when the drawing in the background changes (zoom, blur graphics) or is missing/not matching signature
    const redoBase = !fs.existsSync(base) || !sigOk(dir, 'base', baseSig(edl, state.draft));
    if (ap.redo.base && !redoBase) log('  background: not changed, reused');
    const v = validateEdl(edl, { sfxNames: SFX_NAMES, checkFiles: false });
    if (!v.ok) throw Object.assign(new Error('EDL after manual adjustment is invalid: ' + v.errors.slice(0, 4).map((e) => `${e.code} ${e.path}: ${e.msg}`).join('; ')), { code: 400 });
    if (edl.music && !fs.existsSync(edl.music.file)) throw new Error('I can\'t see the music file ' + path.basename(edl.music.file));
    const vdir = path.join(dir, 'versions');
    fs.mkdirSync(vdir, { recursive: true });
    backup = path.join(vdir, `edl-${n}.json`);
    fs.copyFileSync(path.join(dir, 'edl.json'), backup);
    const edlFile = path.join(dir, 'edl.json');
    fs.writeFileSync(edlFile, JSON.stringify(edl, null, 1));
    let rb;
    if (redoBase) {
      await ensureProxy();
      rb = await renderBase({ edlFile, base, draft: state.draft, R, check: false });
    } else rb = { seconds_out: readJson(sigFile(dir), {}).baseSeconds || await baseSeconds(base) };
    // type/mix class reused when signing the new EDL matches (change for zoom so original language remains the same → old mix used)
    const reuse = {};
    const outName = `out-r${n}.mp4`;
    const r = await finishRender({ dir, edl, edlFile, base, rb, draft: state.draft, R, outName, reuse, qc: false });
    const next = {
      ...state, ratio: OUT.ratio, manual: ap.manual, music: ap.music, out: outName, ...(ap.extraCuts?.length ? { extraCuts: [...(state.extraCuts || []), ...ap.extraCuts] } : {}),
      revisions: [...(state.revisions || []), { n, manual: true, instruction: ap.summary.join('; '), notes: ap.warnings.join('; '), at: new Date().toISOString(), previous: state.out || 'out.mp4', out: outName, seconds: R.timings.total }],
    };
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(next, null, 1));
    Object.assign(result, r, { ok: true, revision: next.revisions[next.revisions.length - 1] });
  } catch (e) {
    result.error = e.message;
    log('The answer: ' + e.message);
    if (backup && fs.existsSync(backup)) fs.copyFileSync(backup, path.join(dir, 'edl.json'));
  }
  const prevResult = readJson(path.join(dir, 'result.json'), {});
  // keep checks/timings of the full build (qc, punctuation...), update the file/sound/time part of the new version
  const merged = result.ok ? { ...prevResult, out: result.out, edl: result.edl, checks: { ...prevResult.checks, ...checks }, lastManual: { timings: R.timings, warnings } } : prevResult;
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ ...merged, lastRevise: { ok: result.ok, manual: true, error: result.error || null, at: new Date().toISOString() } }, null, 2));
  return result;
}

/* * First step is to adjust the right hand to run (so that the progress bar starts in the correct place): background → subtitle → voice → combination. */
export function manualStartStep(dir, edl, draft) {
  return withFrame(edl, () => startStepIn(dir, edl, draft));
}
function startStepIn(dir, edl, draft) {
  if (!fs.existsSync(path.join(dir, 'base.mp4')) || !sigOk(dir, 'base', baseSig(edl, draft))) return STEPS.indexOf('rendering the background');
  let style = null; try { style = loadStyle(edl.style); } catch { /* Let it go */ }
  const comb = gfxInCaptions(style);
  const capOk = sigOk(dir, 'layer', layerSig(edl, draft, comb));
  const gfxOk = comb || (edl.graphics || []).every((g) => {
    const w = gfxWindow(edl, g); const d = path.join(dir, 'gfx-layers', gfxSig(g, style?.graphics?.accent, w).slice(0, 16));
    try { return fs.readdirSync(d).some((f) => /\.png$/i.test(f)); } catch { return false; }
  });
  if (!capOk || !gfxOk) return STEPS.indexOf('subtitles');
  if (!sigOk(dir, 'mix', mixSig(edl))) return STEPS.indexOf('the voice');
  return STEPS.indexOf('the combination');
}

export const _internal = { buildEdl, renderEdl, runner };
