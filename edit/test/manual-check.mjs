#!/usr/bin/env node
// Manual edit (edit/manual.mjs), server-free: schema is closed, subtitle line (add/separate/remove), patch to EDL
// (which class to rebuild), keep the manual adjustment when rebuilding EDL. If a port is available, check REST on the running server:
// schema wrong → 400, origin wrong → 403, id wrong → 404, content-type wrong → 415, JSON wrong → 400 music uploaded wrong format → 415.
// node edit/test/manual-check.mjs [port] [editId is created]
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseManual, buildLines, lineTokens, lineText, applyPatch, applyManual, currentLines, cutSig } from '../manual.mjs';
import { validateEdl } from '../edl.mjs';
import { captionCards } from '../captions-hf.mjs';

let fails = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
const throws = (f, code, re) => { try { f(); return false; } catch (e) { return (code == null || e.code === code) && (!re || re.test(e.message)); } };

// ---- schema ----
check(throws(() => parseManual({}), 400, /rỗng/), 'the patch is empty → 400');
check(throws(() => parseManual({ foo: 1 }), 400), 'the original code is 400');
check(throws(() => parseManual({ music: { gainDb: 5 } }), 400, /music\.gainDb/), 'music +5 dB (ceiling 0) → 400 plus field guidance');
check(throws(() => parseManual({ music: { source: '../../etc/passwd' } }), 400), 'the source of the music is a path → 400');
check(throws(() => parseManual({ music: { source: 'upload:../x.mp3' } }), 400), 'upload has ../ → 400');
check(throws(() => parseManual({ captions: { lines: [{ start: 0, end: 1, text: 'a', x: 1 }] } }), 400), 'strange line with a code → 400');
check(throws(() => parseManual({ captions: { look: 'khong-co' } }), 400), 'it looks strange');
check(throws(() => parseManual({ zooms: { remove: [-1] } }), 400), 'zoom negative → 400');
check(throws(() => parseManual({ voice: { gainDb: 40 } }), 400), 'voice +40 dB → 400');
check(!throws(() => parseManual({ music: { gainDb: -28, duck: false } })), 'patch is valid');

// Subtitles by
check(JSON.stringify(lineTokens('* The price * rises * Double')) === JSON.stringify([{ w: 'Giá', hi: true }, { w: 'increase', hi: false }, { w: 'hurry up!', hi: true }, { w: 'two of them', hi: true }]), 'I\'m not going to say anything');
check(lineText([{ w: 'a', hi: true }, { w: 'b', hi: false }]) === '*a* b', 'I\'m going to re-combine the key');
const prev = [{ start: 0, end: 1, words: [{ w: 'xin', o: 0, hi: false }, { w: '- Hi, how are you?', o: 0.5, hi: false }] }];
const L = buildLines([{ start: 0, end: 1, text: '♪ Hello, everybody ♪' }], prev, 10);
check(L[0].words[1].o === 0.5 && L[0].words[1].hi && L[0].words[2].o > 0.5 && L[0].words[3].o < 1, 'keep the old pattern, and the new one will be evenly split in the line');
check(throws(() => buildLines([{ start: 0, end: 1, text: 'a' }, { start: 0.5, end: 2, text: 'b' }], [], 10), 400, /đè/), 'two lines overlapping → 400');
check(throws(() => buildLines([{ start: 2, end: 2.05, text: 'a' }], [], 10), 400), 'the current < 0.1 s → 400');
check(throws(() => buildLines([{ start: 12, end: 13, text: 'a' }], [], 10), 400, /sau cuối/), 'line after the end of video → 400');
const sorted = buildLines([{ start: 3, end: 4, text: 'sau' }, { start: 1, end: 2, text: 'first of all,' }], [], 10);
check(sorted[0].words[0].w === 'first of all,', 'the dispatch lines are sorted by time');

