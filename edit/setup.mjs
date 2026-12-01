#!/usr/bin/env node
// Search environment for ReelFactory Edit (run multiple times, only the missing part):
// 1. find Python 3.10-3.12 (NOT what to install on the Python system) → create edit/.venv
// 2. pip install edit/askeditor/requirements.txt (+ brotli to read the font woff2)
// 3. has NVIDIA GPU (Windows/Linux) → adds cuBLAS + cuDNN (wheel nvidia-*) to whisper running the GPU; --cpu to bypass
// 4th model MediaPipe (face, person), downloaded from official repository, SHA-256 checker
// 5. font Be Vietnam Pro TTF (from engine/fonts) for the subtitle of the draft
// 6. whisper large-v3 (~2.9 GB, into ~/.cache/huggingface), first load
// End of line: ready | NEED_PYTHON | NEED_FFMPEG | NEED_NETWORK | NEED_NPM
//   node edit/setup.mjs [--cpu] [--skip-model]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { EDIT, ROOT, PACK, VENV, venvPython, pyEnv, dirSize, fmtBytes, WHISPER_MODEL, READY_MARK } from './env.mjs';

const args = new Set(process.argv.slice(2));
const say = (s) => console.log(s);
const sh = (cmd, a, opts = {}) => spawnSync(cmd, a, { encoding: 'utf8', windowsHide: true, ...opts });
const has = (cmd) => { const r = sh(cmd, ['-version']); return !r.error && r.status === 0; };
const fail = (word, msg) => { say(msg); say(word); process.exit(word === 'NEED_NETWORK' ? 3 : 2); };

// ---- 0. ffmpeg -------------------------------------------------------------------------------------
if (!has('ffmpeg') || !has('ffprobe')) {
  fail('NEED_FFMPEG', 'The following is a list of the most commonly used file extensions');
}

// ---- 1. Python 3.10–3.12 → venv ----------------------------------------------------------------------
const okVersion = (cmd, pre = []) => {
  const r = sh(cmd, [...pre, '-c', 'import sys; print("%d.%d" % sys.version_info[:2])']);
  if (r.error || r.status !== 0) return null;
  const v = r.stdout.trim();
  return ['3.10', '3.11', '3.12'].includes(v) ? v : null;
};
function findPython() {
  if (process.env.LUMEDIT_PYTHON && okVersion(process.env.LUMEDIT_PYTHON)) return { cmd: process.env.LUMEDIT_PYTHON, pre: [] };
  for (const v of ['3.12', '3.11', '3.10']) {
    if (process.platform === 'win32' && okVersion('py', [`-${v}`])) return { cmd: 'py', pre: [`-${v}`] };
    if (okVersion(`python${v}`)) return { cmd: `python${v}`, pre: [] };
  }
  for (const c of ['python3', 'python']) if (okVersion(c)) return { cmd: c, pre: [] };
  return null;
}

let PY = venvPython();
if (!fs.existsSync(PY) || !okVersion(PY)) {
  const base = findPython();
  if (!base) {
    fail('NEED_PYTHON', 'Python 3.10, 3.11 or 3.12 is required (face/person/voice library not yet available for version 3.13+).\n'
      + '  Windows: winget install Python.Python.3.12 · macOS: brew install python@3.12 · Ubuntu: sudo apt install python3.12-venv\n'
      + '  Or set the LUMEDIT_PYTHON=<python path>.');
  }
  say(`Create your own Python environment: ${path.relative(ROOT, VENV)} (by ${[base.cmd, ...base.pre].join(' ')})…`);
  const r = sh(base.cmd, [...base.pre, '-m', 'venv', '--clear', VENV], { stdio: 'inherit' });
  if (r.status !== 0) fail('NEED_PYTHON', 'It doesn\'t make a vein.');
  PY = venvPython();
}
const pip = (a, what) => {
  say(what);
  const r = sh(PY, ['-m', 'pip', 'install', '--disable-pip-version-check', '--quiet', ...a], { stdio: 'inherit' });
  if (r.status !== 0) fail('NEED_NETWORK', 'pip install error. Check the network and run it again: node edit/setup.mjs');
};

