// job store + pipeline: create jobs → (time) → living space (api) | claude | the first thing I did was to make a copy of the file.
// Commonly used for CLI, REST server and MCP server
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config, resolveModel } from './config.mjs';
import { buildPrompt } from './prompt.mjs';
import { runClaude, findClaude } from './claude.mjs';
import { runApi, authMessage } from './api.mjs';
import { cachedCheck } from './user-key.mjs';
import { preview } from '../engine/preview.mjs';
import { render } from '../engine/render.mjs';
import { lintScene, syncLib } from '../engine/lib.mjs';
import { normalizeAudioPrefs, styleFromGuidance } from '../engine/audio/prefs.mjs';
import { isRestrictedSource } from '../engine/sandbox.mjs';
import { resolveTemplate, readGuidance } from '../packs/registry.mjs';
import { normRatio, dimsOf } from '../engine/ratio.mjs';

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const JOBS = path.join(ROOT, 'jobs');
export const TEMPLATES = path.join(ROOT, 'templates');

// Status: scheduled → queued → generating → (waiting_agent) → previewing → rendering → done | error
export const STATUS = ['scheduled', 'queued', 'generating', 'waiting_agent', 'previewing', 'rendering', 'done', 'error'];
// Mode: auto (api → claude → manual) | api | claude | manual agent: an external agent that writes itself
export const MODES = ['auto', 'api', 'claude', 'manual'];

/* * The following is a list of public samples: [{id, name, blurb, category, genre, technique[], difficulty, narration}]. */
export function loadCatalog() {
  return JSON.parse(fs.readFileSync(path.join(TEMPLATES, 'catalog.json'), 'utf8'));
}
/* * 4 x 4 grid image of the reference video (only available on machines running tools/fetch_refs.py; repo not included). */
export function refSheetPath(id) { return path.join(TEMPLATES, 'ref', id, 'sheet.jpg'); }
/* * The current style name of the template (old job may also save old name in templateTitle). id = reference code (bottle or package). */
export function templateName(id) {
  try { return resolveTemplate(id)?.meta.name || null; } catch { return null; }
}
/* * File guidance of the template (via packs/registry.mjs: original or installed package); no file-based source template returns the old path */
export function guidancePath(id) {
  const t = resolveTemplate(id);
  return t?.file || path.join(TEMPLATES, 'guidance', `${id}.md`);
}
export function hasGuidance(id) { return !!resolveTemplate(id)?.file; }

/* * Job directory, block path traversal: id only contains the letter/number/_/-, result must be in jobs/. */
export function jobDir(id) {
  if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id)) throw new Error('jobId is invalid');
  const d = path.resolve(JOBS, id);
  if (path.dirname(d) !== path.resolve(JOBS)) throw new Error('jobId is invalid');
  return d;
}
const jobFile = (id) => path.join(jobDir(id), 'job.json');

