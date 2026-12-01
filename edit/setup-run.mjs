// Run edit/setup.mjs from the interface (button "Instantly"): only install once at a time, keep ~200 last log lines for the site to see progress.
// The last line of the setup is the status letter: READY | NEED_PYTHON | NEED_FFMPEG | NEED_NETWORK | NEED_NPM.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { EDIT, ROOT } from './env.mjs';

const WORDS = new Set(['READY', 'NEED_PYTHON', 'NEED_FFMPEG', 'NEED_NETWORK', 'NEED_NPM']);
const MAX_LINES = 200;

// user-scan, guess the log setup line in
const STEPS = [
  [/^Missing ffmpeg/i, 'Check the ffmpeg'],
  [/^Create Python environment/i, 'Creating a Python environment'],
  [/^Cài gói Python/i, 'Python package downloads (a few hundred MB)'],
  [/cuBLAS|cuDNN/i, 'Graphing portion running on GPU (~2 GB)'],
  [/fetching the .*model/i, 'Load the model to face, man'],
  [/fonts ready/i, 'Subtitle font is ready'],
  [/^Model chép words/i, 'Uploading of transcription models (~3 GB, at most)'],
  [/^Dung lượng/i, 'Check it out last time'],
];

let run = null; // {proc, lines[], step, startedAt, endedAt, code, word}

function push(line) {
  const s = line.replace(/\x1b\[[0-9;]*m/g, '').trimEnd();
  if (!s.trim()) return;
  for (const [re, step] of STEPS) if (re.test(s.trim())) run.step = step;
  const w = s.trim();
  if (WORDS.has(w)) run.word = w;
  run.lines.push(s);
  if (run.lines.length > MAX_LINES) run.lines.splice(0, run.lines.length - MAX_LINES);
}

function feed(stream) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', (d) => {
    buf += d;
    const parts = buf.split(/\r\n|\n|\r/); // pip draws the progression bar equal to \r
    buf = parts.pop();
    for (const p of parts) push(p);
  });
  stream.on('end', () => { if (buf) push(buf); buf = ''; });
}

export function installStatus() {
  if (!run) return { running: false, started: false };
  const running = run.code === null;
  // User-made error (Python file/ffmpeg): the line immediately before the status letter is an instruction
  let hint = '';
  if (!running && run.word && run.word !== 'READY') {
    const i = run.lines.lastIndexOf(run.word);
    hint = run.lines.slice(Math.max(0, i - 3), i).join('\n');
  }
  return {
    running, started: true, step: run.step,
    ok: !running && run.code === 0 && run.word === 'READY',
    word: run.word, code: run.code, hint,
    elapsedS: Math.round(((run.endedAt || Date.now()) - run.startedAt) / 1000),
    log: run.lines.slice(-40),
  };
}

/* * Start setting. Return {started:true} or {started:.false, reason} */
export function startInstall() {
  if (run && run.code === null) return { started: false, reason: 'I\'m putting it in' };
  run = { proc: null, lines: [], step: 'Let\'s get started', startedAt: Date.now(), endedAt: 0, code: null, word: '' };
  const proc = spawn(process.execPath, [path.join(EDIT, 'setup.mjs')], {
    cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PYTHONUNBUFFERED: '1', PIP_PROGRESS_BAR: 'off' },
  });
  run.proc = proc;
  feed(proc.stdout); feed(proc.stderr);
  const cur = run;
  proc.on('error', (e) => { push('Failed to run setup: ' + e.message); cur.code = -1; cur.endedAt = Date.now(); });
  proc.on('close', (code) => { if (cur.code === null) { cur.code = code ?? -1; cur.endedAt = Date.now(); } });
  return { started: true };
}
