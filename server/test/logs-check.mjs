#!/usr/bin/env node
// Log control (server/logs.mjs): password filter, easy to understand error sentence, read log tail, block path traversal + strange origin
// node server/test/logs-check.mjs → only the part that doesn't need a server
// node server/test/logs-check.mjs 4400 → adding the HTTP part on the running server (only GET, no writing)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { redact, explain, tailFile, jobLog, logText } from '../logs.mjs';

let fail = 0; let pass = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra); } };

// The first secret filter
const home = os.homedir();
const SECRETS = [
  ['sk-ant-api03-AbCdEf1234567890_xyzXYZ-0987', 'the key is Anthropic sk-ant-'],
  ['sk-proj-ABCDEFGHIJKLMNOP1234567890', 'the key is OpenAI sk-proj'],
  ['ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 'token GitHub'],
  ['xoxb-1234567890-abcdefghijkl', 'token Slack'],
  ['AIzaSyA1234567890abcdefghijklmnopqrstuv', 'the Google key'],
  ['AKIAABCDEFGHIJKLMNOP', 'AWS key'],
  ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U', 'JWT'],
];
for (const [sec, name] of SECRETS) {
  const out = redact(`error calling the API with ${sec} there you go`);
  ok(!out.includes(sec) && out.includes('[ is hidden ]'), `redact ${name}`, out);
}
const lines = {
  'ANTHROPIC_API_KEY=abc123secretvalue': 'abc123secretvalue',
  'export OPENAI_API_KEY="qwe-rty-123456"': 'qwe-rty-123456',
  'MOTAPIS_API_KEY: zzzz9999': 'zzzz9999',
  'GITHUB_TOKEN=gho_short123': 'gho_short123',
  'Authorization: Bearer abcdef0123456789abcdef': 'abcdef0123456789abcdef',
  'authorization: Basic dXNlcjpwYXNzd29yZA==': 'dXNlcjpwYXNzd29yZA==',
  '{"headers":{"x-api-key":"k-1234567890"}}': 'k-1234567890',
  '{"api_key": "hunter2hunter2"}': 'hunter2hunter2',
  'password=Tr0ub4dor&3': 'Tr0ub4dor',
  'GET https://api.example.com/v1?key=SECRETKEY123&x=1': 'SECRETKEY123',
  'https://user:pa55word@host.example.com/repo.git': 'pa55word',
  'Cookie: session=abcdef123456': 'session=abcdef123456',
};
for (const [line, secret] of Object.entries(lines)) {
  const out = redact(line);
  ok(!out.includes(secret), `redact "${line.slice(0, 32)}…"`, out);
}
// no regular break: token number, path in job, Vietnamese
ok(redact('in 12.3k / out 4.5k tokens, outputTokens: 4500').includes('4500'), 'redact keeps the token number (not secret)');
ok(redact('state → error: HyperFrames rendered error (code 1)') === 'state → error: HyperFrames rendered error (code 1)', 'redact retains the same Vietnamese sentence');
// ♪ The way home ♪
for (const p of [path.join(home, 'Videos', 'a.mp4'), home.replace(/\\/g, '/') + '/x/y.json', home.replace(/\\/g, '\\\\') + '\\\\z']) {
  const out = redact(`file ${p} I'm sorry about that`);
  ok(!out.toLowerCase().includes(home.toLowerCase()) && !out.toLowerCase().includes(home.replace(/\\/g, '/').toLowerCase()) && out.includes('~'), `redact the home path${p.slice(-12)})`, out);
}

// The second error is obvious
const WHY = {
  'API 401 AuthenticationError: 401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}': 'api_key',
  'Invalid API key · Please run /login': 'claude_login',
  'API 429 {"type":"error","error":{"type":"rate_limit_error"}}': 'quota',
  'Your credit balance is too low to access the Anthropic API': 'quota',
  'spawn ffmpeg ENOENT': 'ffmpeg',
  "No module named 'faster_whisper'": 'python',
  'ENOSPC: no space left on device, write': 'disk',
  'the drive is 1.2 GB, it needs ≥ 5.0 GB': 'disk',
  'Claude Code is late': 'timeout',
  'error analysis: Library cublas64_12.dll is not found or cannot be loaded': 'cuda',
  'the server restarts while the job is running': 'interrupted',
  'Overloaded (529)': 'overloaded',
  'I can\'t hear a word in the video': 'no_speech',
};
for (const [msg, code] of Object.entries(WHY)) ok(explain(msg) === code, `explain → ${code}`, `${explain(msg)} ← ${msg}`);
ok(explain('that\'s a weird mistake. No one has ever seen xyz before') === null, 'explain is a strange error → null');
ok(explain('HyperFrames rendering error (code 1) is not supported', ['render 40% capture 401/600']) === 'scene_invalid', 'explain not wrong 401/600 frame is error 401');

// ---- 3. read tail + job diary
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'logs-check-'));
try {
  const jd = path.join(tmp, 'jobs'); const ed = path.join(tmp, 'edits');
  fs.mkdirSync(path.join(jd, 'j1'), { recursive: true }); fs.mkdirSync(path.join(ed, 'e1'), { recursive: true });
  const many = Array.from({ length: 500 }, (_, i) => `[10:00:${String(i % 60).padStart(2, '0')}] line ${i}`);
  many.push('[10:01:00] state → generating', `[10:01:01] calling the API with ANTHROPIC_API_KEY=sk-ant-api03-secretsecretsecret123`, `[10:01:02] reading ${path.join(home, 'secret.txt')}`, '[10:01:03] state → error: API 401 AuthenticationError');
  fs.writeFileSync(path.join(jd, 'j1', 'log.txt'), many.join('\n') + '\n');
  const tf = tailFile(path.join(jd, 'j1', 'log.txt'));
  ok(tf.lines.length === 300 && tf.truncated && tf.total === 504, 'tailfile 300 last line', JSON.stringify({ n: tf.lines.length, t: tf.total }));
  const ctx = { jobsDir: jd, editsDir: ed, readJob: (id) => (id === 'j1' ? { id, status: 'error', error: 'API 401 AuthenticationError sk-ant-api03-secretsecretsecret123', templateId: '009' } : null),
    readEdit: (id) => (id === 'e1' ? { id, status: 'error', step: 'analyzed', error: 'error analysis: CUDA has failed', sourceName: 'clip.mp4' } : null) };
  const v = jobLog('job', 'j1', ctx);
  const all = JSON.stringify(v);
  ok(v && v.failed && v.step === 'generating' && v.why === 'api_key', 'jobLog: failure step + error code', JSON.stringify({ step: v?.step, why: v?.why }));
  ok(!all.includes('secretsecret') && !all.toLowerCase().includes(home.toLowerCase().replace(/\\/g, '\\\\')), 'jobLog not showing key/home path');
  ok(!logText(v).includes('secretsecret'), 'file .txt not unlocked');
  const e = jobLog('edit', 'e1', ctx);
  ok(e && e.step === 'analyzed' && e.why === 'cuda', 'jobLog edit: step + CUDA error code', JSON.stringify({ step: e?.step, why: e?.why }));
  for (const bad of ['..', '../jobs', '..\\j1', 'j1/../j1', '', 'a'.repeat(81), 'j1.', '%2e%2e']) ok(jobLog('job', bad, ctx) === null, `jobLog blocked id "${bad.slice(0, 12)}"`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// ---- 4. HTTP on the server is running (GET only) ----
const port = Number(process.argv[2]);
function get(p, headers = {}, method = 'GET') {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, body: b }));
    });
    req.on('error', (e) => resolve({ code: 0, body: e.message }));
    req.end();
  });
}
if (port) {
  const s = await get('/api/logs/server');
  ok(s.code === 200 && Array.isArray(JSON.parse(s.body).lines), 'GET /api/logs/server 200');
  ok(!/sk-ant-[A-Za-z0-9]{10}/.test(s.body) && !s.body.toLowerCase().includes(home.toLowerCase().replace(/\\/g, '\\\\')), 'log server not revealing the key/home path');
  for (const p of ['/api/logs/job/..', '/api/logs/job/..%2F..%2Fpackage.json', '/api/logs/job/%2e%2e', '/api/logs/edit/..%5C..%5Cserver', '/api/logs/job/a%2Fb', '/api/logs/job/' + 'x'.repeat(81), '/api/logs/job/x.y', '/api/logs/foo/abc', '/api/logs/job/../../package.json']) {
    const r = await get(p);
    ok([400, 404].includes(r.code) && !r.body.includes('"version"') && !r.body.includes('"lines"'), `stop it! ${p.slice(0, 44)} → ${r.code}`);
  }
  const nf = await get('/api/logs/job/khong-co-job-nay');
  ok(nf.code === 404, 'job not found → 404');
  const evil = await get('/api/logs/server', { Origin: 'http://evil.example' });
  ok(evil.code === 403, 'Originally → 403', String(evil.code));
  const own = await get('/api/logs/server', { Origin: `http://127.0.0.1:${port}` });
  ok(own.code === 200, 'Origin of the app → 200');
  const post = await get('/api/logs/server', {}, 'POST');
  ok(post.code === 403 || post.code === 405, 'POST → rejected (read only)', String(post.code));
  const del = await get('/api/logs/job/abc', {}, 'DELETE');
  ok([403, 405].includes(del.code), 'Delete → was rejected', String(del.code));
  const rebind = await get('/api/logs/server', { Host: 'evil.example' });
  ok(rebind.code === 421, 'DNS rebinding → 421');
  // one real error job (if any): error code + .txt load
  const jobs = JSON.parse((await get('/api/jobs')).body);
  const bad = jobs.find((j) => j.status === 'error');
  if (bad) {
    const r = await get('/api/logs/job/' + bad.id);
    const v = JSON.parse(r.body);
    ok(r.code === 200 && v.failed && v.lines.length > 0, `diary of a job error ${bad.id}: ${v.why || 'no code'} - Step by step ${v.step}`);
    const d = await get('/api/logs/job/' + bad.id + '?download=1');
    ok(d.code === 200 && /attachment; filename="reelfactory-job-[\w-]+-log\.txt"/.test(d.headers['content-disposition'] || '') && /^text\/plain/.test(d.headers['content-type']), 'load .txt with Content-Disposition');
  } else console.log('(no job error to try loading .txt)');
  const eds = JSON.parse((await get('/api/edits')).body);
  if (eds[0]) { const r = await get('/api/logs/edit/' + eds[0].id); ok(r.code === 200 && Array.isArray(JSON.parse(r.body).lines), 'diary edit 200'); }
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