export function readJob(id) {
  try { return JSON.parse(fs.readFileSync(jobFile(id), 'utf8')); } catch { return null; }
}
function writeJob(job) {
  job.updatedAt = new Date().toISOString();
  fs.writeFileSync(jobFile(job.id), JSON.stringify(job, null, 2));
  return job;
}
export function listJobs() {
  if (!fs.existsSync(JOBS)) return [];
  return fs.readdirSync(JOBS).filter((d) => /^[\w-]+$/.test(d)).map(readJob).filter(Boolean)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
export function logTo(job) {
  const f = path.join(jobDir(job.id), 'log.txt');
  return (line) => fs.appendFileSync(f, `[${new Date().toISOString().slice(11, 19)}] ${line}\n`);
}
export function readLog(id, max = 200) {
  try { return fs.readFileSync(path.join(jobDir(id), 'log.txt'), 'utf8').split('\n').filter(Boolean).slice(-max); } catch { return []; }
}
function update(id, patch) {
  const cur = readJob(id);
  Object.assign(cur, patch);
  return writeJob(cur);
}
function setStatus(job, status, extra = {}) {
  const cur = readJob(job.id) || job;
  Object.assign(cur, extra, { status });
  if (status !== 'error') delete cur.error;
  writeJob(cur);
  logTo(cur)(`state → ${status}${extra.error ? ': ' + extra.error : ''}`);
  return cur;
}

/* * Change the time series (ISO, or "2026-11-28T07:00" = machine time) to ISO UTC. */
export function parseRunAt(v) {
  if (v === undefined || v === null || v === '') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error(`I don't know what time it is ${v} (using the form 2026-11-28T07:00)`);
  return d.toISOString();
}

// Duration: 3 seconds → 10 minutes. Get the number of seconds (8, 90) or a sequence of "90", "90s", "1:30", "10:00".
export const MIN_DURATION_S = 3;
export const MAX_DURATION_S = 600;
/* * Change the user typing time to an integer number of seconds */
export function parseDuration(v, fallback = 8) {
  if (v === undefined || v === null || v === '') return fallback;
  let s;
  if (typeof v === 'number') s = v;
  else {
    const t = String(v).trim().toLowerCase().replace(/\s+/g, '');
    let m;
    if ((m = /^(\d{1,4})(?:s|seconds|giay)?$/.exec(t))) s = Number(m[1]);
    else if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(t))) s = Number(m[1]) * 60 + Number(m[2]);
    else if ((m = /^(\d{1,2})(?:m|p|phút|phut)$/.exec(t))) s = Number(m[1]) * 60;
    else throw new Error(`Duration not understood: "${v}" (Counting seconds as 90, or minutes:seconds as 1:30)`);
  }
  if (!Number.isFinite(s)) throw new Error(`Duration not valid: ${v}`);
  s = Math.round(s);
  if (s < MIN_DURATION_S || s > MAX_DURATION_S) throw new Error(`Duration ${s}s out of bounds ${MIN_DURATION_S} seconds - 10 minutes`);
  return s;
}
/* * 90 → "1:30"; 8 → "8s". */
export function fmtDuration(s) {
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* * I'm going to create a job| ratio: 9:16 · 16:9 · 4:3 · 3:4), mode, runAt?, source?} */
export function createJob(input) {
  const raw = String(input.templateId || '').trim();
  const t = resolveTemplate(raw);
  if (!t) throw new Error(`No pattern ${raw}`);
  const templateId = t.ref;
  if (!t.file) throw new Error(`Patterns ${templateId} no guidance yet`);
  const tpl = { name: t.meta.name, technique: t.meta.technique };
  const content = String(input.content || '').trim();
  if (!content) throw new Error('Lack of content');
  if (content.length > 4000) throw new Error('Content is too long (maximum 4000 characters)');
  const durationS = parseDuration(input.durationS);
  const aspect = normRatio(input.aspect ?? input.ratio);
  const { width, height } = dimsOf(aspect);
  let mode = input.mode === 'agent' ? 'manual' : (input.mode || 'manual');
  if (!MODES.includes(mode)) throw new Error(`The mode is invalid: ${mode} (auto|api|claude|manual|agent)`);
  const runAt = parseRunAt(input.runAt);
  const audio = normalizeAudioPrefs(input.audio); // {music, voice, sfx} — xem engine/audio/prefs.mjs
  const model = resolveModel(input.model, tpl.technique); // auto → Opus (3D/shader) | Sonnet (2D)
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(2, 14);
  // package pattern: reference code with "." and "/" → id job using 6 hex heads sha256(code), still matched ^[\w-]{1.80}$
  const tag = t.source === 'builtin' ? templateId : 'p' + crypto.createHash('sha256').update(templateId).digest('hex').slice(0, 6);
  const id = `${stamp}-${tag}-${crypto.randomBytes(2).toString('hex')}`;
  const dir = path.join(JOBS, id);
  fs.mkdirSync(path.join(dir, 'scene'), { recursive: true });
  const sheet = t.source === 'builtin' ? refSheetPath(templateId) : null; // L10: does not send the image of the packet to the AI
  const hasRef = !!sheet && fs.existsSync(sheet);
  if (hasRef) fs.copyFileSync(sheet, path.join(dir, 'ref-sheet.jpg'));
  const job = {
    id, templateId, templateTitle: tpl.name, templateSource: t.source, ...(t.packId ? { packId: t.packId } : {}), restricted: isRestrictedSource(t.source),
    content, durationS, aspect, width, height, mode, hasRef, audio, model,
    status: runAt && new Date(runAt) > new Date() ? 'scheduled' : 'queued',
    runAt, source: input.source || 'api', createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(dir, 'PROMPT.md'), buildPrompt(job));
  writeJob(job);
  logTo(job)(`creating jobs: model ${templateId} "${tpl.name}", ${durationS}s, khung ${aspect} (${width}×${height}), the mode ${mode}, model ${model.alias} (${model.why})${runAt ? '- I\'m going to meet you ' + runAt : ''} (from ${job.source})`);
  return job;
}

/* * Maximum number of samples in a batch (multiple samples selected at once). */
export const MAX_BATCH = 12;
/* * "009,45, 062" | ['009', 45] → ['00 9','045','062'] (screws off, keep the order) */
export function parseTemplateIds(v) {
  const raw = Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/);
  const ids = [];
  for (const x of raw) {
    const s = String(x ?? '').trim();
    if (!s) continue;
    const id = /^\d{1,3}$/.test(s) ? s.padStart(3, '0') : s;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}
/* *
 * A complete batch of jobs is created (wrong 1 refuses to create any jobs): id must be in the catalog + has guidance,
 * and common fields (content, duration, mode, model, appointment time, audio) must be valid. Returns a standardized list of ids.
 */
export function validateBatch(input) {
  const ids = parseTemplateIds(input.templateIds);
  if (!ids.length) throw new Error('TemplateIds are missing (select at least one template)');
  if (ids.length > MAX_BATCH) throw new Error(`Maximum ${MAX_BATCH} samples per batch (available ${ids.length})`);
  const cat = new Map(ids.map((id) => [id, resolveTemplate(id)]).filter(([, t]) => t).map(([id, t]) => [id, { technique: t.meta.technique, file: t.file }]));
  const unknown = ids.filter((id) => !cat.has(id));
  const noGuide = ids.filter((id) => cat.has(id) && !cat.get(id).file);
  if (unknown.length || noGuide.length) {
    const parts = [];
    if (unknown.length) parts.push(`no patterns ${unknown.join(', ')}`);
    if (noGuide.length) parts.push(`sample ${noGuide.join(', ')} no guidance yet`);
    const err = new Error(`Reject the whole lot: ${parts.join('; ')}`);
    err.badIds = [...unknown, ...noGuide];
    throw err;
  }
  const content = String(input.content || '').trim();
  if (!content) throw new Error('Lack of content');
  if (content.length > 4000) throw new Error('Content is too long (maximum 4000 characters)');
  parseDuration(input.durationS);
  normRatio(input.aspect ?? input.ratio);
  const mode = input.mode === 'agent' ? 'manual' : (input.mode || 'manual');
  if (!MODES.includes(mode)) throw new Error(`The mode is invalid: ${mode} (auto|api|claude|manual|agent)`);
  parseRunAt(input.runAt);
  normalizeAudioPrefs(input.audio && typeof input.audio === 'object' ? { ...input.audio } : input.audio);
  for (const id of ids) resolveModel(input.model, cat.get(id).technique);
  return ids;
}
/* * Create one job for each sample (same content/volume/sound/mode/model). validateBatch. pay the job array. */
export function createJobs(input) {
  const ids = validateBatch(input);
  const { templateIds: _ignored, ...common } = input;
  return ids.map((templateId) => createJob({ ...common, templateId }));
}

/* * The frame size of the job (old job without aspect → 9:16). */
export function jobDims(job) { return dimsOf(job?.aspect || '9:16'); }

/* * Job has a key run (L1 - L4): the pattern is not always rooted; the root pattern is flagged REELFACTORY_RESTRICT (run time). */
export function jobRestricted(job) {
  return isRestrictedSource(job?.templateSource || 'builtin');
}

/* * auto → api (with ANTHROPIC_API_KEY) → claude (with the claude command) → manual. */
export function resolveMode(mode) {
  if (mode !== 'auto') return mode;
  // the known key is wrong (401/403 recently) that the machine has Claude Code → go straight to Claude Code, avoid calling the API feed 401 first
  if (config.hasApiKey() && !(cachedCheck(process.env.ANTHROPIC_API_KEY)?.valid === false && findClaude())) return 'api';
  if (findClaude()) return 'claude';
  return 'manual';
}

/* * Maximum time for Claude Code to write scripts: 25 minutes, video lengths 5 minutes per minute of video (90 minutes). */
function claudeTimeoutMs(durationS = 8) {
  return Math.min(90, 25 + Math.ceil(Math.max(0, durationS - 60) / 60) * 5) * 60 * 1000;
}

/* * Allows one job to run (against two concurrent processes: server + `cli run-due`). */
function claim(id) {
  const f = path.join(jobDir(id), '.claim');
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); return true; } catch { /* Someone's got it */ }
    try { // the holder is dead → recall and try again
      const pid = Number(fs.readFileSync(f, 'utf8'));
      let alive = false;
      try { process.kill(pid, 0); alive = true; } catch (e) { alive = e.code === 'EPERM'; }
      if (alive) return false;
      fs.rmSync(f, { force: true });
    } catch { return false; }
  }
  return false;
}
/* * Does Job have any processes actually running? */
export function jobActive(id) {
  try {
    const pid = Number(fs.readFileSync(path.join(jobDir(id), '.claim'), 'utf8'));
    try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
  } catch { return false; }
}
function release(id) { try { fs.rmSync(path.join(jobDir(id), '.claim'), { force: true }); } catch { /* Let it go */ } }

