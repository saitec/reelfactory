// Read .env at the root (no overwriting of existing environment variables). NEVER print/log key value.
// Anthropic key, order of priority: 1. key entered in the app (~/.reelfactory/credentials.json, see user-key.mjs)
// 2. ANTHROPIC_API_KEY of the environment 3. ANTHRO PIC_API _KEY in .env. The winning key is placed in process.env.ANTHROPic_API_key
// so that all API calls are shared.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUserKey, keyHint } from './user-key.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadEnvFile() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const raw of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[k] === undefined) process.env[k] = v;
  }
}
const keyFromEnv = !!process.env.ANTHROPIC_API_KEY;
loadEnvFile();
// environment key/.env (kept in memory to delete app key and return this correct key)
const BASE_KEY = process.env.ANTHROPIC_API_KEY || '';
const BASE_SOURCE = BASE_KEY ? (keyFromEnv ? 'env' : 'dotenv') : null;
let keySource = BASE_SOURCE;

/* * Press the key priority order (called after saving/turning keys in app). */
export function applyKeyPriority() {
  const user = readUserKey();
  if (user) { process.env.ANTHROPIC_API_KEY = user; keySource = 'app'; }
  else if (BASE_KEY) { process.env.ANTHROPIC_API_KEY = BASE_KEY; keySource = BASE_SOURCE; }
  else { delete process.env.ANTHROPIC_API_KEY; keySource = null; }
  return keyInfo();
}
/* * { present, source: app|env|dotenv|null, hint: '...abcd' }, never has a full key. */
export function keyInfo() {
  const k = process.env.ANTHROPIC_API_KEY;
  return { present: !!k, source: k ? keySource : null, hint: keyHint(k), envAlso: !!BASE_KEY && keySource === 'app' };
}
applyKeyPriority();

export const config = {
  root: ROOT,
  hasApiKey: () => !!process.env.ANTHROPIC_API_KEY,
  genModel: () => process.env.GEN_MODEL || 'claude-haiku-5-5',
  reviewModel: () => process.env.REVIEW_MODEL || 'claude-opus-5-5',
  maxReviewRounds: () => Math.max(0, Math.min(2, Number(process.env.REVIEW_ROUNDS ?? 2))),
  outputDir: () => (process.env.OUTPUT_DIR ? path.resolve(ROOT, process.env.OUTPUT_DIR) : null),
};

// Price USD · 1 million tokens (Anthropic price chart, updated 2026-11).
export const PRICES = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheRead: 0.01 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.10 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.20 },
  'claude-fable-5-2': { in: 8, out: 40, cacheRead: 0.20 },
};
// Model writing by job. 'auto' = suggested by pattern: 3D/shader → Opus, 2D → Sonnet (simpler, good enough for DOM/SVG/Canvas).
export const MODEL_IDS = { opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5' };
export const MODEL_CHOICES = ['auto', 'opus', 'sonnet', 'haiku'];
export function isHeavyTechnique(technique = []) {
  return (Array.isArray(technique) ? technique : [technique]).some((t) => /three|webgl|shader/i.test(String(t)));
}
export function recommendModel(technique) { return isHeavyTechnique(technique) ? 'opus' : 'sonnet'; }
/* * choice (auto|opus|sonnet|haiku|full id) → { choice, alias, id, why } */
export function resolveModel(choice, technique) {
  const c = String(choice || 'auto').toLowerCase().trim();
  if (c === 'auto' || !c) {
    const alias = recommendModel(technique);
    return { choice: 'auto', alias, id: MODEL_IDS[alias], why: alias === 'opus' ? '3D model/shader' : '2D model' };
  }
  if (MODEL_IDS[c]) return { choice: c, alias: c, id: MODEL_IDS[c], why: 'user selects' };
  if (/^claude-[\w.-]+$/.test(c)) return { choice: c, alias: c, id: c, why: 'user selects' };
  throw new Error(`The model is invalid: ${choice} (auto|opus|sonnet|haiku)`);
}

export function costOf(model, usage) {
  const p = PRICES[model] || PRICES['claude-opus-5-5'];
  const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) * 1.25;
  const cr = usage.cache_read_input_tokens || 0;
  return (inTok * p.in + cr * p.cacheRead + (usage.output_tokens || 0) * p.out) / 1e6;
}
