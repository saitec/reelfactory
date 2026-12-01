#!/usr/bin/env node
// Quickly check the engine parts of 11 new configurations (no GPU/LLM needed):
// pauseKeep, hook (pull the hook up to the head, have/no repeat, move the pattern out,
// subtitle + sound of hook), maxSec (request to remove additional words), checkProposal (hook/quote/hookText, read HOOK: in notes),
// filtered the graphics, title pins, stepbars, and subtitles of 14 looks (script runs, correct elements for each type).
//   node edit/test/styles-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compileEdl, checkProposal, maxSecRequest, buildPrompt, listStyles, loadStyle } from '../planner.mjs';
import { toOutput, outputDuration, timelineOf, validateEdl } from '../edl.mjs';
import { captionCards, writeCaptionScene, LOOKS, hookTextParts } from '../captions-hf.mjs';
import { checkGraphics, compileGraphics, stepTimes, buildGraphicsPrompt, layoutGraphics, graphicsErrors } from '../graphics.mjs';
import { outputSfx } from '../pipeline.mjs';

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) fail++; };
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;

// false words: three sentences, each 0.3 s + 0.1 s gap; silence 3 s after sentence 1, silence 1 s after sentence 2
const S1 = 'I\'m telling you a story today.'.split(' '); const S2 = 'Saving is useless.'.split(' '); const S3 = 'Because inflation eats up.'.split(' ');
const words = []; let t = 0.5;
for (const [k, sent] of [S1, S2, S3].entries()) {
  for (const w of sent) { words.push({ i: words.length, w, s: +t.toFixed(3), e: +(t + 0.3).toFixed(3), unsure: false, p: 0.9 }); t += 0.4; }
  t += k === 0 ? 2.9 : 0.9;
}
const dur = +(t + 0.5).toFixed(3);
const w = (i) => words[i];
const quiet = []; for (let k = 0; k + 1 < words.length; k++) if (w(k + 1).s - w(k).e > 0.5) quiet.push([w(k).e + 0.02, w(k + 1).s - 0.02]);
const analysis = { hesitations: [], quiet };
const ing = { source: { file: 'x.mp4', sha256: 'a'.repeat(64), size: 1, duration: dur, startTime: 0, fps: 30, vfr: false, rotation: 0, width: 1080, height: 1920, codec: 'h264', hdr: false, hasAudio: true },
  proxy: { file: 'x.mov', width: 1080, height: 1920, fps: 30, audioRate: 48000 } };
const baseStyle = (extra = {}) => ({ id: 'test', name: 't', pause: 0.3, cutFillers: false,
  zoom: { kind: 'punch', scale: 1.2, dur: 0.6, minGap: 2, perMinute: [5, 10] }, sfx: { onZoom: null, max: 10, gainDb: -10 },
  captions: { style: 'sach-gon', maxWords: 3, position: 'lower' }, music: { gainDb: -20, duckDb: 10, fadeOut: 1 }, sfxNames: ['boom', 'pop'], hesitations: new Set(), ...extra });
const empty = { drop: [], highlights: [], zooms: [], sfx: [], fixes: [], notes: '' };
const mk = (style, proposal = empty) => compileEdl({ id: 't', ingestRes: ing, analysis, words, proposal, style, music: null, draft: false });
const v = (edl) => validateEdl(JSON.parse(JSON.stringify(edl, (k, x) => (k === '_warnings' ? undefined : x))), { sfxNames: ['boom', 'pop'], checkFiles: false });
const silenceBetween = (edl, a, b) => { const tl = timelineOf(edl); return toOutput(tl, w(b).s) - toOutput(tl, w(a).e); };

