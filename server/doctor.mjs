// The screen "Check machine": GET /api/doctor + enter/keypoint Anthropic.
// GET /api/doctor → { requiredOk, items[], key, jobsCount, videosCount, firstVideo } (?refresh=1: voice detection read)
// only receives from the app itself (Origin/Sec-Fetch-Site), results in 30 s cache + sum of overlapping calls.
// POST /api/doctor/key { key } → save the password to ~/.reelfactory/credentials.json and check it right away
// POST /api/doctor/key/test → check the current key (GET /v1/models, does not require tokens)
// DELETE /api/doctor/key → delete the key entered in the app (return to environment variable · .env if applicable)
// Each item: { id, level: required|optional, status: ok|missing|warn|off|bad (wrong key), value, fix: { cmd} | url | action } }.
// The display word (title, description, how to edit) is in the client (i18n), server only returns data + copy command.
// NO key return: only the last four characters `claude --version` and `claude auth status`.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { ROOT, JOBS, listJobs } from '../generator/jobs.mjs';
import { findClaude, spawnClaude } from '../generator/claude.mjs';
import { applyKeyPriority, keyInfo } from '../generator/config.mjs';
import { saveUserKey, removeUserKey, checkKey, cachedCheck, keyShapeOk, readUserKey, credFileRestricted } from '../generator/user-key.mjs';
import { ttsAvailable } from '../engine/audio/prefs.mjs';
import { findChrome } from '../engine/fontcheck.mjs';
import { stripSecrets } from '../engine/sandbox.mjs';

export const MIN_NODE = 22;
export const MIN_FREE_GB = 2; // below this level: missing (mandatory); under 5 GB: warning
const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';

/* * The first video: a lightweight 2D model (009, difficulty 2, SVG/DOM), short sample content in Vietnamese, vertical 9:16, 10 seconds. */
export const FIRST_VIDEO = {
  templateId: '009',
  durationS: 10,
  aspect: '9:16',
  content: {
    vi: 'Two million a month, assumed interest of 6% per year, plus the monthly dividend. After 10 years, it\'s about $328 million, of which the equity is $240 million, the dividend is about $88 million. Channel: ReelFactory. CTA: Watch for more money tips.',
    en: 'Save $200 a month at an assumed 6% a year, compounded monthly. After 10 years you have about $32,800: $24,000 you put in and about $8,800 of interest. Channel: ReelFactory. CTA: Follow for more money tips.',
  },
};

const FIX = {
  node: WIN ? { cmd: 'winget install --id OpenJS.NodeJS.LTS -e', url: 'https://nodejs.org' } : MAC ? { cmd: 'brew install node', url: 'https://nodejs.org' } : { url: 'https://nodejs.org' },
  ffmpeg: WIN ? { cmd: 'winget install --id Gyan.FFmpeg -e' } : MAC ? { cmd: 'brew install ffmpeg' } : { cmd: 'sudo apt install ffmpeg' },
  chrome: WIN ? { cmd: 'winget install --id Google.Chrome -e', url: 'https://www.google.com/chrome/' } : { url: 'https://www.google.com/chrome/' },
  claudeInstall: WIN ? { cmd: 'irm https://claude.ai/install.ps1 | iex', url: 'https://claude.com/claude-code' } : { cmd: 'curl -fsSL https://claude.ai/install.sh | bash', url: 'https://claude.com/claude-code' },
  claudeLogin: { cmd: 'claude auth login' },
  voice: { cmd: 'pip install vieneu edge-tts' },
  voiceEn: { cmd: 'pip install kokoro soundfile' },
  ollama: WIN ? { cmd: 'winget install --id Ollama.Ollama -e', url: 'https://ollama.com/download' } : { url: 'https://ollama.com/download' },
  git: WIN ? { cmd: 'winget install --id Git.Git -e' } : MAC ? { cmd: 'xcode-select --install' } : { cmd: 'sudo apt install git' },
};

