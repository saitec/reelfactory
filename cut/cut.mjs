// ReelFactory Cut: your own talking-head footage, edited as text.
// A thin Node bridge over boring-tools (vendored in cut/boring-tools, MIT, Brooke Lacey).
// It never re-implements the tools. It finds them, checks the machine, and runs them
// through one venv so the CLI, the MCP server and your agent all call the same thing.
//
//   node cli.mjs cut doctor              what's installed, what's missing, how to fix it
//   node cli.mjs cut setup               venv + pinned Python deps + pinned models (you run this once)
//   node cli.mjs cut tools               list the tools you can call
//   node cli.mjs cut run <tool> [args]   run one tool, e.g. cut run vad-spans raw.mp4
//   node cli.mjs cut verify <mp4…>       dims, frame count, a/v duration, drift. Non-zero exit on a fail
//   node cli.mjs cut sync <source> <clip> --timeline <timeline.tsv>   lip sync, cut by cut
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CUT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const BT_DIR = path.join(CUT_DIR, 'boring-tools');
const VENV = process.env.REELFACTORY_CUT_VENV || path.join(CUT_DIR, '.venv');
const IS_WIN = process.platform === 'win32';
const VENV_PY = path.join(VENV, IS_WIN ? 'Scripts/python.exe' : 'bin/python');
export const MODEL_DIR = process.env.BORING_TOOLS_MODEL_DIR || path.join(os.homedir(), '.cache', 'boring-tools');

// The allowlist. Name → script, plus one line on what it's for.
// Only these run. An agent can't point the bridge at an arbitrary file.
export const TOOLS = {
  'vad-spans':       ['scripts/vad-spans.py',       'where someone is actually talking, from the waveform'],
  'speech-spans':    ['scripts/speech-spans.py',    'transcribe each spoken span on its own (no hallucinated filler)'],
  'word-spans':      ['scripts/word-spans.py',      'word-level timings, for captions and tight cuts'],
  'take-cutlist':    ['scripts/take_cutlist.py',    'group retakes, keep the last clean one, write cuts.tsv'],
  'match-beats':     ['scripts/match-beats.py',     'line the script beats up against the takes'],
  'face-track':      ['scripts/face-track.py',      'square face windows per cut, measured not guessed'],
  'eyeline':         ['scripts/eyeline.py',         'keep the eyes on the same line across cuts'],
  'subject-bounds':  ['scripts/subject-bounds.py',  'where the subject sits, for 9:16 and 16:9 reframes'],
  'assemble-cuts':   ['scripts/assemble-cuts.py',   'cuts.tsv → frame-snapped timeline.tsv → video'],
  'broll-screens':   ['scripts/broll-screens.py',   'screen recordings and b-roll into a column or full frame'],
  'wall-graphics':   ['scripts/wall-graphics.py',   'cards scheduled off cut labels, so one plan fits 15/30/60 s'],
  'caption-burn':    ['scripts/caption-burn.py',    'one-word captions, one encode pass, optional underlay'],
  'wall-clean':      ['scripts/wall-clean.py',      'paint an object out of a locked-off shot'],
  'blur-background': ['scripts/blur-background.py', 'portrait-style background blur (needs torch)'],
  'clip-rank':       ['scripts/clip_rank.py',       'rank clips for a cutdown'],
  'verify':          ['verify.py',                  'prove the render: dims, frames, a/v duration, drift'],
  'check-sync':      ['scripts/check-sync.py',      'lip sync, judged on the exact crop'],
  'download-models': ['scripts/download-models.py', 'fetch the pinned models into BORING_TOOLS_MODEL_DIR'],
  'tighten':         ['scripts/tighten.sh',         'trim dead air off the head and tail'],
  'cut-silence':     ['scripts/cut-silence.sh',     'drop silences over a threshold'],
  'assemble-spans':  ['scripts/assemble-spans.sh',  'stitch kept spans straight from a spans file'],
};