// ---- pauseKeep -----------------------------------------------------------------------------------------------------
const plain = mk(baseStyle({ pause: 1.5 }));
const kept = mk(baseStyle({ pause: 1.5, pauseKeep: 0.8 }));
const g0 = silenceBetween(plain, 4, 5); const g1 = silenceBetween(kept, 4, 5);
ok(g0 < 0.5, `no pauseKeep: three seconds to go ${g0.toFixed(2)} s`);
ok(near(g1, 0.8, 0.05), `pauseKeep 0.8: three seconds left ${g1.toFixed(2)} s (≈ 0,8)`);
ok(near(silenceBetween(kept, 9, 10), silenceBetween(plain, 9, 10), 1e-6), 'pauseKeep no touch interval shorter than the pause (1 s < 1.5 s)');
ok(v(kept).ok, 'EDL has a valid pauseKeep');

// I'm going to go ahead and do it again
const hookStyle = (repeat) => baseStyle({ hook: { pullToFront: true, maxSec: 4, repeatInPlace: repeat, sfx: 'boom', flash: true } });
const pr = { ...empty, hook: { from: 5, to: 9 }, zooms: [7] };
const hr = mk(hookStyle(true), pr);
const hd = hr.hook.end - hr.hook.start;
ok(hr.hook && hr.hook.repeat && hr.hook.start <= w(5).s && hr.hook.end >= w(9).e && hd < 2.5, `the hook ${hr.hook.start}–${hr.hook.end} s (${hd.toFixed(2)} the "S" is wrapped in the words "Use"`);
const tlr = timelineOf(hr);
ok(near(outputDuration(tlr), hd + outputDuration(hr.keep), 1e-9), 'the length of the output is hook + keep');
ok(near(toOutput(tlr, w(0).s), hd + (w(0).s - hr.keep[0].start), 1e-6), 'the first letter of the clip is moved to the correct length of the hook');
ok(near(toOutput(tlr, w(5).s), hd + toOutput(hr.keep, w(5).s), 1e-6), 'repeat: the word of the hook in the old place still map to keep (after the hook)');
const cr = captionCards(hr);
ok(near(cr[0].start, w(5).s - hr.hook.start, 1e-6) && cr[0].words[0].w === 'Tiết', 'subtitle: The first card is the hook, right at the beginning of the clip');
ok(cr.filter((c) => c.words.some((x) => x.w === 'Tiết')).length === 2, 'repeat: the word hook appears twice (top clip + old place)');
ok(cr.filter((c) => c.start < hd).every((c) => c.end <= hd + 1e-6), 'subheadings hooks not leaking through the connector');
const sx = outputSfx({ ...hr, sfx: [{ at: w(7).s, name: 'pop', gainDb: -10 }] });
ok(sx.some((s) => s.name === 'boom' && near(s.t, w(9).s - hr.hook.start, 1e-6)), '"boom" at the end of the hook, clip top');
ok(sx.filter((s) => s.name === 'pop').length === 2, 'repeat: the sound in the hook is both at the end of the clip and the old place');
ok(sx.filter((s) => s.name === 'boom').length === 1, '"boom" only goes once');
ok(v(hr).ok, 'EDL has a valid hook (repeat): ' + (v(hr).errors || []).map((e) => e.msg).join('; '));

// The hook is not repeated
const hn = mk(hookStyle(false), pr);
const tln = timelineOf(hn);
ok(!hn.keep.some((k) => k.start < hn.hook.end - 1e-3 && k.end > hn.hook.start + 1e-3), 'repeat: false → the hook distance is subtracted from keep');
ok(near(outputDuration(tln), outputDuration(timelineOf(mk(baseStyle(), empty))), 0.05), 'repeat: false → total length as without hook (only displacement)');
ok(near(toOutput(tln, w(5).s), w(5).s - hn.hook.start, 1e-6), 'repeat: false → map hook word back to original');
const cn = captionCards(hn);
ok(cn[0].words[0].w === 'Tiết' && cn.filter((c) => c.words.some((x) => x.w === 'Tiết')).length === 1, 'repeat: false → the word hook appears once, at the top');
ok(v(hn).ok, 'EDL has a valid hook: ' + (v(hn).errors || []).map((e) => e.msg).join('; '));
const badHook = JSON.parse(JSON.stringify(hr, (k, x) => (k === '_warnings' ? undefined : x))); badHook.hook.end = badHook.hook.start + 7;
ok(validateEdl(badHook, { checkFiles: false }).errors.some((e) => e.code === 'hook-len'), 'schema: hook > 6 s caught');
const h0 = mk(hookStyle(true), { ...empty, hook: { from: 0, to: 4 } });
ok(h0.hook === null && h0.sfx.some((s) => s.name === 'boom' && near(s.at, w(4).s, 1e-6)), 'the hook is at the beginning of the clip: no pull, "boom" is still at the end');