/* * Run job: live scene in mode and then render; manual → stop at waiting_agent; deadline not reached → keep scheduled. */
export async function runJob(id, { force = false } = {}) {
  let job = readJob(id);
  if (!job) throw new Error('I can\'t find a job ' + id);
  if (job.status === 'scheduled' && !force && job.runAt && new Date(job.runAt) > new Date()) return job;
  const engine = resolveMode(job.mode);
  if (engine === 'manual') {
    // The agent has submitted the scene before and then the time → so far is rendering.
    if (job.runAt && fs.existsSync(path.join(jobDir(id), 'scene', 'index.html'))) return renderJob(id);
    return setStatus(job, 'waiting_agent', { engine });
  }
  if (!claim(id)) return readJob(id);
  try {
    const restricted = jobRestricted(job);
    job = setStatus(job, 'generating', { engine, restricted });
    const log = logTo(job);
    const prompt = fs.readFileSync(path.join(jobDir(id), 'PROMPT.md'), 'utf8');
    const viaClaude = () => runClaude(jobDir(id), prompt, log, { timeoutMs: claudeTimeoutMs(job.durationS), model: job.model?.alias || job.model?.id, restricted }); // Claude Code is taking the alias
    let r = engine === 'api' ? await runApi(job, jobDir(id), prompt, log, (usage) => update(id, { usage })) : await viaClaude();
    if (!r.ok && r.authError) {
      // Error/recall (401/403): Auto mode + machine with Claude Code → built with Claude Code (like rewrite.mjs)
      const claudeOk = !!findClaude();
      if (job.mode === 'auto' && claudeOk) {
        log(`sorry about that ${r.status} (Anthropic code is invalid) → moved to Claude Code`);
        job = setStatus(readJob(id), 'generating', { engine: 'claude', fallbackFrom: `sorry about that ${r.status}` });
        r = await viaClaude();
      } else r = { ...r, error: authMessage(r.status, { claudeAvailable: claudeOk }) };
    }
    if (!r.ok) return setStatus(job, 'error', { error: r.error });
    return await renderJob(id, { claimed: true });
  } finally {
    release(id);
  }
}