const MODELS = ['ggml-small.en.bin', 'blaze_face_short_range.tflite', 'face_landmarker.task'];

const which = (bin) => {
  const r = spawnSync(IS_WIN ? 'where' : 'command', IS_WIN ? [bin] : ['-v', bin], { shell: !IS_WIN, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim().split(/\r?\n/)[0] : null;
};
const pyVersion = (py) => {
  const r = spawnSync(py, ['-c', 'import sys;print("%d.%d"%sys.version_info[:2])'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};
const atLeast = (v, want) => { if (!v) return false; const [a, b] = v.split('.').map(Number); const [c, d] = want.split('.').map(Number); return a > c || (a === c && b >= d); };
const hasEncoder = (name) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return r.status === 0 && r.stdout.includes(name);
};

// Python that will run the tools: the cut venv if it exists, otherwise the first python3 ≥ 3.11.
export function python() {
  if (fs.existsSync(VENV_PY)) return VENV_PY;
  for (const c of ['python3.13', 'python3.12', 'python3.11', 'python3', 'python']) {
    const p = which(c);
    if (p && atLeast(pyVersion(p), '3.11')) return p;
  }
  return null;
}

export function doctor() {
  const py = python();
  const checks = [
    { name: 'boring-tools vendored', ok: fs.existsSync(path.join(BT_DIR, 'SKILL.md')), fix: 'restore cut/boring-tools from git' },
    { name: 'python ≥ 3.11', ok: !!py, detail: py ? `${py} (${pyVersion(py)})` : null, fix: 'install Python 3.11+' },
    { name: 'cut venv', ok: fs.existsSync(VENV_PY), detail: VENV, fix: 'node cli.mjs cut setup' },
    { name: 'ffmpeg', ok: !!which('ffmpeg'), fix: 'install ffmpeg (brew install ffmpeg / apt install ffmpeg)' },
    { name: 'ffprobe', ok: !!which('ffprobe'), fix: 'comes with ffmpeg' },
    { name: 'whisper-cli', ok: !!which('whisper-cli'), fix: 'install whisper.cpp (brew install whisper-cpp), needed for speech-spans and word-spans' },
    ...MODELS.map((m) => ({ name: `model ${m}`, ok: fs.existsSync(path.join(MODEL_DIR, m)), detail: MODEL_DIR, fix: 'node cli.mjs cut setup (or: cut run download-models)' })),
  ];
  // Encoder: boring-tools defaults to Apple's videotoolbox. Off a Mac, libx264 is the way out.
  const vt = hasEncoder('h264_videotoolbox');
  const x264 = hasEncoder('libx264');
  checks.push({ name: 'h264 encoder', ok: vt || x264, detail: vt ? 'h264_videotoolbox' : x264 ? 'libx264 (pass --x264 to assemble-cuts and caption-burn)' : null, fix: 'an ffmpeg build with libx264' });
  const ready = checks.every((c) => c.ok || c.name === 'whisper-cli');
  return { ready, modelDir: MODEL_DIR, venv: VENV, checks };
}

export function listTools() {
  return Object.entries(TOOLS).map(([name, [file, what]]) => ({ name, file: `cut/boring-tools/${file}`, what }));
}

// Run one allowlisted tool. Returns { code, stdout, stderr } (captured) or streams when stream=true.
export function runTool(name, args = [], { stream = false, cwd = process.cwd() } = {}) {
  const t = TOOLS[name];
  if (!t) throw new Error(`unknown cut tool "${name}". Try: node cli.mjs cut tools`);
  if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) throw new Error('args must be a list of strings');
  const file = path.join(BT_DIR, t[0]);
  const env = { ...process.env, BORING_TOOLS_MODEL_DIR: MODEL_DIR, PYTHONNOUSERSITE: '1' };
  let bin, argv;
  if (file.endsWith('.sh')) { bin = 'bash'; argv = [file, ...args]; }
  else {
    bin = python();
    if (!bin) throw new Error('no Python 3.11+ found. Run: node cli.mjs cut doctor');
    argv = ['-I', file, ...args];
  }
  if (stream) {
    return new Promise((resolve) => {
      const p = spawn(bin, argv, { cwd, env, stdio: 'inherit' });
      p.on('close', (code) => resolve({ code }));
    });
  }
  const r = spawnSync(bin, argv, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || (r.error ? String(r.error) : '') };
}

// Setup is yours to run, on your machine. It makes a venv inside cut/, installs the
// hash-pinned requirements.lock, then pulls the SHA-256 pinned models.
export async function setup({ log = console.log } = {}) {
  const base = (() => { for (const c of ['python3.13', 'python3.12', 'python3.11', 'python3', 'python']) { const p = which(c); if (p && atLeast(pyVersion(p), '3.11')) return p; } return null; })();
  if (!base) throw new Error('Python 3.11+ not found. Install it, then run setup again.');
  const step = (label, bin, argv) => {
    log(`→ ${label}`);
    const r = spawnSync(bin, argv, { stdio: 'inherit', env: { ...process.env, BORING_TOOLS_MODEL_DIR: MODEL_DIR } });
    if (r.status !== 0) throw new Error(`${label} failed (exit ${r.status})`);
  };
  if (!fs.existsSync(VENV_PY)) step(`venv at ${VENV}`, base, ['-m', 'venv', VENV]);
  step('python deps (requirements.lock)', VENV_PY, ['-m', 'pip', 'install', '--require-hashes', '-r', path.join(BT_DIR, 'requirements.lock')]);
  step(`models into ${MODEL_DIR}`, VENV_PY, ['-I', path.join(BT_DIR, 'scripts/download-models.py')]);
  log('✓ cut is set up. Check it with: node cli.mjs cut doctor');
}

export async function cutCmd(argv) {
  const [sub, ...rest] = argv;
  const json = rest.includes('--json');
  const args = rest.filter((a) => a !== '--json');
  const print = (o) => console.log(json ? JSON.stringify(o, null, 2) : o);

  if (!sub || sub === 'help') {
    console.log(`ReelFactory Cut (boring-tools inside)
  cut doctor [--json]               what's ready, what's missing, how to fix it
  cut setup                         venv + pinned deps + pinned models (~490 MB, once)
  cut tools [--json]                the tools you can call
  cut run <tool> [args…]            run one tool, args go straight through
  cut verify <mp4…>                 prove a render. Non-zero exit if anything is off
  cut sync <source> <clip> --timeline <tsv>   lip sync per cut
  The playbook lives in skills/footage-cut/SKILL.md and cut/boring-tools/SKILL.md.`);
    return 0;
  }
  if (sub === 'doctor') {
    const d = doctor();
    if (json) print(d);
    else {
      for (const c of d.checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name.padEnd(36)} ${c.ok ? (c.detail || '') : '→ ' + c.fix}`);
      console.log(d.ready ? '\nReady to cut.' : '\nNot ready yet. Fix the ✗ lines above.');
    }
    return d.ready ? 0 : 1;
  }
  if (sub === 'setup') { await setup(); return 0; }
  if (sub === 'tools') {
    const t = listTools();
    if (json) print(t); else for (const x of t) console.log(`${x.name.padEnd(16)} ${x.what}`);
    return 0;
  }
  if (sub === 'run') {
    const [name, ...a] = args;
    if (!name) { console.error('cut run <tool> [args…]'); return 2; }
    const r = await runTool(name, a, { stream: true });
    return r.code;
  }
  if (sub === 'verify') {
    if (!args.length) { console.error('cut verify <mp4…>'); return 2; }
    return (await runTool('verify', args, { stream: true })).code;
  }
  if (sub === 'sync') {
    if (!args.length) { console.error('cut sync <source> <clip> --timeline <timeline.tsv>'); return 2; }
    return (await runTool('check-sync', args, { stream: true })).code;
  }
  console.error(`unknown: cut ${sub}. Try: node cli.mjs cut help`);
  return 2;
}
