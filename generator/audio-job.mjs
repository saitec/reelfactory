// Famous for the video DESTINY: mix new sound with optional {music, voice, sfx} and merge it into old image (no reconstruction).
// Commonly used for CLI (`node cli.mjs audio`), REST (POST /api/jobs/:id/audio) and MCP (set_audio).
// out.mp4 is always the latest version; the previous version moves to versions/out-<n>.mp4 + versions/audio-<n>.json.
// out.silent.mp4 = original without sound (conserved).
// No reading yet but voice selection → AI writes 1-3 short sentences from brief.json/content (api → claude headless, as in "Rewrite script").
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import Anthropic from '@anthropic-ai/sdk';
import { readJob, jobDir, guidancePath, logTo, exportOutput } from './jobs.mjs';
import { resolveRewriteEngine } from './rewrite.mjs';
import { probe } from '../engine/lib.mjs';
import { addAudio, loadAudioSpec, videoDuration } from '../engine/audio/mix.mjs';
import { normalizeAudioPrefs, applyAudioPrefs, styleFromGuidance, voiceEngine, detectLang } from '../engine/audio/prefs.mjs';

const AI_TIMEOUT_MS = 90_000;
const busy = new Set();

function saveJob(id, patch) {
  const f = path.join(jobDir(id), 'job.json');
  const cur = JSON.parse(fs.readFileSync(f, 'utf8'));
  Object.assign(cur, patch, { updatedAt: new Date().toISOString() });
  fs.writeFileSync(f, JSON.stringify(cur, null, 2));
  return cur;
}
const hasAudioStream = async (f) => !!(await probe(f))?.streams?.some((s) => !s.width);

/* * The list of outputs: [{n, file, audio, createdAt, current?}] , the current (out.mp4) at the top. */
export function listVersions(id) {
  const dir = jobDir(id), vd = path.join(dir, 'versions'), job = readJob(id) || {};
  const meta = job.audioVersions || [];
  const out = [];
  if (fs.existsSync(path.join(dir, 'out.mp4'))) out.push({ n: meta.length ? Math.max(...meta.map((m) => m.n)) + 1 : 1, file: 'out.mp4', current: true, audio: job.audio || null, createdAt: job.audioAt || job.updatedAt });
  for (const m of [...meta].sort((a, b) => b.n - a.n)) if (fs.existsSync(path.join(vd, `out-${m.n}.mp4`))) out.push({ ...m, file: `versions/out-${m.n}.mp4` });
  return out;
}