// ---- checkProposal: hook / quote / hookText ---------------------------------------------------------------------------
const hs = hookStyle(true);
let cp = checkProposal({ ...empty, hook: { from: 5, to: 9 } }, words, hs);
ok(!cp.errors.length && cp.clean.hook.from === 5, 'hook is good');
cp = checkProposal({ ...empty, hook: { from: 0, to: 14 } }, words, hs);
ok(cp.errors.some((e) => e.includes('it\'s over four seconds')), 'hook\'s too long. MaxSec is down');
cp = checkProposal({ ...empty, drop: [{ from: 6, to: 6, reason: 'retake' }], hook: { from: 5, to: 9 } }, words, hs);
ok(cp.errors.some((e) => e.includes('the section is omitted')), 'hook contains the word abandoned');
cp = checkProposal({ ...empty, notes: 'Leave the greeting' }, words, hs);
ok(!cp.errors.length && cp.clean.hook?.to === 9, 'read "HOOK: [5] - [9]" in the notes');
cp = checkProposal(empty, words, hs);
ok(cp.errors.some((e) => e.includes('it\'s missing the hook')), 'the hook type that\'s missing →');
const qst = baseStyle({ look: { quote: { dimTo: 0.35, blurPx: 8, dimIn: 0.8, wordStagger: 0.12 } } });
cp = checkProposal({ ...empty, notes: 'QUOTE: [10]-[14]' }, words, qst);
ok(!cp.errors.length && cp.clean.quote.from === 10, 'read "QUOTE: [10]-[14]" in the notes');
const mst = baseStyle({ hook: { pullToFront: true, maxSec: 2, repeatInPlace: false, text: { maxChars: 24, until: 2 } } });
cp = checkProposal({ ...empty, hook: { from: 5, to: 7 }, hookText: '♪ Three days is enough ♪' }, words, mst);
ok(!cp.errors.length && cp.clean.hookText === '♪ Three days is enough ♪', 'hookText ≤ 24 characters (excluding *) valid');
cp = checkProposal({ ...empty, hook: { from: 5, to: 7 }, hookText: 'This baby is a virus, and he\'s got money' }, words, mst);
ok(cp.errors.some((e) => e.includes('hookText')), 'hookText is too long, caught');
ok(JSON.stringify(hookTextParts('♪ Three days is enough ♪')) === JSON.stringify([{ t: '3 days', hi: true }, { t: ' LÀ XONG', hi: false }]), 'separating the hookText keyword');
const pt = buildPrompt({ words, style: { ...mst, guide: 'g', zoom: mst.zoom }, duration: dur });
ok(pt.includes('"hook": {"from"') && pt.includes('"hookText"'), 'the cut prompt has a hook + hookText field when type is needed');
ok(!buildPrompt({ words, style: { ...baseStyle(), guide: 'g' }, duration: dur }).includes('"hook"'), 'normal type: prompt without hook field');

// quote → EDL
const qe = mk({ ...qst, look: { quote: { dimTo: 0.35, blurPx: 8, dimIn: 0.8, wordStagger: 0.12 } } }, { ...empty, quote: { from: 10, to: 14 } });
ok(qe.quote && near(qe.quote.start, w(10).s, 1e-6) && qe.quote.dimTo === 0.35 && v(qe).ok, 'quote to EDL (source + dimTo/blurPx/dimIn), is valid');