/* * Run shortcuts, no shell, hide the window */
function sh(cmd, args, { timeout = 8000, env } = {}) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout, windowsHide: true, encoding: 'utf8', env: env || stripSecrets(process.env) }, (err, stdout, stderr) => {
        resolve({ ok: !err, out: String(stdout || '') + String(stderr || '') });
      });
    } catch { resolve({ ok: false, out: '' }); }
  });
}

function checkNode() {
  const v = process.versions.node;
  const ok = Number(v.split('.')[0]) >= MIN_NODE;
  return { id: 'node', level: 'required', status: ok ? 'ok' : 'missing', value: 'v' + v, min: MIN_NODE, fix: ok ? null : FIX.node };
}

async function checkFfmpeg() {
  const r = await sh('ffmpeg', ['-hide_banner', '-version']);
  const m = /ffmpeg version (\S+)/.exec(r.out);
  return { id: 'ffmpeg', level: 'required', status: r.ok && m ? 'ok' : 'missing', value: m ? m[1] : null, fix: r.ok && m ? null : FIX.ffmpeg };
}

function checkChrome() {
  const p = findChrome();
  const edge = !!p && /msedge/i.test(p);
  return { id: 'chrome', level: 'required', status: p ? (edge ? 'warn' : 'ok') : 'missing', value: p, edge, fix: p && !edge ? null : { ...FIX.chrome, env: 'CHROME_PATH' } };
}

function checkDisk() {
  try {
    const s = fs.statfsSync(ROOT);
    const freeGB = Math.round((Number(s.bavail) * Number(s.bsize)) / 1e8) / 10;
    const status = freeGB < MIN_FREE_GB ? 'missing' : freeGB < 5 ? 'warn' : 'ok';
    return { id: 'disk', level: 'required', status, value: `${freeGB} GB`, freeGB, min: MIN_FREE_GB, path: ROOT, fix: null };
  } catch {
    return { id: 'disk', level: 'required', status: 'warn', value: null, path: ROOT, fix: null };
  }
}

async function checkClaude() {
  const bin = findClaude();
  if (!bin) return { id: 'claude', level: 'optional', status: 'off', installed: false, loggedIn: false, value: null, fix: FIX.claudeInstall };
  const env = stripSecrets(process.env, { keep: ['CLAUDE_CODE_OAUTH_TOKEN'] }); // does not have ANTHROPIC_API_KEY: only requests a login
  const run = (args) => new Promise((resolve) => {
    let out = '';
    let p;
    try { p = spawnClaude(args, { windowsHide: true, env }); } catch { return resolve({ code: -1, out: '' }); }
    const timer = setTimeout(() => { try { p.kill(); } catch { /* Let it go */ } }, 15000);
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', () => { clearTimeout(timer); resolve({ code: -1, out }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
    p.stdin?.end();
  });
  const [ver, st] = await Promise.all([run(['--version']), run(['auth', 'status', '--json'])]);
  const version = (/(\d+\.\d+\.\d+)/.exec(ver.out) || [])[1] || null;
  let loggedIn = null; let authMethod = null;
  try { const j = JSON.parse(st.out.trim()); if (typeof j.loggedIn === 'boolean') loggedIn = j.loggedIn; authMethod = typeof j.authMethod === 'string' ? j.authMethod.slice(0, 40) : null; } catch { /* The old one doesn't exist `auth status` */ }
  // cannot read status (original · error) → "Unknown", NOT considered logged in
  const status = loggedIn === true ? 'ok' : 'warn';
  return { id: 'claude', level: 'optional', status, installed: true, loggedIn, authMethod, value: version, fix: loggedIn === true ? null : FIX.claudeLogin };
}

async function checkKeyItem({ deep = true } = {}) {
  const info = keyInfo();
  if (!info.present) return { id: 'apikey', level: 'optional', status: 'off', ...info, check: null, fix: { action: 'key', url: 'https://console.anthropic.com/settings/keys' } };
  const key = process.env.ANTHROPIC_API_KEY;
  const check = deep ? await checkKey(key) : cachedCheck(key);
  // keystroke in an app where the file is not compressed (other people on the machine can read) → warning
  const fileRestricted = info.source === 'app' ? credFileRestricted() : null;
  let status = check?.valid === false ? 'bad' : check?.valid === true ? 'ok' : 'warn';
  if (status === 'ok' && fileRestricted === false) status = 'warn';
  return { id: 'apikey', level: 'optional', status, ...info, check, fileRestricted, fix: check?.valid === true ? null : { action: 'key', url: 'https://console.anthropic.com/settings/keys' } };
}