/* * Ask the AI to write a short sentence | 'en' (default: guess from content). Returns [{t, text}]. */
export async function writeNarration(job, spec, duration, { log = () => {}, lang = detectLang(job.content) } = {}) {
  const en = lang === 'en';
  const dir = jobDir(job.id);
  const brief = fs.existsSync(path.join(dir, 'brief.json')) ? fs.readFileSync(path.join(dir, 'brief.json'), 'utf8').slice(0, 6000) : '';
  const g = fs.existsSync(guidancePath(job.templateId)) ? fs.readFileSync(guidancePath(job.templateId), 'utf8') : '';
  const s9 = (g.match(/##\s*9\.[^\n]*\n([\s\S]*?)(\n##\s|$)/) || [])[1] || '';
  const marks = (spec?.sfx || []).map((s) => `${s.t}s ${s.name}`).join(', ');
  const prompt = `Writing the Word ${en ? 'The world' : 'vietnamese'} for a vertical video ${duration.toFixed(1)} the second is done.
Returns a JSON block, with nothing added: {"lines":[{"t":<start second>,"text":"<line>"}]}

The rules:
- One to go ${duration > 12 ? 5 : 3} each sentence is a short one ${en ? '~2.7 words per second' : '~4.5 syllables a second'}: the sentence must be finished before the "t" and the next sentence before the second ${(duration - 0.3).toFixed(1)}.
- The first sentence starts in 0.1-0.6s ${marks || 'no, not really'}).
- Use only the ideas, numbers, brand names in the brief; no invented numbers. ${en ? 'Written in native-style natural English (the original content is translated into Vietnamese), the numbers are written in normal digits ($5, 12%, 2024).' : 'Vietnamese is full of symbols, numbers are written in normal numerals.'}
- There's a brand name/CTA, the last sentence says that.
${s9 ? `- Suggested tone of voice: ${s9.trim().slice(0, 600)}` : ''}

User content:
"""
${String(job.content || '').slice(0, 3000)}
"""
${brief ? `\nbrief.json (on-screen content container):\n${brief}` : ''}`;
  const engine = resolveRewriteEngine();
  if (!engine) throw new Error('No read and no AI configured to write words (ANTHROPIC_API_KEY or Claude Code).');
  log(`reading: Thanks to AI (${engine}It says...`);
  let text;
  try { text = engine === 'api' ? await viaApi(prompt) : await viaClaude(prompt); }
  catch (e) {
    // wrong API key (401/403) that the machine has Claude Code → try claude, like "Rewrite script"
    const { findClaude } = await import('./claude.mjs');
    if (engine === 'api' && (e.status === 401 || e.status === 403) && findClaude()) { log(`reading: firewall error ${e.status}, transferred to Claude Code`); text = await viaClaude(prompt); }
    else throw new Error('Who wrote the error message: ' + String(e.message).slice(0, 200));
  }
  const m = text.match(/\{[\s\S]*\}/);
  let lines;
  try { lines = JSON.parse(m?.[0] || '').lines; } catch { throw new Error('If you get a wrong JSON response, click try again'); }
  lines = (Array.isArray(lines) ? lines : []).filter((l) => typeof l?.t === 'number' && String(l.text || '').trim())
    .map((l) => ({ t: Math.max(0, Math.min(duration - 0.5, +l.t.toFixed(2))), text: String(l.text).trim().slice(0, 200) }));
  if (!lines.length) throw new Error('No one answers the phone');
  return lines;
}
async function viaApi(prompt) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: AI_TIMEOUT_MS });
  const msg = await client.messages.create({ model: process.env.REWRITE_MODEL || 'claude-haiku-5-5', max_tokens: 1000, messages: [{ role: 'user', content: prompt }] });
  return (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}
async function viaClaude(prompt) {
  const { spawnClaude } = await import('./claude.mjs');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'reelfactory-voice-'));
  const args = ['-p', '--output-format', 'json', '--permission-mode', 'default', '--tools', '', '--setting-sources', 'project', '--strict-mcp-config', '--no-session-persistence', '--max-turns', '2'];
  return new Promise((resolve, reject) => {
    const p = spawnClaude(args, { cwd, windowsHide: true, env: (({ ANTHROPIC_API_KEY, ...e }) => e)(process.env) });
    let out = '';
    const timer = setTimeout(() => { p.kill(); reject(new Error('Claude Code is too busy writing the reading')); }, AI_TIMEOUT_MS);
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer); fs.rm(cwd, { recursive: true, force: true }, () => {});
      try { const r = JSON.parse(out.trim().split(/\r?\n/).pop()); if (code === 0 && !r.is_error) return resolve(String(r.result || '')); } catch { /* Falling into error */ }
      reject(new Error(`claude, get out of the code ${code} when writing a reading`));
    });
    p.stdin.end(prompt);
  });
}

/* *
 * Mix new sounds for the job that is already set. prefs = {music, voice, sfx} (missing → keep as existing job/audio.json).
 * Pay back { ok, file, version, lufs, truePeak, warnings, voice, spec }. It was a very good day.
 */