// ---- maxSec ---------------------------------------------------------------------------------------------------------
ok(maxSecRequest({ maxSec: 20 }, 18.4) === null, 'maxSec 20: release 18.4 s → reach, no more questions');
const msr = maxSecRequest({ maxSec: 20 }, 24.0);
ok(!!msr && msr.includes('24,0') && msr.includes('≥ 4,0'), 'maxSec 20: output 24.0 s → request "drop ≥ 4.0 seconds"');
ok(maxSecRequest({}, 99) === null, 'it\'s like no maxSec: never ask again');
ok(loadStyle('meo-15s').maxSec === 20 && loadStyle('meo-15s').target === 15, 'meo-15s: target 15, maxSec 20');

// ---- graphics: filter type, pins, step bars ----------------------------------- and the other two are all in the same order
const gw = 'the price of the RTX 5060 is about nine and a half million. Step one, open the app'.split(' ').map((x, i) => ({ i, w: x, s: i * 0.5, e: i * 0.5 + 0.4 }));
const all = () => true;
let gc = checkGraphics({ graphics: [{ type: 'bar_chart', at: 0, until: 5, items: [{ label: 'a', value: 9.5, word: 4 }, { label: 'b', value: 5060, word: 2 }] }] }, gw, all, [9.5, 5060], ['sticker']);
ok(gc.errors.some((e) => e.includes('without bar_chart')) && !gc.clean.length, 'types ["sticker"]: bar_chart is captured');
ok(!buildGraphicsPrompt({ words: gw, exclude: new Set(), style: { name: 'q', guide: 'g', graphics: { perMinute: [1, 3], types: ['sticker'] } } }).includes('bar_chart: 2'), 'the prompt graph lists only the type of the type');
ok(!buildGraphicsPrompt({ words: gw, exclude: new Set(), style: { name: 'q', guide: 'g', graphics: { perMinute: [1, 3] } } }).includes('hardware review'), 'the graphics prompt no longer has the phrase "hardware review"');
const gk = [{ start: 0, end: 12 }];
const gst = { graphics: { pinFirst: true, zoom: null, sfxBig: 'whoosh', sfxGainDb: -16 } };
const pinned = compileGraphics({ plan: [{ type: 'title_card', at: 0, until: 3, estimate: false, data: { title: 'The point' } }, { type: 'title_card', at: 8, until: 10, estimate: false, data: { title: 'Khác' } }], words: gw, keep: gk, style: gst });
ok(pinned.graphics.length === 1 && pinned.graphics[0].data.pin && near(pinned.graphics[0].end, 12, 1e-6), 'pinFirst: the first card is shown to all clips (clear 14 s), other large cards are dropped');
const pw = layoutGraphics(pinned.graphics, gk, { step: 0.25, boxes: [] }, 1300);
ok(!pw.length && pinned.graphics[0].box.y === 192 && !graphicsErrors({ keep: gk, graphics: pinned.graphics }).length, 'pin card located at the edge above the safe zone (y 192), valid');
const steps = compileGraphics({ plan: [7, 11, 15].map((a, k) => ({ type: 'title_card', at: a, until: a + 2, estimate: false, data: { kicker: `What is it? ${k + 1}`, title: 'x' } })), words: gw, keep: gk, style: { graphics: { zoom: null, sfxBig: null } } });
ok(JSON.stringify(stepTimes({ keep: gk, graphics: steps.graphics })) === JSON.stringify(steps.graphics.map((g) => +g.start.toFixed(3))), `step by step: ${steps.graphics.length} marked with the "N" tag`);

// the end of a block holds later than the whisper pattern of the first line (cut by silence): the graphics/zoom/sfx pattern must still be in keep
const lateKeep = [{ start: 0, end: 2 }, { start: 3.53, end: 8 }]; // the letter 7 ("step") starts 3.5 s, the section holds from 3.53 s
const lg = compileGraphics({ plan: [{ type: 'title_card', at: 7, until: 9, estimate: false, data: { kicker: 'The first one', title: 'x' } }], words: gw, keep: lateKeep, style: { graphics: { zoom: 1.05, sfxBig: 'click', sfxGainDb: -11 } } });
ok(lg.graphics.length === 1 && lg.graphics[0].data.at >= 3.53 && lg.zooms[0].at >= 3.53 && lg.sfx[0].at >= 3.53, `the graphics/zoom/sfx pattern is clamped to the holding section (${lg.graphics[0]?.data.at} s ≥ 3.53 s), not falling out`);