function checkVoice(refresh) {
  const t = ttsAvailable(refresh);
  const local = t.vieneu || t.kokoro;
  const engines = ['vieneu', 'kokoro', 'edge'].filter((k) => t[k]);
  return { id: 'voice', level: 'optional', status: local ? 'ok' : t.edge ? 'warn' : 'off', value: engines.join(', ') || null, vieneu: t.vieneu, kokoro: t.kokoro, edge: t.edge, fix: t.vieneu ? (t.kokoro ? null : FIX.voiceEn) : FIX.voice };
}

async function checkOllama() {
  try {
    const r = await fetch('http://127.0.0.1:11434/api/version', { signal: AbortSignal.timeout(800) });
    if (r.ok) { const j = await r.json().catch(() => ({})); return { id: 'ollama', level: 'optional', status: 'ok', running: true, value: j.version ? 'v' + j.version : null, fix: null }; }
  } catch { /* Not running */ }
  const v = await sh('ollama', ['--version'], { timeout: 4000 });
  const m = /(\d+\.\d+\.\d+)/.exec(v.out);
  if (v.ok && m) return { id: 'ollama', level: 'optional', status: 'warn', running: false, value: 'v' + m[1], fix: { cmd: 'ollama serve' } };
  return { id: 'ollama', level: 'optional', status: 'off', running: false, value: null, fix: FIX.ollama };
}

async function checkGit() {
  const r = await sh('git', ['--version'], { timeout: 4000 });
  const m = /git version (\S+)/.exec(r.out);
  return { id: 'git', level: 'optional', status: r.ok && m ? 'ok' : 'off', value: m ? m[1] : null, fix: r.ok && m ? null : FIX.git };
}

/* * All the test results */
export async function doctor({ refresh = false, deep = true } = {}) {
  const [ffmpeg, claude, apikey, ollama, git] = await Promise.all([checkFfmpeg(), checkClaude(), checkKeyItem({ deep }), checkOllama(), checkGit()]);
  const node = checkNode(); const chrome = checkChrome(); const disk = checkDisk(); const voice = checkVoice(refresh);
  // AI setup (required): valid key (or unchecked) or Claude Code logged in
  const keyUsable = apikey.present && apikey.check?.valid !== false;
  const claudeUsable = claude.installed && claude.loggedIn === true;
  const ai = {
    id: 'ai', level: 'required', status: keyUsable || claudeUsable ? 'ok' : 'missing',
    value: keyUsable ? 'api' : claudeUsable ? 'claude' : null,
    via: [keyUsable && 'api', claudeUsable && 'claude'].filter(Boolean),
    reason: !keyUsable && !claudeUsable ? (apikey.present ? 'key_invalid' : claude.installed ? (claude.loggedIn === null ? 'claude_unknown' : 'claude_logged_out') : 'none') : null,
    fix: keyUsable || claudeUsable ? null : { action: 'key', ...(claude.installed ? FIX.claudeLogin : FIX.claudeInstall) },
  };
  const items = [node, ffmpeg, chrome, disk, ai, apikey, claude, voice, git, ollama];
  let jobsCount = 0; let videosCount = 0;
  try {
    const jobs = listJobs();
    jobsCount = jobs.length;
    videosCount = jobs.filter((j) => j.status === 'done' && fs.existsSync(path.join(JOBS, j.id, 'out.mp4'))).length;
  } catch { /* Let it go */ }
  return {
    platform: process.platform,
    requiredOk: items.filter((i) => i.level === 'required').every((i) => i.status !== 'missing'),
    items,
    key: { ...keyInfo(), check: apikey.check || null },
    jobsCount,
    videosCount,
    firstVideo: FIRST_VIDEO,
    checkedAt: new Date().toISOString(),
  };
}