/* * Job has an appointment and it's time to run */
export async function runDue({ log = () => {} } = {}) {
  const now = new Date();
  const due = listJobs().filter((j) => j.status === 'scheduled' && j.runAt && new Date(j.runAt) <= now)
    .sort((a, b) => (a.runAt < b.runAt ? -1 : 1));
  const done = [];
  for (const j of due) {
    log(`running errands ${j.id} (See you ${j.runAt})`);
    const r = await runJob(j.id, { force: true });
    done.push({ id: j.id, status: r.status, error: r.error });
  }
  return done;
}
export function dueJobs() {
  const now = new Date();
  return listJobs().filter((j) => j.status === 'scheduled' && j.runAt && new Date(j.runAt) <= now);
}

/* * Agent outside the scene submission: write scene/index.html, static as engine */
export function submitScene(id, html, brief) {
  const job = readJob(id);
  if (!job) throw new Error('I can\'t find a job ' + id);
  if (typeof html !== 'string' || html.length < 50) throw new Error('HTML is blank');
  if (html.length > 2_000_000) throw new Error('html is too large (> 2 MB)');
  const sceneDir = path.join(jobDir(id), 'scene');
  fs.mkdirSync(sceneDir, { recursive: true });
  const file = path.join(sceneDir, 'index.html');
  const prev = fs.existsSync(file) ? fs.readFileSync(file) : null;
  fs.writeFileSync(file, html);
  syncLib(sceneDir);
  const lint = lintScene(sceneDir, { restricted: jobRestricted(job), expect: jobDims(job) });
  if (lint.errors.length) {
    if (prev) fs.writeFileSync(file, prev); else fs.rmSync(file);
    return { ok: false, errors: lint.errors, warnings: lint.warnings };
  }
  if (brief !== undefined && brief !== null) {
    const text = typeof brief === 'string' ? brief : JSON.stringify(brief, null, 2);
    fs.writeFileSync(path.join(jobDir(id), 'brief.json'), text);
  }
  logTo(job)(`I'm getting the scene/index.html (${html.length} the characters)${lint.warnings.length ? 'Warning: ' + lint.warnings.join('; ') : ''}`);
  return { ok: true, errors: [], warnings: lint.warnings, meta: lint.meta };
}