// ---- subtitles of 14 look: script running, correct element
ok(listStyles().length === 14 && listStyles().every((id) => LOOKS[id]), '14 cards of each type, each with a look');
for (const id of listStyles()) {
  const st = loadStyle(id);
  const lk = JSON.stringify(st.look || null); const mine = JSON.stringify(LOOKS[id]);
  if (st.look) ok(lk === mine, `${id}: LOOKS matches the "look" block of the style card`);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reelfactory-styles-'));
const runScene = (html) => {
  const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  const calls = { set: 0, fromTo: 0, to: 0 };
  const tl = { set: () => { calls.set++; return tl; }, fromTo: () => { calls.fromTo++; return tl; }, to: () => { calls.to++; return tl; }, seek: () => tl };
  const el = { style: {}, querySelectorAll: () => [], querySelector: () => el, setAttribute() {}, dataset: {}, className: '' };
  const fn = new Function('gsap', 'document', 'window', 'VideoScene', js);
  let def = null;
  fn({ timeline: () => tl, utils: { toArray: () => [1, 2, 3] } }, { getElementById: () => el }, {}, { define: (d) => { def = d; } });
  if (def) { def.render(0.5); def.render(3.2); }
  return calls;
};
const sceneEdl = (styleId, extra = {}) => ({ ...mk(baseStyle({ captions: { style: styleId, maxWords: 3, position: 'lower' } }), empty), ...extra });
for (const id of listStyles()) {
  const st = loadStyle(id);
  const extra = {};
  if (id === 'cau-noi-hay') extra.quote = { start: w(10).s, end: w(14).e, dimTo: 0.35, blurPx: 8, dimIn: 0.8 };
  if (id === 'meo-15s') extra.hookText = { text: '♪ Three days is enough ♪', until: 2 };
  const e = sceneEdl(id, extra);
  const dir = path.join(tmp, id);
  let r; let html = '';
  try { r = writeCaptionScene(e, dir, { style: st }); html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'); } catch (err) { ok(false, `${id}- Set the scene ${err.message}`); continue; }
  let calls;
  try { calls = runScene(html); } catch (err) { ok(false, `${id}The script is wrong ${err.message}`); continue; }
  const want = { 'ban-tin-nhanh': ['id="tbar"', 'TIN NÓNG'], 'huong-dan-buoc': ['class="ch"'], 'cau-noi-hay': ['id="quote"', '“'], 'meo-15s': ['id="hooktext"', 'I\'m not going to tell you'], 'vlog-nhe': ['-webkit-text-stroke: 3px', '0 3px 10px rgba(0,0,0,.45)'], 'podcast-trich-doan': ["'Montserrat'"] }[id] || [];
  ok(r.cards > 0 && calls.set > 0 && want.every((x) => html.includes(x)), `${id}Subtitles ${r.cards} the card, ${calls.set + calls.fromTo + calls.to} the timeline command${want.length ? 'Yes, you did ' + want.join(' + ') : ''}`);
}
// quote: subtitles are usually turned off while the keyword is present
const qEdl = sceneEdl('cau-noi-hay', { quote: { start: w(10).s, end: w(14).e, dimTo: 0.35, blurPx: 8, dimIn: 0.8 } });
const qr = writeCaptionScene(qEdl, path.join(tmp, 'q2'), { style: loadStyle('cau-noi-hay') });
ok(qr.quote && qr.cards < captionCards(qEdl).length, `♪ I'm not going to stop ♪ ${captionCards(qEdl).length - qr.cards} subtitle tag usually during keystroke presentation`);
fs.rmSync(tmp, { recursive: true, force: true });

console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
