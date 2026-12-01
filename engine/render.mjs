#!/usr/bin/env node
// node engine/render.mjs <sceneDir> -o out.mp4 [--audio nhac.mp3] [--quality draft|looks|delivery]
// MP4 H.264 30fps via HyperFrames, sized according to the #root of the scene (1080x1920 or other frame: engine/ratio.mjs). --audio: attach an audio file (sound/music) after rendering the image.
// - Yes, you did <sceneDir>/audio.json automatically mixes music + sfx + words (engine/audio/) and pairs; the voiceless version is stored in out.silent.mp4.
// Key such as preview.mjs: REELFACTORY_JAIL (remove code 2 if scene/file is out /--audio outside jail), CSP, Chromium wireless
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncLib, lintScene, runHF, run, parseArgs, probe } from './lib.mjs';
import { fontCheck } from './fontcheck.mjs';
import { loadAudioSpec, addAudio } from './audio/mix.mjs';
import { applyAudioPrefs } from './audio/prefs.mjs';
import { assertJail, withCsp, offlineEnv, lockEngine, JailError } from './sandbox.mjs';

export async function render(sceneDir, outFile, { audio, audioPrefs, quality = 'looks', log = console.log, restricted = !!process.env.REELFACTORY_JAIL, expect = null } = {}) {
  sceneDir = path.resolve(sceneDir);
  outFile = path.resolve(outFile || path.join(sceneDir, 'out.mp4'));
  assertJail([sceneDir, outFile, audio && path.resolve(audio)]);
  if (!fs.existsSync(path.join(sceneDir, 'index.html'))) return { ok: false, errors: [`I can't see ${path.join(sceneDir, 'index.html')}`] };
  syncLib(sceneDir);
  const lint = lintScene(sceneDir, { restricted, expect });
  const lock = lockEngine(restricted);
  for (const w of lint.warnings) log('A word of caution: ' + w);
  if (lint.errors.length) {
    for (const e of lint.errors) log('The answer: ' + e);
    return { ok: false, errors: lint.errors };
  }
  const { width, height } = lint.meta;
  if (!expect && (width !== 1080 || height !== 1920)) log(`size ${width}x${height} (Not 9:16 by default)`);
  // scene/audio.json (music + sfx + self-synthesized lyrics) → render the image to out.silent.mp4 and then mix + paste it into out.mp4.
  // --audio file (straight up one file) is given priority over audio.json.
  let audioSpec = null;
  if (!audio) {
    // audioPrefs (job's option: {music, voice, sfx, fallbackStyle}) overwrites the audio.json; without the audio. json and with the fallback music it still has sound
    try { audioSpec = applyAudioPrefs(loadAudioSpec(sceneDir), audioPrefs); } catch (e) { log('The answer: ' + e.message); return { ok: false, errors: [e.message] }; }
  }
  const silent = audio ? outFile.replace(/\.mp4$/i, '.video.mp4') : audioSpec ? outFile.replace(/\.mp4$/i, '.silent.mp4') : outFile;
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  let lastPct = -1;
  const fcP = process.env.VIDEOAI_FONTCHECK !== '0' ? fontCheck(sceneDir, { log }) : Promise.resolve(null);
  const r = await withCsp(sceneDir, () => runHF(['render', sceneDir, '-o', silent, '-f', '30', '-q', quality], {
    cwd: sceneDir,
    env: offlineEnv(lock),
    onLine: (l) => {
      const m = l.match(/^@hf-progress (.*)$/);
      if (m) {
        try {
          const p = JSON.parse(m[1]);
          const bucket = Math.floor(p.pct / 10);
          if (bucket !== lastPct) { lastPct = bucket; log(`render ${p.pct}% ${p.code}${p.total ? ` ${p.done}/${p.total}` : ''}`); }
        } catch {}
      } else if (/error|lỗi|fail/i.test(l) && !l.includes('[INFO]')) log(l);
    },
  }), lock);
  const fc = await fcP;
  if (r.code !== 0 || !fs.existsSync(silent)) {
    log(r.out.slice(-3000));
    return { ok: false, errors: ['Hyperframes render error (code is not available) ' + r.code + ')'] };
  }
  if (audio) {
    // Audio mount: image integrity, AAC 192k, cut to the length of the image.
    const a = await run('ffmpeg', ['-y', '-v', 'error', '-i', silent, '-i', path.resolve(audio), '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', outFile]);
    if (a.code !== 0) return { ok: false, errors: ['audio matching error: ' + a.out.slice(-500)] };
    fs.rmSync(silent, { force: true });
  }
  let audioRes = null;
  if (audioSpec) {
    try { audioRes = await addAudio(sceneDir, silent, outFile, { log, spec: audioSpec }); }
    catch (e) { log('WARNING: sound mixing is wrong, keep video silent: ' + e.message); fs.copyFileSync(silent, outFile); audioRes = { ok: false, error: e.message }; }
  }
  const info = await probe(outFile);
  const v = info?.streams?.find((s) => s.codec_name === 'h264') || info?.streams?.[0];
  log(`out: ${outFile}  ${v?.codec_name} ${v?.width}x${v?.height} ${v?.r_frame_rate} ${(+info?.format?.duration).toFixed(2)}s`);
  return { ok: true, file: outFile, probe: info, fonts: fc ? fc.issues : null, audio: audioRes };
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  if (!pos[0]) { console.error('Use: node engine/render.mjs <sceneDir> -o out.mp4 [--audio file] [--quality draft|looks|delivery]'); process.exit(2); }
  const t0 = Date.now();
  let res;
  try { res = await render(pos[0], opt.o || opt.out, { audio: opt.audio, quality: opt.quality || 'looks' }); } catch (e) {
    if (e instanceof JailError) { console.error('The answer: ' + e.message); process.exit(2); }
    throw e;
  }
  console.log(`${res.ok ? 'OK' : 'FAIL'} after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  process.exit(res.ok ? 0 : 1);
}