/* * Preview only */
export async function previewJob(id) {
  const job = readJob(id);
  if (!job) throw new Error('I can\'t find a job ' + id);
  const dir = jobDir(id);
  if (!fs.existsSync(path.join(dir, 'scene', 'index.html'))) return { ok: false, errors: ['there is no scene/index.html yet'] };
  return preview(path.join(dir, 'scene'), path.join(dir, 'preview.jpg'), logTo(job), { restricted: jobRestricted(job), expect: jobDims(job) });
}

/* * Preview + render a job that already has scene/index.html */
export async function renderJob(id, { quality = 'looks', audio, claimed = false } = {}) {
  let job = readJob(id);
  if (!job) throw new Error('I can\'t find a job ' + id);
  if (!claimed && !claim(id)) return job;
  try {
    const dir = jobDir(id);
    const log = logTo(job);
    if (!fs.existsSync(path.join(dir, 'scene', 'index.html'))) return setStatus(job, 'error', { error: 'there is no scene/index.html yet' });
    const restricted = jobRestricted(job);
    job = setStatus(job, 'previewing');
    const pv = await preview(path.join(dir, 'scene'), path.join(dir, 'preview.jpg'), log, { restricted, expect: jobDims(job) });
    if (!pv.ok) return setStatus(job, 'error', { error: pv.errors.join('; ') });
    job = setStatus(job, 'rendering');
    // job.audio: string = audio file directly coupled (old); object = optional {music, voice, sfx} pressed on scene/audio.json
    const audioFile = audio || (typeof job.audio === 'string' ? path.join(dir, job.audio) : undefined);
    // package removed: no longer reading guidance → remove fallbackStyle (scene + PROMPT.md is already available in job)
    const g = readGuidance(job.templateId);
    const audioPrefs = job.audio && typeof job.audio === 'object' ? { ...job.audio, ...(g ? { fallbackStyle: styleFromGuidance(g) } : {}) } : undefined;
    const rr = await render(path.join(dir, 'scene'), path.join(dir, 'out.mp4'), { quality, audio: audioFile, audioPrefs, log, restricted, expect: jobDims(job) });
    if (!rr.ok) return setStatus(job, 'error', { error: rr.errors.join('; ') });
    const v = rr.probe?.streams?.find((s) => s.width) || {};
    const output = { mp4: 'out.mp4', preview: 'preview.jpg', width: v.width, height: v.height, fps: v.r_frame_rate, duration: Number(rr.probe?.format?.duration) };
    const exported = exportOutput(job, log);
    if (exported) output.exported = exported;
    return setStatus(job, 'done', { output });
  } finally {
    if (!claimed) release(id);
  }
}

function slugify(s, max = 40) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '') || 'video';
}
function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* * Cut out.mp4 to the OUTPUT_DIR (vd of the Google Drive for Desktop folder). No OUTPUD_DIR → is omitted */
export function exportOutput(job, log = () => {}) {
  const outDir = config.outputDir();
  if (!outDir) return null;
  try {
    fs.mkdirSync(outDir, { recursive: true });
    const base = `${localDate()}-${String(job.templateId).replace(/[^\w-]+/g, '-')}-${slugify(job.content)}`;
    let name = `${base}.mp4`;
    for (let i = 2; fs.existsSync(path.join(outDir, name)); i++) name = `${base}-${i}.mp4`;
    fs.copyFileSync(path.join(jobDir(job.id), 'out.mp4'), path.join(outDir, name));
    log(`has copied OUTPUT_DIR: ${path.join(outDir, name)}`);
    return path.join(outDir, name);
  } catch (e) {
    log(`copy the OUTPUT_DIR error: ${e.message}`);
    return null;
  }
}

/* * When the server restarts: job is running badly (no one else has it) error. Job time holds. */
export function markStale() {
  for (const j of listJobs()) {
    if (!['queued', 'generating', 'previewing', 'rendering'].includes(j.status)) continue;
    const lock = path.join(jobDir(j.id), '.claim');
    if (fs.existsSync(lock)) {
      const pid = Number(fs.readFileSync(lock, 'utf8'));
      let alive = false;
      try { process.kill(pid, 0); alive = true; } catch { /* It's dead */ }
      if (alive) continue;
      release(j.id);
    } else if (j.status === 'queued') continue; // queued no one keeps: to reschedule
    setStatus(j, 'error', { error: 'the server restarts while the job is running' });
  }
}

export function jobPaths(id) {
  const dir = jobDir(id);
  return { dir, scene: path.join(dir, 'scene'), sceneHtml: path.join(dir, 'scene', 'index.html'), mp4: path.join(dir, 'out.mp4'), preview: path.join(dir, 'preview.jpg'), prompt: path.join(dir, 'PROMPT.md') };
}
