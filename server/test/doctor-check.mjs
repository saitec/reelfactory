#!/usr/bin/env node
// Check the server/doctor.mjs + enter the key in the app (generator/user-key.mjs), not call Anthropic:
// - the fake Anthropic server (ANTHROPIC_BASE_URL): key GOOD → 200, other key → 401
// - activate a separate ReelFactory server (port 4473, REELFACTORY_HOME temporary, no .env key, not found Claude Code)
// - GET /api/doctor correct; false key → message not valid; correct key → AI setting up the scene reached; deleted key
// - no response/logs containing the key; only reveals the last 4 characters; user-readable key file (Windows: icacls)
// - runApi encounters 401 → authError + easy to understand sentence
// node server/test/doctor-check.mjs (all parts, not needed for networking)
// node server/test/doctor-check.mjs --live (plus: false key called api.anthropic.com true → 401 = not valid)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORT = 4473;
const FAKE = 'sk-ant-api03-FAKEdoctorCheck0000000000000000000000-zzQ1';
const GOOD = 'sk-ant-api03-GOODdoctorCheck111111111111111111111111-ok77';
let fail = 0; let pass = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const leaks = (s) => s.includes(FAKE) || s.includes(GOOD) || /sk-ant-[A-Za-z0-9_-]{12,}/.test(s);

