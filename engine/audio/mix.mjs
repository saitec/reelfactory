// Mix the audio to scene/audio.json and then paste it into MP4 (ffmpeg).
// music (style) + sfx (adelay) + voice reading → sidechain music → loudnorm −14 LUFS 2 turns
// → AAC 192k stereo 48 kHz, cut to the correct image length.
//
// Gain (dB) relative to the "standard level" of each class: music and voice standardized RMS −16 dBFS, sfx peak −1 dBFS.
// 0 dB music = equal to reading voice. Default: music −6 (no words) · −12 (words), sfx −6, vowel 0.
import fs from 'node:fs';
import path from 'node:path';
import { run, probe } from '../lib.mjs';
import { SFX_NAMES, writeSfx } from './sfx.mjs';
import { MUSIC_STYLES, writeMusic } from './music.mjs';
import { synthVoice, detectLang } from './voice.mjs';
import { voiceEngine, defaultVoiceFor } from './prefs.mjs';
import { hashStr } from './dsp.mjs';

export const TARGET_LUFS = -14;

/* * Read + check scene/audio.json. Return null if there is no file. Error if the code is wrong. */
export function loadAudioSpec(sceneDir) {
  const f = path.join(sceneDir, 'audio.json');
  if (!fs.existsSync(f)) return null;
  let spec;
  try { spec = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`audio.json is not a valid JSON: ${e.message}`); }
  return validateAudioSpec(spec);
}

/* * Point 1 audio spec (same as audio.json) */
export function validateAudioSpec(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('audio.json must be an object');
  const errs = [];
  if (spec.music) {
    if (!MUSIC_STYLES.includes(spec.music.style)) errs.push(`music.style "${spec.music.style}"no (there are: ${MUSIC_STYLES.join(', ')})`);
  }
  (spec.sfx || []).forEach((s, i) => {
    if (!SFX_NAMES.includes(s.name)) errs.push(`sfx[${i}].name "${s.name}"no (there are: ${SFX_NAMES.join(', ')})`);
    if (!(typeof s.t === 'number' && s.t >= 0)) errs.push(`sfx[${i}].t must be the number of seconds ≥ 0`);
  });
  const lines = spec.voice?.lines || [];
  lines.forEach((l, i) => {
    if (!(typeof l.t === 'number' && l.t >= 0)) errs.push(`voice.lines[${i}].t must be the number of seconds ≥ 0`);
    if (!String(l.text || '').trim()) errs.push(`voice.lines[${i}].text is blank`);
  });
  if (errs.length) throw new Error('audio.json sai: ' + errs.join('; '));
  return spec;
}

async function ff(args, what, durS = 60) {
  // ffmpeg sometimes hangs in graph sidechain → limit of 3 minutes, try again once
  let r;
  // hangs infrequently (~1/12 times, ffmpeg 9 on Windows): wait for a short duration of the video and try again, up to 3 times
  const timeoutMs = Math.round(30000 + durS * 1500);
  for (let i = 0; i < 3; i++) {
    r = await run('ffmpeg', ['-y', '-hide_banner', '-nostats', '-nostdin', '-filter_complex_threads', '1', ...args], { stdio: ['ignore', 'pipe', 'pipe'], timeoutMs });
    if (r.code === 0) break;
  }
  if (r.code !== 0) throw new Error(`${what} the error: ${r.out.slice(-800)}`);
  return r.out;
}
function parseLoudnorm(out) {
  const m = out.match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (!m) throw new Error('I can\'t read the results of loudnorm');
  return JSON.parse(m[0]);
}
/* * The built-in loudness (LUFS) + true peak (dBTP) of a file. */
export async function measureLoudness(file) {
  const r = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0', '-af', `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11:print_format=json`, '-f', 'null', '-']);
  const j = parseLoudnorm(r.out);
  return { lufs: Number(j.input_i), truePeak: Number(j.input_tp), lra: Number(j.input_lra) };
}

/* *
 * Set the correct length of WAV mix file `duration` seconds. workDir: where sfx/music/sound output is cached.
 * Paying back {waves, warnings, voice:
 */