// ---- press on the fake EDL ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reeledit-man-'));
const music = path.join(tmp, 'm.wav'); fs.writeFileSync(music, 'x');
const words = ['Giá', 'VGA', 'increase', 'hurry up!', 'I\'m going to double.', 'Mua', 'ngay', 'I\'m going to go.'].map((w, i) => ({ i, w, start: 1 + i * 0.5, end: 1.4 + i * 0.5 }));
const edl = {
  version: 1, id: 't', createdAt: new Date().toISOString(), style: 'sach-gon',
  source: { file: 'x.mp4', sha256: '0'.repeat(64), size: 1, duration: 10, startTime: 0, fps: 30, vfr: false, rotation: 0, width: 1920, height: 1080, codec: 'h264', hdr: false, hasAudio: true },
  proxy: { file: 'x.mov', width: 1920, height: 1080, fps: 30, audioRate: 48000 },
  output: { width: 1080, height: 1920, fps: 30, audioRate: 48000, lufs: -14 },
  keep: [{ start: 0.5, end: 6 }], removed: [], reframe: { mode: 'center' },
  zooms: [{ at: 1.2, dur: 1, scale: 1.2, kind: 'punch' }, { at: 3.1, dur: 1, scale: 1.1, kind: 'push' }],
  captions: { style: 'sach-gon', renderer: 'hyperframes', maxWords: 3, position: 'lower', words, highlights: [1] },
  sfx: [{ at: 1.2, name: 'whoosh', gainDb: -6 }],
  music: { file: music, gainDb: -22, duckDb: 10, fadeOut: 1.5 },
  graphics: [], hook: null, hookText: null, quote: null, audio: { crossfadeMs: 20, keepSourceAudio: true },
};
check(validateEdl(edl, { checkFiles: false }).ok, 'The old EDL is still valid');
const state = { style: 'sach-gon', music, draft: false };
const lines0 = currentLines(edl);
check(lines0.length >= 2 && lines0[0].words.some((w) => w.hi), 'the current line is from the automatic type group, with stressed letters');
// correct two lines + sum
const edited = lines0.map((l) => ({ start: l.start, end: l.end, text: lineText(l.words) }));
edited[0].text = 'The price of the graphics card';
edited[1].text = edited[1].text + ' there you go';
const a = applyPatch(edl, state, { captions: { lines: edited }, music: { gainDb: -28, duck: false }, zooms: { remove: [0] } }, { dir: tmp });
check(a.redo.layer && a.redo.mix && a.redo.base, 'edit + music + zoom → rebuild the text, sound, background');
check(a.edl.music.gainDb === -28 && a.edl.music.duckDb === 0, 'music -28 dB, off ducking (duckDb 0)');
check(a.edl.zooms.length === 1 && a.edl.zooms[0].at === 3.1, 'zoom in on the zero');
check(validateEdl(a.edl, { checkFiles: false }).ok, 'EDL after hand adjustment valid');
const cards = captionCards(a.edl);
check(cards[0].words.map((w) => w.w).join(' ') === 'Price of graphics card' && cards[0].words[1].hl === true, 'the hand-corrected typeface (letter + stress)');
const b = applyPatch(edl, state, { music: { gainDb: -30 } }, { dir: tmp });
check(!b.redo.layer && !b.redo.base && b.redo.mix, 'just change the music → just remix');
const c = applyPatch(edl, state, { captions: { highlights: false } }, { dir: tmp });
check(c.redo.layer && !c.redo.mix && c.edl.captions.hiOff, 'off the key → just the class');
check(throws(() => applyPatch(edl, state, { music: { gainDb: -22 } }, { dir: tmp }), 400, /không có gì khác/), 'the patch is identical to the original → 400');
check(throws(() => applyPatch(edl, state, { zooms: { remove: [5] } }, { dir: tmp }), 400), 'zoom out is not → 400');
check(throws(() => applyPatch(edl, state, { music: { source: 'upload:music-up-1.mp3' } }, { dir: tmp }), 400, /chưa tải/), 'music not yet uploaded → 400');
check(throws(() => applyPatch(edl, { ...state, draft: true }, { captions: { highlights: false } }, { dir: tmp }), 409), 'subtitles by:');
const none = applyPatch(edl, state, { music: { source: 'none' } }, { dir: tmp });
check(none.edl.music === null && none.music === null, 'cut the music');
const syn = applyPatch(edl, state, { music: { source: 'synth:chill' } }, { dir: tmp });
check(syn.edl.music && fs.existsSync(syn.edl.music.file) && syn.edl.music.start === 0, 'I\'m switching to chill synth');
// rebuild EDL (word correction): keep your hands aligned
const rebuilt = JSON.parse(JSON.stringify(edl));
const w1 = applyManual(rebuilt, a.manual);
check(rebuilt.captions.lines && rebuilt.music.duckDb === 0 && rebuilt.zooms.length === 1 && !w1.length, 'rebuild the same cut: keep the manual line, music, zoom off');
const recut = JSON.parse(JSON.stringify(edl)); recut.keep = [{ start: 0.5, end: 4 }];
const w2 = applyManual(recut, a.manual);
check(!recut.captions.lines && w2.length === 1 && cutSig(recut) !== a.manual.lines.sig, 'section change: omit manual alignment (wrong old mark), with warning');
fs.rmSync(tmp, { recursive: true, force: true });