// - What is it?
const seen = [];
const mock = http.createServer((req, res) => {
  const k = req.headers['x-api-key'];
  seen.push(`${req.method} ${req.url.split('?')[0]}`);
  req.resume();
  if (k === GOOD && req.url.startsWith('/v1/models')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"data":[{"id":"claude-haiku-5-5"}],"has_more":true}'); }
  res.writeHead(401, { 'content-type': 'application/json' });
  res.end('{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const MOCK = `http://127.0.0.1:${mock.address().port}`;

// .env of repo: no reading of content, only mtime + before/after size
const envStamp = () => { try { const st = fs.statSync(path.join(ROOT, '.env')); return `${st.mtimeMs}:${st.size}`; } catch { return 'none'; } };
const ENV_BEFORE = envStamp();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reelfactory-doctor-'));
const fakeHome = path.join(tmp, 'home'); fs.mkdirSync(fakeHome);
const lrHome = path.join(tmp, 'reelfactory');

// ---- 1. runApi meets 401 (in this process, do not touch .env: set the key before loading config) ----
process.env.REELFACTORY_HOME = lrHome;
process.env.ANTHROPIC_API_KEY = FAKE;
process.env.ANTHROPIC_BASE_URL = MOCK;
const { runApi, authMessage } = await import('../../generator/api.mjs');
const { keyInfo } = await import('../../generator/config.mjs');
const { keyShapeOk, keyHint } = await import('../../generator/user-key.mjs');
ok(keyInfo().source === 'env' && keyInfo().hint === '…' + FAKE.slice(-4), 'config: environment key, only reveals the last four characters', JSON.stringify(keyInfo()));
ok(!keyShapeOk('abc') && !keyShapeOk('sk-ant-has space inside 1234567890') && keyShapeOk(FAKE), 'keyShapeOk: filtered for wrong key');
ok(keyHint(FAKE) === '…zzQ1', 'keyHint only lasts four characters');
const jobDir = path.join(tmp, 'job'); fs.mkdirSync(jobDir);
const r401 = await runApi({ id: 'x', templateId: '009', model: { id: 'claude-haiku-5-5' } }, jobDir, 'test', () => {});
ok(r401.ok === false && r401.authError === true && r401.status === 401, 'runApi: 401 → authError', JSON.stringify({ ok: r401.ok, authError: r401.authError, status: r401.status }));
ok(/invalid/i.test(r401.error) && /Check Engine|System check/.test(r401.error) && !leaks(r401.error), 'runApi: easy to understand error statement, does not contain a key', r401.error);
ok(/Claude Code/.test(authMessage(401, { claudeAvailable: true })), 'authMessage: there is Claude Code → suggestion to transfer Claude Code');

// V7: Claude Code has the command but cannot read it `auth status` → loggedIn null = "Unknown", not counted
const fakeClaude = path.join(tmp, 'claude-cu.cmd');
fs.writeFileSync(fakeClaude, '@echo 1.0.0\r\n');
process.env.CLAUDE_BIN = fakeClaude;
const { doctor } = await import('../../server/doctor.mjs');
const dv = await doctor({ deep: true });
const cv = dv.items.find((i) => i.id === 'claude'); const av = dv.items.find((i) => i.id === 'ai');
ok(cv.installed === true && cv.loggedIn === null && cv.status === 'warn' && cv.fix?.cmd === 'claude auth login', 'V7: cannot read auth status → Claude Code "Unknown" (warn), with login command', JSON.stringify(cv));
ok(av.status === 'missing' && av.reason === 'key_invalid' && dv.requiredOk === false, 'V7: Unknown login + wrong key → AI setting missing, requiredOk=false', JSON.stringify(av));
ok(typeof dv.videosCount === 'number', 'there\'s videosCount');
delete process.env.CLAUDE_BIN;

// The second private server
const env = { ...process.env, PORT: String(PORT), REELFACTORY_SKIP_UPDATE: '1', REELFACTORY_HOME: lrHome, ANTHROPIC_API_KEY: '', ANTHROPIC_BASE_URL: MOCK,
  USERPROFILE: fakeHome, HOME: fakeHome, CLAUDE_BIN: path.join(tmp, 'khong-co-claude.exe') };
const srv = spawn(process.execPath, ['server/server.mjs'], { cwd: ROOT, env, windowsHide: true });
let srvLog = '';
srv.stdout.on('data', (d) => { srvLog += d; });
srv.stderr.on('data', (d) => { srvLog += d; });
const H = { Host: `127.0.0.1:${PORT}` };
function req(method, p, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { ...H, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let s = ''; res.setEncoding('utf8'); res.on('data', (c) => { s += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch { /* not JSON */ } resolve({ status: res.statusCode, text: s, json: j }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
try {
  for (let i = 0; i < 60; i++) { try { if ((await req('GET', '/api/version')).status === 200) break; } catch { /* Not up yet */ } await sleep(500); }

  // the result type
  const d1 = await req('GET', '/api/doctor');
  const j = d1.json || {};
  ok(d1.status === 200, 'GET /api/doctor 200', d1.status);
  const IDS = ['node', 'ffmpeg', 'chrome', 'disk', 'ai', 'apikey', 'claude', 'voice', 'git', 'ollama'];
  ok(Array.isArray(j.items) && IDS.every((id) => j.items.some((i) => i.id === id)), 'that\'s 10 of them', (j.items || []).map((i) => i.id).join(','));
  ok((j.items || []).every((i) => ['required', 'optional'].includes(i.level) && ['ok', 'missing', 'warn', 'off', 'bad'].includes(i.status) && (i.fix === null || typeof i.fix === 'object')), 'each item has the correct level/status/fix');
  ok(['node', 'ffmpeg', 'chrome', 'disk', 'ai'].every((id) => j.items.find((i) => i.id === id)?.level === 'required'), 'node/ffmpeg/chrome/disk/ai is required');
  ok(typeof j.requiredOk === 'boolean' && typeof j.jobsCount === 'number' && typeof j.videosCount === 'number' && typeof j.platform === 'string', 'requiredOk/jobsCount/videosCount/platform');
  // V3: GET /api/doctor only receives from the app itself + 30 s cache
  const ev = await req('GET', '/api/doctor', undefined, { Origin: 'https://evil.example' });
  ok(ev.status === 403, 'V3: GET /api/doctor from Origin unknown → 403', ev.status);
  const cs = await req('GET', '/api/doctor', undefined, { 'Sec-Fetch-Site': 'cross-site' });
  ok(cs.status === 403, 'V3: GET /api/doctor Sec-Fetch-Site cross-site (img/no-cors) → 403', cs.status);
  const so = await req('GET', '/api/doctor', undefined, { 'Sec-Fetch-Site': 'same-origin', Origin: `http://127.0.0.1:${PORT}` });
  ok(so.status === 200, 'V3: GET from the same-origin app → 200', so.status);
  const t0 = Date.now(); const c2 = await req('GET', '/api/doctor'); const dt = Date.now() - t0;
  ok(c2.json?.checkedAt === j.checkedAt && dt < 500, 'V3: call back in 30 s using cache results (no spawn)', `${dt} ms`);
  ok(j.firstVideo?.templateId === '009' && j.firstVideo.aspect === '9:16' && j.firstVideo.durationS >= 8 && j.firstVideo.durationS <= 15 && /[a-z]/i.test(j.firstVideo.content?.en || j.firstVideo.content?.vi || ''), 'first video: sample 009, 9:16, 8-15 s, has sample content');
  const ai1 = j.items.find((i) => i.id === 'ai');
  ok(j.key?.present === false && ai1.status === 'missing' && j.requiredOk === false, 'not locked + no Claude Code → AI setting missing, requiredOk=false', JSON.stringify({ key: j.key, ai: ai1 }));
  ok(j.items.find((i) => i.id === 'claude')?.status === 'off' && j.items.find((i) => i.id === 'claude').fix?.cmd, 'Claude Code not installed → commands are in place');

  // blocked recording from a foreign page, wrong key
  const bad = await req('POST', '/api/doctor/key', { key: FAKE }, { Origin: 'https://evil.example' });
  ok(bad.status === 403 && !fs.existsSync(path.join(lrHome, 'credentials.json')), 'Origin unknown → 403, not stored', bad.status);
  await sleep(1600);
  const shape = await req('POST', '/api/doctor/key', { key: 'abc def' });
  ok(shape.status === 400 && shape.json?.code === 'shape', 'wrong shape → 400, code=shape (client translates)', shape.status);
  await sleep(1600);
  const arr = await req('POST', '/api/doctor/key', { key: [FAKE] });
  ok(arr.status === 400, 'the key is in array → 400', arr.status);
  await sleep(1600);
  const nopfx = await req('POST', '/api/doctor/key', { key: 'abcdefghijklmnopqrstuvwxyz0123456789' });
  ok(nopfx.status === 400, 'key that does not start with sk-ant- → 400', nopfx.status);

  // false key → not valid
  await sleep(1600);
  const s1 = await req('POST', '/api/doctor/key', { key: FAKE }, { Origin: `http://127.0.0.1:${PORT}` });
  ok(s1.status === 200 && s1.json?.check?.valid === false && s1.json.check.code === 'invalid' && s1.json.check.status === 401, 'false key → invalid message (401)', s1.text.slice(0, 200));
  ok(s1.json?.key?.source === 'app' && s1.json.key.hint === '…' + FAKE.slice(-4), 'source key = app, hint last four characters');
  ok(!leaks(s1.text), 'response keyed, not containing key');
  const credFile = path.join(lrHome, 'credentials.json');
  ok(fs.existsSync(credFile) && JSON.parse(fs.readFileSync(credFile, 'utf8')).anthropicApiKey === FAKE, 'the key is stored in REELFACTORY_HOME/credentials.json');
  ok(envStamp() === ENV_BEFORE, 'no .env of repo (only correction time + file size, no reading content)');
  if (process.platform === 'win32') {
    const acl = spawnSync('icacls', [credFile], { encoding: 'utf8' }).stdout;
    ok(!/Everyone|BUILTIN\\Users|Authenticated Users|Administrators/i.test(acl) && new RegExp(process.env.USERNAME, 'i').test(acl), 'file key: only user (+SYSTEM) has permissions', acl.trim());
  } else ok((fs.statSync(credFile).mode & 0o077) === 0, 'the file is chmod 600');
  ok(s1.json?.restricted === true, 'V4: report restricted=true');
  const d2 = await req('GET', '/api/doctor');
  ok(d2.json?.items?.find((i) => i.id === 'apikey')?.fileRestricted === true, 'V4: Check the machine to read file restricted (fileRestricted=true)');
  ok(d2.json?.items?.find((i) => i.id === 'apikey')?.status === 'bad' && d2.json.items.find((i) => i.id === 'ai').status === 'missing', 'Check engine: false key = wrong key, AI still missing');
  ok(!leaks(d2.text), 'GET /api/doctor does not contain a key');

  // key correct → reached
  await sleep(1600);
  const s2 = await req('POST', '/api/doctor/key', { key: GOOD });
  ok(s2.json?.check?.valid === true && s2.json.check.code === 'ok', 'key is correct → valid', s2.text.slice(0, 200));
  const d3 = await req('GET', '/api/doctor');
  const ai3 = d3.json?.items?.find((i) => i.id === 'ai');
  ok(ai3?.status === 'ok' && ai3.value === 'api' && d3.json.items.find((i) => i.id === 'apikey').status === 'ok', 'key is correct → AI builds scenes through API');
  const cfg = await req('GET', '/api/config');
  ok(cfg.json?.apiAvailable === true, '/api/config sees the new key right away, no need to restart');
  await sleep(1600);
  const t1 = await req('POST', '/api/doctor/key/test');
  ok(t1.json?.check?.valid === true && !leaks(t1.text), 'POST /api/doctor/key/test is valid, not a key');
  const rate = await req('POST', '/api/doctor/key/test');
  ok(rate.status === 429, 'continue clicking → 429', rate.status);
  ok(seen.some((s) => s === 'GET /v1/models'), 'keyed with GET /v1/models (no token required)');

  // - What's that?
  await sleep(1600);
  const del = await req('DELETE', '/api/doctor/key');
  ok(del.json?.removed === true && del.json.key.present === false && !fs.existsSync(credFile), 'DELETE: delete the key in the app, file disappears');
  ok(!leaks(srvLog), 'log server does not contain key');
} finally {
  srv.kill();
  mock.close();
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* Let it go */ }
}

// ---- 3. (optional) fake key with real Anthropic ----
if (process.argv.includes('--live')) {
  const { checkKey } = await import('../../generator/user-key.mjs');
  delete process.env.ANTHROPIC_BASE_URL;
  const r = await checkKey(FAKE, { fresh: true });
  ok(r.valid === false && r.status === 401, 'live: fake password for api.anthropic.com → 401, not valid', JSON.stringify(r));
  await sleep(1500); // Node/Windows: to have the TLS socket complete before exiting (avoid assert libuv at exit)
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