export async function reAudio(id, prefs, { log, exportOut = false } = {}) {
  const job = readJob(id);
  if (!job) throw new Error('I can\'t find a job ' + id);
  if (busy.has(id)) throw new Error('This job is a mess');
  busy.add(id);
  const L = log || logTo(job);
  saveJob(id, { audioStatus: 'mixing', audioError: null });
  try {
    const dir = jobDir(id), scene = path.join(dir, 'scene'), mp4 = path.join(dir, 'out.mp4'), silent = path.join(dir, 'out.silent.mp4');
    if (!fs.existsSync(mp4) && !fs.existsSync(silent)) throw new Error('Job not in the picture (not out.mp4)');
    // out.mp4 not yet sounded = latest image → made out.silent.mp4
    const mp4HasAudio = fs.existsSync(mp4) && await hasAudioStream(mp4);
    if (fs.existsSync(mp4) && (!mp4HasAudio || !fs.existsSync(silent))) fs.copyFileSync(mp4, silent);

    const base = typeof job.audio === 'object' && job.audio ? job.audio : {};
    const p = normalizeAudioPrefs({ ...base, ...Object.fromEntries(Object.entries(prefs || {}).filter(([, v]) => v !== undefined)) });
    const fallbackStyle = styleFromGuidance(fs.existsSync(guidancePath(job.templateId)) ? fs.readFileSync(guidancePath(job.templateId), 'utf8') : '');
    const cur = loadAudioSpec(scene);
    let spec = applyAudioPrefs(cur, { ...p, fallbackStyle });
    const duration = await videoDuration(silent);
    const ve = p.voice !== 'none' && p.voice !== 'auto' ? voiceEngine(p.voice) : null;
    // different voice language to the existing one (VND) → omitting old words, AI rewrites correct speech
    if (ve && spec?.voice?.lines?.length && detectLang(spec.voice.lines.map((l) => l.text).join(' ')) !== ve.lang) {
      L(`the words are different, the language is different"${p.voice}" (${ve.lang}), thanks to AI rewriting`);
      spec = { ...spec, voice: null };
    }
    if (ve && !spec?.voice?.lines?.length) {
      const lines = await writeNarration(job, spec || cur, duration, { log: L, lang: ve.lang });
      spec = { ...(spec || { music: null, sfx: [] }), voice: { speaker: ve.speaker, engine: ve.engine, lines } };
      L(`the AI reads: ${lines.map((l) => `${l.t}s "${l.text}"`).join(' | ')}`);
    }
    if (!spec) throw new Error('Nothing to mix');

    // save the old version (if out.mp4 is playing)
    const versions = [...(job.audioVersions || [])];
    if (mp4HasAudio) {
      const vd = path.join(dir, 'versions'); fs.mkdirSync(vd, { recursive: true });
      const n = versions.length ? Math.max(...versions.map((v) => v.n)) + 1 : 1;
      fs.copyFileSync(mp4, path.join(vd, `out-${n}.mp4`));
      if (cur) fs.writeFileSync(path.join(vd, `audio-${n}.json`), JSON.stringify(cur, null, 2));
      versions.push({ n, audio: job.audio || null, createdAt: job.audioAt || job.updatedAt });
      L(`keep the old version: versions/out-${n}.mp4`);
    }
    fs.writeFileSync(path.join(scene, 'audio.json'), JSON.stringify(spec, null, 2));
    const res = await addAudio(scene, silent, mp4, { log: L, seedKey: id });
    saveJob(id, { audio: p, audioVersions: versions, audioAt: new Date().toISOString(), audioStatus: 'done' });
    if (exportOut) exportOutput(readJob(id), L);
    return { ...res, version: versions.length + 1, spec };
  } catch (e) {
    saveJob(id, { audioStatus: 'error', audioError: e.message });
    L('mixed sound: ' + e.message);
    throw e;
  } finally {
    busy.delete(id);
  }
}
export const audioBusy = (id) => busy.has(id);

/* * Agent submits scene/audio.json (MCP submit_scene · REST). Checks the rule before writing; wrong → throws error, keeps the old version */
export async function saveAudioSpec(id, spec) {
  const { validateAudioSpec } = await import('../engine/audio/mix.mjs');
  const obj = typeof spec === 'string' ? JSON.parse(spec) : spec;
  validateAudioSpec(obj);
  const f = path.join(jobDir(id), 'scene', 'audio.json');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(obj, null, 2));
  return f;
}
