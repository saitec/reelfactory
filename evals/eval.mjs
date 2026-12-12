// eval_reel: grade a finished reel against the bar in evals/rubric.md.
// The machine measures what can be measured (size, ratio, duration, audio, a/v drift).
// A person or an agent scores what can't (story, pacing, brand, proof).
// Writes eval.json + eval.md next to the reel, or into jobs/<id>/ for a job.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LINES = ['story', 'pacing', 'brand', 'craft', 'proof'];
const RATIOS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '4:3': [1440, 1080], '3:4': [1080, 1440], '1:1': [1080, 1080] };

function ffprobe(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration',
    '-of', 'json', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffprobe failed on ${file}: ${(r.stderr || '').trim() || 'is ffmpeg installed?'}`);
  return JSON.parse(r.stdout);
}

const fps = (s) => { if (!s) return null; const [a, b] = s.split('/').map(Number); return b ? +(a / b).toFixed(3) : a; };

function loudness(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /I:\s+(-?[\d.]+) LUFS/.exec((r.stderr || '').split('Summary:').pop() || '');
  return m ? +m[1] : null;
}

// Machine checks. Each one is pass/fail with the measured value, so nobody has to trust a summary.
export function measure(file, { ratio = '9:16', maxSeconds, minSeconds = 3 } = {}) {
  const p = ffprobe(file);
  const v = p.streams.find((s) => s.codec_type === 'video');
  const a = p.streams.find((s) => s.codec_type === 'audio');
  const dur = +p.format.duration;
  const checks = [];
  const add = (name, ok, value, want) => checks.push({ name, ok, value, want });
  const [w, h] = RATIOS[ratio] || RATIOS['9:16'];
  add('size', !!v && v.width === w && v.height === h, v ? `${v.width}x${v.height}` : 'no video', `${w}x${h}`);
  add('frame rate', !!v && fps(v.r_frame_rate) >= 24, v ? fps(v.r_frame_rate) : null, '≥ 24');
  add('duration', dur >= minSeconds && (!maxSeconds || dur <= maxSeconds), +dur.toFixed(2), maxSeconds ? `${minSeconds}–${maxSeconds} s` : `≥ ${minSeconds} s`);
  add('has audio', !!a, a ? a.codec_name : 'silent', 'audio track');
  if (v && a && v.duration && a.duration) {
    const drift = Math.abs(+v.duration - +a.duration) * 1000;
    add('a/v length match', drift <= 50, `${drift.toFixed(0)} ms`, '≤ 50 ms');
  }
  if (a) {
    const lufs = loudness(file);
    if (lufs != null) add('loudness', lufs >= -16 && lufs <= -12, `${lufs} LUFS`, '−16 to −12 LUFS');
  }
  return { file, ratio, duration: +dur.toFixed(2), checks, pass: checks.every((c) => c.ok) };
}

// Optional deeper proof from boring-tools, if cut is set up: frame-grid drift and per-cut lip sync.
async function deepChecks(file, { source, timeline }) {
  const { doctor, runTool } = await import('../cut/cut.mjs');
  if (!doctor().ready) return { skipped: 'cut not set up (node cli.mjs cut setup)' };
  const out = {};
  const v = runTool('verify', [file]);
  out.verify = { ok: v.code === 0, log: (v.stdout + v.stderr).trim().split('\n').slice(-12).join('\n') };
  if (source && timeline) {
    const s = runTool('check-sync', [source, file, '--timeline', timeline]);
    out.sync = { ok: s.code === 0, log: (s.stdout + s.stderr).trim().split('\n').slice(-12).join('\n') };
  }
  return out;
}

function target(fileOrJob) {
  const jobMp4 = path.join(ROOT, 'jobs', fileOrJob, 'out.mp4');
  if (/^[\w-]+$/.test(fileOrJob) && fs.existsSync(jobMp4)) return { file: jobMp4, dir: path.dirname(jobMp4), jobId: fileOrJob };
  if (!fs.existsSync(fileOrJob)) throw new Error(`no reel at ${fileOrJob} (pass a job id or a path to an mp4)`);
  const file = path.resolve(fileOrJob);
  return { file, dir: path.dirname(file), base: path.basename(file, path.extname(file)) };
}

// scores: { story: 4, pacing: 3, ... } and notes: { story: "hook lands at 1.4s, needs 0.5s" } are optional.
// Leave them out and the file is written with blanks for a person or an agent to fill.
export async function evalReel(fileOrJob, { ratio, maxSeconds, style, scores = {}, notes = {}, source, timeline, deep = false } = {}) {
  const t = target(fileOrJob);
  const m = measure(t.file, { ratio, maxSeconds });
  const graded = LINES.map((k) => ({ line: k, score: Number.isFinite(scores[k]) ? scores[k] : null, note: notes[k] || null }));
  if (graded[3].score == null) graded[3].score = m.pass ? 4 : 2; // craft starts from the measurements
  const scored = graded.filter((g) => g.score != null);
  const verdict = scored.length < LINES.length ? 'needs grading'
    : graded.some((g) => g.score < 3) || !m.pass ? 'back with a note' : 'ships';
  const result = {
    reel: t.file, jobId: t.jobId || null, style: style || null, at: new Date().toISOString(),
    measured: m, grades: graded, verdict,
    ...(deep ? { deep: await deepChecks(t.file, { source, timeline }) } : {}),
  };
  const stem = t.jobId ? 'eval' : `${t.base}.eval`;
  const jsonPath = path.join(t.dir, `${stem}.json`);
  const mdPath = path.join(t.dir, `${stem}.md`);
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  fs.writeFileSync(mdPath, toMarkdown(result));
  return { ...result, files: { json: jsonPath, md: mdPath } };
}

export function toMarkdown(r) {
  const L = [];
  L.push(`# Eval · ${r.jobId || path.basename(r.reel)}`, '', `Verdict: **${r.verdict}**`, '');
  L.push('## Measured', '', '| check | value | want | |', '|---|---|---|---|');
  for (const c of r.measured.checks) L.push(`| ${c.name} | ${c.value} | ${c.want} | ${c.ok ? '✓' : '✗'} |`);
  L.push('', '## Graded (1 to 5, a 3 ships)', '', '| line | score | note |', '|---|---|---|');
  for (const g of r.grades) L.push(`| ${g.line} | ${g.score ?? '_'} | ${g.note ?? ''} |`);
  if (r.deep) {
    L.push('', '## Deep checks (boring-tools)', '');
    if (r.deep.skipped) L.push(r.deep.skipped);
    for (const [k, v] of Object.entries(r.deep)) if (v && typeof v === 'object') L.push(`**${k}** ${v.ok ? '✓' : '✗'}`, '```', v.log, '```');
  }
  L.push('', 'Same note twice for the same style? Promote it: `node cli.mjs note <style> --promote`.');
  return L.join('\n') + '\n';
}
