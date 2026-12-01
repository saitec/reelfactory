// Commonly used for preview.mjs/render.mjs. Engine: HyperFrames (npm "hyperframes") called in local CLI.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stripSecrets } from './sandbox.mjs';

export const ENGINE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.dirname(ENGINE);
const HF_BIN = path.join(ROOT, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');

// No telemetry, no self-checking of updates when rendering.
// The HyperFrames machine-wide render key (HYPERFRAMES_RENDER_LOCK) is stuck on Windows when multiple processes are running at the same time
// (2026-11-27: 14 snapshot process indefinitely pending, key folder empty) → turn it off, replacing it with a separate queue (acquireSlot limit)
// number of HyperFrames running in parallel (REELFACTORY_HF_SLOTS, by default 3).
export function hfEnv() {
  const env = stripSecrets(process.env); // Hyperframes do not need any keys (L2)
  return {
    ...env,
    HYPERFRAMES_NO_TELEMETRY: '1',
    HYPERFRAMES_NO_UPDATE_CHECK: '1',
    HYPERFRAMES_SKIP_SKILLS: '1',
    HYPERFRAMES_RENDER_LOCK: 'off',
    DO_NOT_TRACK: '1',
  };
}
export const HF_ENV = hfEnv();

const SLOT_DIR = path.join(os.tmpdir(), 'reelfactory-hf-slots');
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/* * It's a place to run HyperFrames */
export async function acquireSlot({ max = Number(process.env.REELFACTORY_HF_SLOTS) || 3, onWait } = {}) {
  fs.mkdirSync(SLOT_DIR, { recursive: true });
  let warned = false;
  for (;;) {
    for (let i = 0; i < max; i++) {
      const f = path.join(SLOT_DIR, `slot-${i}`);
      try {
        fs.writeFileSync(f, String(process.pid), { flag: 'wx' });
        return () => { try { if (fs.readFileSync(f, 'utf8') === String(process.pid)) fs.rmSync(f); } catch { /* I've let it go */ } };
      } catch {
        try {
          const pid = Number(fs.readFileSync(f, 'utf8'));
          const age = Date.now() - fs.statSync(f).mtimeMs;
          if (!pid || !pidAlive(pid) || age > hfTimeoutMs(600) + 60 * 1000) fs.rmSync(f, { force: true }); // where the process is dead · stuck too long render ceiling
        } catch { /* file just downloaded */ }
      }
    }
    if (!warned && onWait) { onWait(); warned = true; }
    await new Promise((r) => setTimeout(r, 500));
  }
}

/* * Turn the engine on <scene>/lib to import offline scene with path ./lib/... */
export function syncLib(sceneDir) {
  const lib = path.join(sceneDir, 'lib');
  for (const sub of ['vendor', 'fonts', 'runtime']) {
    fs.cpSync(path.join(ENGINE, sub), path.join(lib, sub), { recursive: true, force: true });
  }
  return lib;
}

// L4: the scene of the runtime template adds these errors (sub-layer; main layer is CSP + Chromium wireless, engine/sandbox.mjs).
const RESTRICTED_PATTERNS = [
  [/\bWebSocket\b/, 'WebSocket'], [/\bEventSource\b/, 'EventSource'], [/\bsendBeacon\b/, 'navigator.sendBeacon'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bRTCPeerConnection\b/, 'RTCPeerConnection'],
  [/\blocation\s*(?:\.\s*href\s*)?=(?!=)|\blocation\s*\.\s*(?:assign|replace)\s*\(/, 'change location'],
  [/\bwindow\s*\.\s*open\s*\(|\bopen\s*\(\s*["'`]/, 'window.open'],
  [/<iframe\b/i, '<iframe'], [/<object\b/i, '<object'], [/<embed\b/i, '<embed'], [/<form\b/i, '<form'],
  [/\bfile:/i, 'file:'], [/\bimportScripts\b/, 'importScripts'], [/\beval\s*\(/, 'eval('], [/\bnew\s+Function\b/, 'new Function'],
  [/\batob\s*\(/, 'atob('], [/\bimport\s*\(/, 'import (s)'], [/\bnew\s+(?:Shared)?Worker\b/, 'Worker'],
  [/<meta[^>]+http-equiv\s*=\s*["']?refresh/i, '<meta refresh'], [/<base\b/i, '<base'],
  [/\biframe\b|\bframes\s*\[|\b(?:window|self|top|parent|globalThis)\s*\[\s*\d/i, 'iframe / frames[…]'], [/\bString\s*\.\s*fromCharCode\b/, 'String.fromCharCode'],
  [/\b(?:top|parent|opener)\s*\.\s*location\b/, 'top/parent.location'],
];
/* * fetch( with arguments not strings './lib/...' → error (key scene is read-only engine resource). */
function badFetches(html) {
  const out = [];
  for (const m of html.matchAll(/\bfetch\s*\(\s*([^)]{0,80})/g)) {
    if (!/^["'`]\.\/lib\/[\w./-]+["'`]/.test(m[1].trim())) out.push(m[0].slice(0, 60));
  }
  return out;
}

/* * Quick-check index.html according to AUTHORING.md. Returns {errors, warnings, meta}. restricted: adds L4 rule of the key run pattern */
/* * expect: {width, height} of job (selected frame ratio) → #root must be that size. */
export function lintScene(sceneDir, { restricted = false, expect = null } = {}) {
  const errors = [];
  const warnings = [];
  const file = path.join(sceneDir, 'index.html');
  if (!fs.existsSync(file)) return { errors: [`I can't see ${file}`], warnings, meta: null };
  const html = fs.readFileSync(file, 'utf8');
  const remote = html.match(/(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\/[^"']+/gi) || [];
  const remoteCss = html.match(/@import\s+url\(\s*["']?(?:https?:)?\/\//gi) || [];
  const fetches = html.match(/\bfetch\s*\(\s*["'`]https?:/gi) || [];
  for (const r of [...remote, ...remoteCss, ...fetches]) errors.push(`Call the network when rendering is prohibited: ${r.slice(0, 80)}`);
  if (/Math\.random\s*\(/.test(html)) errors.push('Use Math.random() → not certain. Use VideoScene.rng ((seed)) to see if the sequence is correct.');
  if (/Date\.now\s*\(|performance\.now\s*\(|new Date\s*\(\s*\)/.test(html)) errors.push('Use the real clock (Date.now/performance.now) → cannot search. Everything has to be a function of t.');
  if (/requestAnimationFrame\s*\(/.test(html)) warnings.push('There is a requestAnimationFrame: do not run the animation loop yourself, just draw in render.');
  if (!/VideoScene\.define\s*\(/.test(html)) errors.push('The video is missing.');
  if (!/lib\/runtime\/scene\.js/.test(html)) errors.push('Lack of <script src="./lib/runtime/scene.js">.');
  if (!/lib\/vendor\/gsap\.min\.js/.test(html)) errors.push('Lack of <script src="./lib/vendor/gsap.min.js"> (HyperFrames connections need GSAP).');
  const rootTag = html.match(/<div[^>]*id=["']root["'][^>]*>/i);
  let meta = null;
  if (!rootTag) errors.push('Lack of <div id="root" ...> it\'s a data-length/data-width/data height.');
  else {
    const attr = (n) => (rootTag[0].match(new RegExp(`data-${n}=["']([^"']+)["']`)) || [])[1];
    meta = { duration: Number(attr('duration')), width: Number(attr('width')), height: Number(attr('height')), fps: Number(attr('fps') || 30) };
    if (!(meta.duration > 0)) errors.push('#root lacks data-duration.');
    if (!meta.width || !meta.height) errors.push('#root lacks data-width/data-height.');
    if (!rootTag[0].includes('data-composition-id')) errors.push('#root is missing data-composition-id="main".');
    if (expect && meta.width && meta.height && (meta.width !== expect.width || meta.height !== expect.height)) {
      errors.push(`Khung ${meta.width}×${meta.height} false: this job selects the frame ${expect.width}×${expect.height}. Adjust the data-width/data-height of #root, html/body/#root and width/height in VideoScene.define.`);
    }
    const def = html.match(/VideoScene\.define\s*\(\s*\{[^]*?\bwidth\s*:\s*(\d+)\s*,\s*height\s*:\s*(\d+)/);
    if (def && meta.width && meta.height && (Number(def[1]) !== meta.width || Number(def[2]) !== meta.height)) {
      errors.push(`VideoScene.define width/height (${def[1]}×${def[2]}) does not match #root (${meta.width}×${meta.height}).`);
    }
  }
  if (restricted) {
    for (const [re, name] of RESTRICTED_PATTERNS) if (re.test(html)) errors.push(`The lockdown scene is not in use ${name} (only use ./lib, no network calls, no other pages).`);
    for (const f of badFetches(html)) errors.push(`The keystroke scene is only fetchable (('./lib/...'): ${f}`);
  }
  const fonts = lintFonts(html);
  errors.push(...fonts.errors);
  warnings.push(...fonts.warnings);
  return { errors, warnings, meta };
}

// ---------- font ----------
const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'emoji', 'math', 'inherit', 'initial', 'unset', 'revert']);
/* * List of available font engines (engine/fonts/fonts.json created by setup.mjs). */
export function availableFonts() {
  try { return JSON.parse(fs.readFileSync(path.join(ENGINE, 'fonts', 'fonts.json'), 'utf8')); } catch { return []; }
}
function splitFamilies(list) {
  return list.split(',').map((s) => s.trim().replace(/^["']|["']$/g, '').trim()).filter(Boolean);
}
/* * Static: any font-family declared (CSS, style inline, ctx.font, fontFamily in JS, CSS variable) must be included in fonts.css. */
export function lintFonts(html) {
  const errors = [];
  const warnings = [];
  const have = new Set(availableFonts().map((f) => f.family.toLowerCase()));
  if (!have.size) return { errors, warnings: ['There is no engine/fonts/fonts.json, ignore the font check'] };
  const used = new Set();
  const add = (list) => { for (const f of splitFamilies(list)) if (!/^var\(/.test(f) && !/[${}]/.test(f)) used.add(f); };
  // CSS: font-family: ...; and JS: fontFamily = '...' · style.fontFamily
  for (const m of html.matchAll(/font-family\s*:\s*([^;}{<>\n]+)/gi)) add(m[1]);
  for (const m of html.matchAll(/fontFamily\s*[:=]\s*(["'`])([^"'`]+)\1/g)) add(m[2]);
  // Shorthand · ctx.font: take names with brackets, or phrases after the font size (... 120px Oswald, sans-serif)
  for (const m of html.matchAll(/(?:\bfont\s*:|\.font\s*=)\s*([^;\n]+)/g)) {
    const v = m[1];
    for (const q of v.matchAll(/(["'])([A-Za-z][A-Za-z0-9 ]*[A-Za-z0-9])\1/g)) {
      if (/\d|\b(px|em)\b/.test(v) && !/^(px|em|rem|pt|bold|normal|italic)$/i.test(q[2])) used.add(q[2].trim());
    }
    const after = v.match(/\d(?:px|em|rem|pt|%)(?:\s*\/\s*[\d.]+\w*)?\s+([A-Za-z][^"'`;]*?)(?:["'`;]|$)/);
    if (after && !/var\(/.test(after[1])) add(after[1]);
  }
  // The CSS variable contains the font list (vd --display: 'Oswald', sans-serif)
  for (const m of html.matchAll(/--[\w-]+\s*:\s*([^;}{]+)/g)) {
    if (/\b(serif|sans-serif|monospace|cursive)\b/.test(m[1]) || /^\s*["'][A-Z]/.test(m[1])) add(m[1]);
  }
  const bad = [...used].filter((f) => !GENERIC_FAMILIES.has(f.toLowerCase()) && !have.has(f.toLowerCase()));
  for (const f of bad) errors.push(`Font off the list: "${f}" , not in engine/fonts (will fall into system font). See AUTHORING chart §4.`);
  if (/₫|&#8363;|&#x20ab;|\\u20ab/i.test(html)) {
    warnings.push('There is a "" symbol: many fonts are misspelled or deviated → write "đ" (vd 3,000,000đ) or "VNĐ" (AUTHORING §5).');
  }
  for (const m of html.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/g)) {
    if (Number(m[1]) < 28) { warnings.push(`There's a font-size ${m[1]}px < 28px: text is too small on the 1080 short edge (minimum 28px, capital ≥ 40px).`); break; }
  }
  if (/-webkit-text-stroke/.test(html) && !/paint-order\s*:\s*stroke/.test(html)) {
    warnings.push('There is a -webkit-text-stroke without the paint-order: stroke fill → border in the font.');
  }
  return { errors, warnings, used: [...used] };
}

/* * Limit one HyperFrames turn by scene length: 10 minutes + 2 minutes for every 8 seconds of video, a maximum of 3 hours. */
export function hfTimeoutMs(durationS = 8) {
  return Math.min(180, 10 + 2 * Math.ceil(Math.max(0, Number(durationS) || 8) / 8)) * 60 * 1000;
}
/* * data-duration of <sceneDir>/index.html (args[1] of snapshot/render); not read → 8. */
function sceneDuration(sceneDir) {
  try { return Number(/data-duration=["']([\d.]+)["']/.exec(fs.readFileSync(path.join(sceneDir, 'index.html'), 'utf8'))?.[1]) || 8; } catch { return 8; }
}

/* * Run HyperFrames CLI: wait for a free slot (acquireSlot), with time limits (by scene duration, hfTimeoutMs) so as not to hang indefinitely. */
export async function runHF(args, { cwd, onLine, env, timeoutMs = hfTimeoutMs(sceneDuration(args[1] || cwd || '.')) } = {}) {
  const release = await acquireSlot({ onWait: () => onLine?.('wait for the HyperFrames to run...') });
  try {
    return await new Promise((resolve) => {
      const p = spawn(process.execPath, [HF_BIN, ...args], { cwd, env: { ...hfEnv(), ...(env || {}) }, windowsHide: true });
      let out = '';
      const timer = setTimeout(() => { out += `\n[reelfactory] So many hyperframes ${Math.round(timeoutMs / 1000)}S, stop\n`; p.kill(); }, timeoutMs);
      const feed = (d) => {
        const s = d.toString();
        out += s;
        if (onLine) for (const l of s.split(/\r?\n/)) if (l.trim()) onLine(l);
      };
      p.stdout.on('data', feed);
      p.stderr.on('data', feed);
      p.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out: out + String(e) }); });
      p.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
    });
  } finally {
    release();
  }
}

export function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const { timeoutMs, ...rest } = opts;
    const p = spawn(cmd, args, { windowsHide: true, ...rest });
    let out = '';
    const timer = timeoutMs ? setTimeout(() => { out += `
[Too much ${timeoutMs / 1000}[Sighs, stop]`; p.kill('SIGKILL'); }, timeoutMs) : null;
    p.on('close', () => timer && clearTimeout(timer));
    p.stdout?.on('data', (d) => (out += d));
    p.stderr?.on('data', (d) => (out += d));
    p.on('error', (e) => resolve({ code: -1, out: String(e) }));
    p.on('close', (code) => resolve({ code, out }));
  });
}

export function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('-')) {
      const k = a.replace(/^-+/, '');
      const v = argv[i + 1] && !argv[i + 1].startsWith('-') ? argv[++i] : true;
      opt[k] = v;
    } else pos.push(a);
  }
  return { pos, opt };
}

export async function probe(file) {
  const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,r_frame_rate,nb_frames,pix_fmt:format=duration', '-of', 'json', file]);
  try { return JSON.parse(r.out); } catch { return null; }
}