// ---- REST (server is running) ----
const PORT = Number(process.argv[2]);
const ID = process.argv[3];
if (PORT) {
  const HOST = `127.0.0.1:${PORT}`;
  const req = ({ method = 'POST', p, headers = {}, body }) => new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { Host: HOST, ...headers } }, (res) => {
      let d = ''; res.on('data', (x) => { d += x; }); res.on('end', () => resolve({ code: res.statusCode, body: d }));
    });
    r.on('error', (e) => resolve({ code: -1, body: e.message }));
    r.end(body);
  });
  const json = { 'Content-Type': 'application/json' };
  let r = await req({ p: '/api/edits/khong-co-dau/manual', headers: json, body: '{"voice":{"gainDb":2}}' });
  check(r.code === 404, `id is unusual → 404 (${r.code})`);
  r = await req({ method: 'GET', p: '/api/edits/khong-co-dau/manual' });
  check(r.code === 404, `GET id is strange → 404 (${r.code})`);
  r = await req({ p: '/api/edits/..%2F..%2Fetc/manual', headers: json, body: '{}' });
  check(r.code === 404, `id is ../ → 404 (${r.code})`);
  r = await req({ p: `/api/edits/${ID || 'x'}/manual`, headers: { ...json, Origin: 'https://evil.example' }, body: '{"voice":{"gainDb":2}}' });
  check(r.code === 403, `Origin is strange → 403 (${r.code})`);
  r = await req({ p: `/api/edits/${ID || 'x'}/music`, headers: { Origin: 'https://evil.example', 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': '10' }, body: '0123456789' });
  check(r.code === 403, `download music with Origin strange → 403 (${r.code})`);
  if (ID) {
    r = await req({ p: `/api/edits/${ID}/manual`, headers: { 'Content-Type': 'text/plain' }, body: '{"voice":{"gainDb":2}}' });
    check(r.code === 415, `Content-Type is not JSON → 415 (${r.code})`);
    r = await req({ p: `/api/edits/${ID}/manual`, headers: json, body: '{"voice":' });
    check(r.code === 400, `JSON is corrupted → 400 (${r.code})`);
    r = await req({ p: `/api/edits/${ID}/manual`, headers: json, body: '{"music":{"gainDb":12}}' });
    check(r.code === 400 && /music\.gainDb/.test(r.body), `wrong schema (music +12 dB) → 400 with field name (${r.code})`);
    r = await req({ p: `/api/edits/${ID}/manual`, headers: json, body: '{"zooms":{"remove":[999]}}' });
    check(r.code === 400, `zoom out is not → 400 sync, not 202 (${r.code})`);
    r = await req({ p: `/api/edits/${ID}/manual`, headers: json, body: '[1,2]' });
    check(r.code === 400, `the patch is array → 400 (${r.code})`);
    r = await req({ method: 'GET', p: `/api/edits/${ID}/manual` });
    const v = r.code === 200 ? JSON.parse(r.body) : null;
    check(!!v && Array.isArray(v.captions.lines) && typeof v.duration === 'number', `GET manual → 200 with subtitle line (${r.code}, ${v?.captions.lines.length} line)`);
    const B = 'mUsIcB0uNd';
    const mp = Buffer.from(`--${B}\r\nContent-Disposition: form-data; name="music"; filename="x.exe"\r\n\r\nMZ\r\n--${B}--\r\n`);
    r = await req({ p: `/api/edits/${ID}/music`, headers: { 'Content-Type': `multipart/form-data; boundary=${B}`, 'Content-Length': String(mp.length) }, body: mp });
    check(r.code === 415, `download the music tail .exe → 415 (${r.code})`);
    const bad = Buffer.from(`--${B}\r\nContent-Disposition: form-data; name="music"; filename="x.mp3"\r\n\r\nkhong phai mp3\r\n--${B}--\r\n`);
    r = await req({ p: `/api/edits/${ID}/music`, headers: { 'Content-Type': `multipart/form-data; boundary=${B}`, 'Content-Length': String(bad.length) }, body: bad });
    check(r.code === 422, `download "mp3" corrupted → 422 and deleted file (${r.code})`);
  }
}
console.log(fails ? `\n${fails} FAIL` : '\nAll the passes');
process.exit(fails ? 1 : 0);