export async function buildMix(sceneDir, { duration, workDir, log = console.log, seedKey, spec: given } = {}) {
  const spec = given ? validateAudioSpec(given) : loadAudioSpec(sceneDir);
  if (!spec) throw new Error('There is no scene/audio.json');
  fs.mkdirSync(workDir, { recursive: true });
  const warnings = [];
  const warn = (w) => { warnings.push(w); log('The sound of the bell ringing ' + w); };
  const inputs = [], chains = [], mixLabels = [];
  const addInput = (file) => { inputs.push('-i', file); return inputs.length / 2 - 1; };
  const fmt = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';

  // voice reading
  const lines = (spec.voice?.lines || []).slice().sort((a, b) => a.t - b.t);
  let voice = [];
  if (lines.length) {
    // missing speaker → default voice in the language of the word (with Vietnamese → Haidang sign, otherwise af_heart);
    // missing engine → derived from voice name (af_heart → kokoro, edge:... → edge, remaining vieneu; missing machine then edge-tts)
    const speaker = spec.voice.speaker || defaultVoiceFor(detectLang(lines.map((l) => l.text).join(' ')));
    const ve = spec.voice.engine ? { engine: spec.voice.engine, speaker } : voiceEngine(speaker);
    voice = await synthVoice(lines, workDir, { engine: ve.engine, voice: ve.speaker, log });
    voice.forEach((v, i) => {
      const end = v.t + v.dur, next = i + 1 < voice.length ? voice[i + 1].t : duration;
      if (end > next + 0.05) warn(`the word "${v.text}"long ${v.dur.toFixed(2)}s, from ${v.t}S is coming ${end.toFixed(2)}S, move over ${i + 1 < voice.length ? `the following sentence (${next}s)` : `the video is over${duration.toFixed(2)}s)`}- Pull the line or move the mould.`);
    });
  }
  const vGain = spec.voice?.gain ?? 0;
  const vLabels = voice.map((v, i) => {
    const k = addInput(v.file);
    chains.push(`[${k}:a]${fmt},adelay=${Math.round(v.t * 1000)}:all=1,volume=${vGain}dB[v${i}]`);
    return `[v${i}]`;
  });

  // ♪ music
  if (spec.music) {
    const seed = spec.music.seed ?? (hashStr(seedKey || sceneDir) % 997) + 1;
    const mf = path.join(workDir, `music-${spec.music.style}-${seed}-${duration.toFixed(3)}.wav`);
    if (!fs.existsSync(mf)) writeMusic(spec.music.style, mf, duration, seed);
    const k = addInput(mf);
    const g = spec.music.gain ?? (vLabels.length ? -12 : -6);
    chains.push(`[${k}:a]${fmt},volume=${g}dB,apad,atrim=0:${duration.toFixed(4)}[mus]`);
    if (vLabels.length) {
      chains.push(`${vLabels.join('')}amix=inputs=${vLabels.length}:normalize=0:duration=longest,apad,atrim=0:${duration.toFixed(4)},asplit=2[vbus][vkey]`); // same length as the music: avoid sidechains waiting for each other that hang
      chains.push(`[mus][vkey]sidechaincompress=threshold=0.05:ratio=3:attack=25:release=450:makeup=1[musd]`);
      mixLabels.push('[musd]', '[vbus]');
    } else mixLabels.push('[mus]');
  } else mixLabels.push(...vLabels);

  // noise
  (spec.sfx || []).forEach((s, i) => {
    if (s.t >= duration) { warn(`sfx "${s.name}"in the ${s.t}s is outside the video (${duration.toFixed(2)}s), omitted`); return; }
    const seed = s.seed ?? i + 1;
    const f = path.join(workDir, `sfx-${s.name}-${seed}.wav`);
    if (!fs.existsSync(f)) writeSfx(s.name, f, seed);
    const k = addInput(f);
    chains.push(`[${k}:a]${fmt},adelay=${Math.round(s.t * 1000)}:all=1,volume=${s.gain ?? -6}dB[s${i}]`);
    mixLabels.push(`[s${i}]`);
  });
  if (!mixLabels.length) throw new Error('audio.json has no music, sfx or lyrics');

  // float, unstandardised) is the correct duration
  const pre = path.join(workDir, 'premix.wav');
  const graph = [...chains, `${mixLabels.join('')}amix=inputs=${mixLabels.length}:normalize=0:duration=longest,apad,atrim=0:${duration.toFixed(4)}[out]`].join(';');
  await ff([...inputs, '-filter_complex', graph, '-map', '[out]', '-t', duration.toFixed(4), '-ar', '48000', '-c:a', 'pcm_f32le', pre], 'mixing sound', duration);

  // loudnorm 2 turns → −14 LUFS
  const m = parseLoudnorm(await ff(['-i', pre, '-af', `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11:print_format=json`, '-f', 'null', '-'], 'measuring loudness', duration));
  const wav = path.join(workDir, 'mix.wav');
  await ff(['-i', pre, '-af', `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,atrim=0:${duration.toFixed(4)}`,
    '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', wav], 'standardized loudness', duration);
  return { wav, warnings, voice: voice.map(({ t, text, spoken, dur }) => ({ t, text, spoken, dur })) };
}

/* * WAV to MP4: keep the image (-c:v copy), AAC 192k stereo 48 kHz, cut to the correct length of the image. */
export async function muxAudio(videoIn, wav, outFile, duration) {
  const tmp = outFile.replace(/\.mp4$/i, '.mux.tmp.mp4');
  await ff(['-i', videoIn, '-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-t', duration.toFixed(4), '-movflags', '+faststart', tmp], 'I\'m going to play the audio on MP4', duration);
  fs.renameSync(tmp, outFile);
  return outFile;
}

export async function videoDuration(file) {
  const info = await probe(file);
  const v = info?.streams?.find((s) => s.codec_name === 'h264') || info?.streams?.[0];
  const [fa, fb] = String(v?.r_frame_rate || '0/1').split('/').map(Number);
  const fps = fa / (fb || 1);
  const d = Number(v?.nb_frames) > 0 && fps > 0 ? Number(v.nb_frames) / fps : Number(info?.format?.duration);
  if (!(d > 0)) throw new Error('I can\'t read the video length: ' + file);
  return d;
}

/* *
 * Mix according to sceneDir/audio.json (or `spec` inject) and plug in `silentMp4` → `outMp4`. workDir is the default <out folder>/audio.
 * Paying off {ok, file, lufs, truePeak, warnings, voice }.
 */
export async function addAudio(sceneDir, silentMp4, outMp4, { workDir, log = console.log, seedKey, spec } = {}) {
  const duration = await videoDuration(silentMp4);
  workDir = workDir || path.join(path.dirname(outMp4), 'audio');
  const mix = await buildMix(sceneDir, { duration, workDir, log, spec, seedKey: seedKey || path.basename(path.dirname(path.resolve(sceneDir))) });
  await muxAudio(silentMp4, mix.wav, outMp4, duration);
  const L = await measureLoudness(outMp4);
  log(`the sound: ${L.lufs.toFixed(1)} LUFS, the top ${L.truePeak.toFixed(1)} dBTP, ${duration.toFixed(2)}s${mix.voice.length ? `, ${mix.voice.length} the word` : ''}`);
  return { ok: true, file: outMp4, ...L, warnings: mix.warnings, voice: mix.voice };
}
