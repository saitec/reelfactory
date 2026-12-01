// Anthropic key user entered in the app (screen "Check machine"), saved outside repo: <REELFACTORY_HOME|~/.reelfactory>/credentials.json.
// Priority order (config.mjs pressed at startup and every save/rotate):
// 1. the input key in the app (this file) 2. the ANTHROPIC_API_KEY environment variable of the process 3. the ANTHROPIC_API _KEY in .env at the root repo
// NEVER write the log/response key: out only the last four characters (keyHint).
// File: POSIX chmod 600; Windows icacls removed inheritance permissions, only granted to current users (+ SYSTEM).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

export const userHome = () => path.resolve(process.env.REELFACTORY_HOME || path.join(os.homedir(), '.reelfactory'));
export const credFile = () => path.join(userHome(), 'credentials.json');

/* * The key looks valid in form (no network calls): 20-300 characters, no white space, no control character. */
export function keyShapeOk(k) {
  return typeof k === 'string' && /^[\x21-\x7e]{20,300}$/.test(k);
}
/* * Only the last four characters, so that the user can tell which key is being used */
export const keyHint = (k) => (k ? '…' + String(k).slice(-4) : null);
const fp = (k) => crypto.createHash('sha256').update(String(k)).digest('hex').slice(0, 16);

function readCred() {
  try { return JSON.parse(fs.readFileSync(credFile(), 'utf8')) || {}; } catch { return {}; }
}

/* * Read/write only file owner privileges */
function restrict(file) {
  if (process.platform !== 'win32') { try { fs.chmodSync(file, 0o600); return true; } catch { return false; } }
  const user = process.env.USERDOMAIN && process.env.USERNAME ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}` : process.env.USERNAME;
  if (!user) return false;
  const r = spawnSync('icacls', [file, '/inheritance:r', '/grant:r', `${user}:(R,W,D)`, '/grant:r', '*S-1-5-18:(F)'], { windowsHide: true, encoding: 'utf8', timeout: 10000 });
  return r.status === 0;
}

/* * Is the key file read-only: true | false | null (no file / cannot be checked). */
export function credFileRestricted() {
  const file = credFile();
  if (!fs.existsSync(file)) return null;
  if (process.platform !== 'win32') { try { return (fs.statSync(file).mode & 0o077) === 0; } catch { return null; } }
  const r = spawnSync('icacls', [file], { windowsHide: true, encoding: 'utf8', timeout: 10000 });
  if (r.status !== 0) return null;
  const out = String(r.stdout || '');
  // inheritance rights (I) or grant to the broad → uncompressed group
  if (/\(I\)/.test(out) || /Everyone|\\Users:|Authenticated Users|BUILTIN\\/i.test(out) || /\*S-1-1-0|\*S-1-5-11|\*S-1-5-32-545/.test(out)) return false;
  return true;
}

/* * The key is stored in the app, or null. */
export function readUserKey() {
  const k = readCred().anthropicApiKey;
  return keyShapeOk(k) ? k : null;
}

/* * The key is in */
export function saveUserKey(key) {
  const k = String(key || '').trim();
  if (!keyShapeOk(k)) throw new Error('Invalid key (20-300 characters, without spaces)');
  fs.mkdirSync(userHome(), { recursive: true });
  const file = credFile();
  const data = { ...readCred(), anthropicApiKey: k, savedAt: new Date().toISOString() };
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  restrict(tmp);
  fs.renameSync(tmp, file);
  const restricted = restrict(file);
  return { hint: keyHint(k), restricted };
}

/* * Delete the saved key in the app (keep other credentials.json items if any). */
export function removeUserKey() {
  const file = credFile();
  const data = readCred();
  if (!('anthropicApiKey' in data)) return false;
  delete data.anthropicApiKey; delete data.savedAt;
  if (Object.keys(data).length) { fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 }); restrict(file); }
  else fs.rmSync(file, { force: true });
  return true;
}

// ---- key checks with the cheapest API: GET /v1/models?limit=1 (no token needed) ----
const cache = new Map(); // fingerprint → { at, result }
const CACHE_MS = 10 * 60 * 1000;

/* *
 * Check the key with Anthropic|false|null, status, code, checkedAt }
 * valid null = cannot be concluded (network failure, server error, overload).
 *   code: ok | invalid (401) | forbidden (403) | rate_limited (429) | network | server | unknown
 * No throwing errors, no key in the result.
 */
export async function checkKey(key, { fresh = false, timeoutMs = 10000 } = {}) {
  if (!key) return { valid: false, status: null, code: 'missing', checkedAt: new Date().toISOString() };
  const f = fp(key);
  const hit = cache.get(f);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.result;
  const base = String(process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
  let result;
  try {
    const r = await fetch(`${base}/v1/models?limit=1`, {
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const s = r.status;
    const code = s === 200 ? 'ok' : s === 401 ? 'invalid' : s === 403 ? 'forbidden' : s === 429 ? 'rate_limited' : s >= 500 ? 'server' : 'unknown';
    // 429: valid key but is being restricted → still considered valid
    result = { valid: s === 200 || s === 429 ? true : s === 401 || s === 403 ? false : null, status: s, code, checkedAt: new Date().toISOString() };
    try { await r.body?.cancel(); } catch { /* Let it go */ }
  } catch {
    result = { valid: null, status: null, code: 'network', checkedAt: new Date().toISOString() };
  }
  if (result.valid !== null) cache.set(f, { at: Date.now(), result });
  return result;
}
/* * The most recent check result of a key (no network call), or null. */
export function cachedCheck(key) {
  const hit = key && cache.get(fp(key));
  return hit && Date.now() - hit.at < CACHE_MS ? hit.result : null;
}
/* * The key recording was just returned by the API 401/403 at build (to check the correct pager without having to call back). */
export function markKeyRejected(key, status) {
  if (key) cache.set(fp(key), { at: Date.now(), result: { valid: false, status, code: status === 403 ? 'forbidden' : 'invalid', checkedAt: new Date().toISOString() } });
}