let lastKeyOp = 0;
const CACHE_MS = 30_000;
let cached = null; // { at, opts, data }
let inflight = null; // { key, promise }
/* * Leave the cache */
export function invalidateDoctor() { cached = null; }
/* * /api/doctor has a 30 s cache and aggregates the calls that are running badly (each spawn claude/ffmpeg/git/python). */
async function doctorCached({ refresh, deep }) {
  const key = `${refresh ? 1 : 0}${deep ? 1 : 0}`;
  if (!refresh && cached && cached.key === key && Date.now() - cached.at < CACHE_MS) return cached.data;
  if (inflight && (inflight.key === key || !refresh)) return inflight.promise;
  const promise = doctor({ refresh, deep }).then((data) => { cached = { at: Date.now(), key: `0${deep ? 1 : 0}`, data }; return data; }).finally(() => { inflight = null; });
  inflight = { key, promise };
  return promise;
}
/* *
 * GET from foreign page also run (img · fetch no-cors) → only accept when the app itself: Origin (if any) must be valid,
 * Sec-Fetch-Site (if any) must be same-origin/none. None of the two = curl/agent local → pass.
 */
function sameApp(req, originOk) {
  const site = String(req.headers['sec-fetch-site'] || '');
  if (site && !['same-origin', 'none'].includes(site)) return false;
  if (req.headers.origin !== undefined && !originOk(req)) return false;
  return true;
}
/* * Router, return true when processed */
export async function handleDoctorRoute(req, res, p, url, { send, readBody, originOk }) {
  if (!p.startsWith('/api/doctor')) return false;
  if (originOk && !sameApp(req, originOk)) { send(res, 403, { error: 'origin is invalid' }); return true; }
  if (p === '/api/doctor' && req.method === 'GET') {
    send(res, 200, await doctorCached({ refresh: url.searchParams.get('refresh') === '1', deep: url.searchParams.get('deep') !== '0' }));
    return true;
  }
  if (p === '/api/doctor/key' || p === '/api/doctor/key/test') {
    if (!['POST', 'DELETE'].includes(req.method) || (p.endsWith('/test') && req.method !== 'POST')) { send(res, 405, { error: 'method' }); return true; }
    if (Date.now() - lastKeyOp < 1500) { send(res, 429, { error: 'Press it a little slower' }); return true; }
    lastKeyOp = Date.now();
    if (p === '/api/doctor/key' && req.method === 'DELETE') {
      const removed = removeUserKey();
      const info = applyKeyPriority();
      invalidateDoctor();
      console.log(`[doctor] erase the key in the app (${removed ? 'it\'s been erased' : 'no, not really'}); are using: ${info.source || 'no key'}`);
      send(res, 200, { removed, key: info });
      return true;
    }
    if (p === '/api/doctor/key') {
      const body = await readBody(req, 4096);
      const k = typeof body.key === 'string' ? body.key.trim() : '';
      if (!keyShapeOk(k) || !k.startsWith('sk-ant-')) { send(res, 400, { error: 'Key in incorrect form: paste the whole key starting with sk-ant-, no waymark.', code: 'shape' }); return true; }
      const saved = saveUserKey(k);
      const info = applyKeyPriority();
      invalidateDoctor();
      const check = await checkKey(k, { fresh: true });
      console.log(`[doctor] Save the password in the app ${saved.hint} (File authorization: ${saved.restricted ? 'yes, you are' : 'no, not at all'}), check: ${check.code}`);
      send(res, 200, { saved: true, restricted: saved.restricted, key: info, check });
      return true;
    }
    const info = keyInfo();
    if (!info.present) { send(res, 200, { key: info, check: { valid: false, status: null, code: 'missing' } }); return true; }
    const check = await checkKey(process.env.ANTHROPIC_API_KEY, { fresh: true });
    invalidateDoctor();
    console.log(`[Doctor] Check the lock ${info.hint} (${info.source}): ${check.code}`);
    send(res, 200, { key: info, check });
    return true;
  }
  send(res, 404, { error: 'there\'s no API' });
  return true;
}