// ---- 2nd Python package (only reinstall when requirements change)
const reqFile = path.join(PACK, 'requirements.txt');
const stamp = path.join(VENV, '.reeledit-requirements.sha256');
const want = crypto.createHash('sha256').update(fs.readFileSync(reqFile)).update('brotli').digest('hex');
const importsOk = () => sh(PY, ['-c', 'import mediapipe, faster_whisper, cv2, PIL, numpy, brotli, fontTools']).status === 0;
if ((fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8').trim() : '') !== want || !importsOk()) {
  pip(['-r', reqFile, 'brotli'], 'The Python package (first few hundred MB)...');
  fs.writeFileSync(stamp, want + '\n');
}

// ---- 3. CUDA cho whisper -------------------------------------------------------------------------------
const gpu = !args.has('--cpu') && process.platform !== 'darwin' && sh('nvidia-smi', ['-L']).status === 0;
if (gpu) {
  const cudaOk = sh(PY, ['-c', 'import importlib.util as u, sys; sys.exit(0 if u.find_spec("nvidia.cublas") and u.find_spec("nvidia.cudnn") else 1)']).status === 0;
  if (!cudaOk) pip(['nvidia-cublas-cu12==12.9.*', 'nvidia-cudnn-cu12==9.*'], 'There\'s an NVIDIA GPU: put cuBLAS + cuDNN on the venv (~2 GB) to copy words with a GPU...');
} else {
  say(args.has('--cpu') ? 'Skip the GPU.' : 'No NVIDIA GPU: whisper running CPU (much slower).');
}

// ---- 4. model MediaPipe ------------------------------------------------------------------------------
{
  const r = sh(PY, ['-X', 'utf8', '-m', 'fx.core.models', 'fetch-vision'], { cwd: PACK, env: pyEnv(), stdio: 'inherit' });
  if (r.status !== 0) fail('NEED_NETWORK', 'Facial model not loaded.');
}

// ---- 5. font Be Vietnam Pro TTF -------------------------------------------------------------------------
{
  const fontsSrc = path.join(ROOT, 'engine', 'fonts');
  if (!fs.existsSync(path.join(fontsSrc, 'be-vietnam-pro-vietnamese-700-normal.woff2'))) {
    fail('NEED_NPM', 'Lack of engine/fonts (not running npm install in ReelFactory root directory).');
  }
  const dest = path.join(PACK, 'fonts', 'BeVietnamPro');
  const r = sh(PY, ['-X', 'utf8', path.join(EDIT, 'py', 'fonts.py'), fontsSrc, dest], { env: pyEnv(), stdio: 'inherit' });
  if (r.status !== 0) fail('NEED_PYTHON', 'Failed to set up Be Vietnam Pro font.');
  const lic = path.join(ROOT, 'node_modules', '@fontsource', 'be-vietnam-pro', 'LICENSE');
  if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(dest, 'OFL.txt'));
}

// ---- 6. whisper -------------------------------------------------------------------------------------
let modelDir = '';
if (!args.has('--skip-model')) {
  say(`Model transcribed: ${WHISPER_MODEL} (First loaded ~2.9 GB into the Hugging Face cache)...`);
  const r = sh(PY, ['-X', 'utf8', '-c', `from faster_whisper import download_model; print(download_model(${JSON.stringify(WHISPER_MODEL)}))`],
    { env: pyEnv(), stdio: ['ignore', 'pipe', 'inherit'] });
  if (r.status !== 0) fail('NEED_NETWORK', 'Couldn\'t load the whisper model.');
  modelDir = r.stdout.trim().split(/\r?\n/).pop();
}

// So the volume of this is going to be a very large amount
const venvB = dirSize(VENV);
const modelsB = dirSize(path.join(PACK, 'models'));
const fontsB = dirSize(path.join(PACK, 'fonts', 'BeVietnamPro'));
let whisperB = 0;
if (modelDir) {
  // snapshot on Linux/macOS is a symlink to blobs: measure both model folders in the cache
  const repoDir = modelDir.split(/[\\/]snapshots[\\/]/)[0];
  whisperB = dirSize(repoDir);
}
say('');
say('The quantity:');
say(`  ${path.relative(ROOT, VENV)}: ${fmtBytes(venvB)}${gpu ? ' (including cuBLAS + cuDNN)' : ''}`);
say(`  the face/person model (${path.relative(ROOT, path.join(PACK, 'models'))}): ${fmtBytes(modelsB)}`);
say(`  font Be Vietnam Pro: ${fmtBytes(fontsB)}`);
if (modelDir) say(`  whisper ${WHISPER_MODEL}: ${fmtBytes(whisperB)} (${modelDir.replace(os.homedir(), '~')})`);
say(`  total: ${fmtBytes(venvB + modelsB + fontsB + whisperB)}`);
// ---- last check + read this sign
{
  const r = sh(PY, ['-X', 'utf8', '-c', 'import mediapipe, faster_whisper, cv2, PIL, numpy, fontTools, ctranslate2; print("ok")'], { env: pyEnv() });
  if (r.status !== 0) fail('NEED_PYTHON', 'The Python package is not enough: ' + (r.stderr || '').trim().split(/\r?\n/).pop());
  const files = [
    ...['blaze_face_short_range.tflite', 'selfie_segmenter.tflite', 'face_landmarker.task'].map((f) => path.join(PACK, 'models', f)),
    ...[600, 700, 800].map((w) => path.join(PACK, 'fonts', 'BeVietnamPro', `BeVietnamPro-${w}.ttf`)),
    ...(modelDir ? [path.join(modelDir, 'model.bin')] : []),
  ];
  const lost = files.filter((f) => !fs.existsSync(f));
  if (lost.length) fail('NEED_NETWORK', 'Missing file after installation: ' + lost.join(', '));
  if (!modelDir) say('(--skip-model: not marked READY because there is no model whisper)');
  else fs.writeFileSync(READY_MARK, JSON.stringify({ at: new Date().toISOString(), whisper: WHISPER_MODEL, gpu, files }, null, 1));
}
say(`PYTHON ${PY}`);
say('READY');
