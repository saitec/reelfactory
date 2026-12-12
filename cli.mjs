#!/usr/bin/env node
// CLI for human and AI agents.
//   node cli.mjs make --template 009[,045,062] --content <file|text> [--duration 8] [--ratio 9:16|16:9|4:3|3:4] [--mode manual|agent|claude|api|auto] [--at 2026-11-28T07:00] [--json]
//   node cli.mjs rewrite --template 009 --content <file|text> [--duration 30] [--engine auto|api|claude] [--json]
// node cli.mjs run-due (run the jobs that are on schedule, for Windows Task Scheduler)
//   node cli.mjs render <jobId> [--quality draft|looks|delivery] [--audio file]
//   node cli.mjs audio <jobId> [--export] (mix + pairing according to scene/audio.json, not rendering the image)
//   node cli.mjs list [--json]
//   node cli.mjs show <jobId>
//   node cli.mjs templates [--json]
//   node cli.mjs edit <video> --style <id> [--music file] [--content "added"] [--names "5aitec, ..."] [--target 45] [--draft] [--llm off] [--json] [--name of the player]
//   node cli.mjs edit-revise <editId> "<edit request>" [--file f]   ·   edit-show <editId>   ·   edit-run <editId>   ·   edit-rm <editId>
//   node cli.mjs pack inspect|install|list|rm|export ... (package model .reelpack, see: node cli.mjs pack)
//   node cli.mjs learn <video> --kind template --consent [--name "…"] [--from 0] [--note "…"] [--no-test] [--json]
//   node cli.mjs drafts [--json]  ·  draft-show <id>  ·  draft-save <id> --slug <slug> --name "…"  ·  draft-rm <id>
//   node cli.mjs voices [--json]   ·   voice-add <file> --name "Name" --consent [--text "word sample"] · voice-rename <id> "Name" · voice-rm is used <id>
//   node cli.mjs cut doctor|setup|tools|run <tool> …   ·   eval <jobId|mp4>   ·   note <style> "<note>" [--promote]
import fs from 'node:fs';
import path from 'node:path';
import { createJob, createJobs, parseTemplateIds, MAX_BATCH, runJob, renderJob, runDue, listJobs, readJob, readLog, jobPaths, loadCatalog, hasGuidance, exportOutput } from './generator/jobs.mjs';
import { parseArgs, probe } from './engine/lib.mjs';
import { rewriteScript } from './generator/rewrite.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const { pos, opt } = parseArgs(rest);
const out = (o) => console.log(opt.json ? JSON.stringify(o, null, 2) : o);
/* * --music <style|auto|none> --voice <name|auto|none> --no-sfx → {music, voice, sfx}; undefined field. */
const audioOpts = () => ({ music: opt.music === true ? undefined : opt.music, voice: opt.voice === true ? undefined : opt.voice, sfx: opt['no-sfx'] ? false : opt.sfx ? true : undefined });

function usage() {
  console.log(`ReelFactory CLI
  make --template <id>[,<id>…] --content <file|text> [--duration 8] [--ratio 9:16] [--mode manual|claude|api|auto] [--model auto|opus|sonnet|haiku] [--at <time>] [--json]
       --template 009.045.062 : many templates (maximum) ${MAX_BATCH}) → 1 job per template, same content + optional, run in turn.
                                First off, one wrong ID/no guidance is no job.
       --music <style|auto|none> --voice <voice name|vc-…|auto|none> --no-sfx: sound (by default auto, auto, has sfx)
                                vc-xxxxxxxx = your human voice, which only reads Vietnamese
       --duration: 3 seconds → 10 minutes, number of seconds (90) or minute:second (1:30, 10:00).
       --ratio: frame ratio is 9:16 (1080 x 1920, by default) · 16:9 (1920 x 1080) · 4:3 (1440 x 1080)/ 3:4 (1080 x 1440)
       manual: record jobs/<id>/PROMPT.md, job in waiting_agent state
                          jobs/<id>/brief.json + scene/index.html and then call the node cli.mjs render <id>
       run the Claude Code headless bios, then render it yourself.
       the API is called Anthropic API (ANTHROPIC_API_KEY in .env).
       --at 2026-11-28T07:00: timer. Job is in scheduled state; server is running on its own,
                              or Task Scheduler called: node cli.mjs run-due
  rewrite --template <id> --content <file|text> [--duration 8] [--engine auto|api|claude] [--json]
                       rewrite the content into a template script + duration (print out, not create jobs)
  run-due running every job
  run <jobId>          run a job, skip an appointment
  render <jobId> [--quality draft|looks|delivery] [--audio file]   preview.jpg + out.mp4
                       (there's scene/audio.json, mix music + sfx + lyrics and paste it into out.mp4)
  audio <jobId> [--music <style|auto|none>] [--voice <name|auto|none>] [--no-sfx] [--export] [--json]
                       mixing new sound with scene/audio.json (+ optional) and matching it to the built-in image, NOT rendering the image.
                       out.mp4 = latest, oldest → versions/out-<n>.mp4, silent film: out.silent.mp4.
                       Select vowels that do not have a reading → AI type short words. --export: copy out OUTPUT_DIR
  audio-options [--json] style music + voice read on the machine
  list [--json] list of jobs
  show <jobId>         state + log + path
  templates [--json] which template has guidance (go + package installed; source column)
  pack inspect <file.reelpack> [--json] package checks, print reports, not installed
  pack install <file.reelpack> [--yes] [--replace] set (no --yes then print the report and ask)
  pack list [--json]  ·  pack rm <packId>
  pack export --id <tac-gia.ten-goi> --name "…" --author "…" [--license CC-BY-4.0] [--version 1.0.0]
              [--provenance original|own-video|style-study] [--description "…"]
              --items <ref,ref…> | --all-templates | --all-styles | --mine   -o <file.reelpack>
                       ref: 009 · sach-gon · tac-gia.ten-goi/slug (please specify template:... · style:... if it is the same)
                       The package runs in lock mode: AI only reads/writes from the job folder
  edit <video> --style <id> [--ratio 9:16|16:9|4:3|[--music file] [--content "adds"] [--names "first name, ..."] [--target 45] [--draft] [--llm off] [--json] [--name of the person who is responsible for the attack]
                       rebuild the video that is self-scoring using the edit-styles/ tag<id>.md) → edits/<id>/out.mp4
                       stop/repeat (LLM), subtitles, zoom, reframe in the direction of frame --ratio (default 9:16;
                       the horizontal clip + 16:9 keeps the frame), the music is self-deprecating, sfx, −14 LUFS.
                       --draft: PIL subtitle drawn straight (quickly), default is HyperFrames
                       --target 45: long clip (5-20 minutes) → LLM selects the best clip (hook ... end) into short ~ 45 s
  edit-revise <editId> "<words>" | --file <f>   it's word-processing, "zoom in", and rendering, not parsing
  edit-show <editId> [-- json] status, progress, the letter LLM has been corrected, log
  edit-run <editId>               run an edit created (using MCP/REST)
  edit-rm <editId>                I'm going to delete one edit<id>)
  edit-styles [--json] the types of edit (edit-styles/<id>.md: id, name, default length, are there any illustrations
  voices [--json] lists the available voices + "My voice" (credited to me, id etc...)
  voice-add <file> --name "Name" --consent [--text "word sample"] [--json] This is the first time I've seen this
                                  the voice copy from a file (wav/mp3/m4a/ogg/webm, 10 seconds - 3 minutes, ≤ 30 MB).
                                  --consent: confirming that this is your voice, or you have permission from the other person.
                                  Saved by the bell<id>/ (replaced by REELFACTORY_VOICES_DIR) <id>
  voice-rename <id> "Name" · voice-rm is used <id>
  learn <video> --kind template --consent [--name "Sample name"] [--from 0] [--note "what is this video about"] [--category faceless|ads|multi-style|viet-nam] [--no-test] [--json]
                       create a model from a video on the machine (mp4/mov/webm, 4 seconds - 3 minutes, ≤ 200 MB): measure → AI write guidance
                       → build one try (run key) → compared to the original → edit 1 round → take.
                       --consent: validate this video of yours, or you can just use it to learn how to edit.
                       --from: seconds beginning the 8 second learned section (default 0). --no-test: drop the test.
                       Reply to ~/.reelfactory/drafts/<id>/ (replaced by REELFACTORY_HOME); reference video never included in the package.
  drafts [--json] draft-show <id> [--json] [--text] (in guidance matched with --text)
  draft-save <id> --slug <ten-ma> --name "Name" is saved as a template "My": make --template local.mine/<ten-ma>
  draft-rm <id>        (reference video + transcript)

  Your own footage, edited as text (boring-tools inside, see skills/footage-cut)
  cut doctor | setup | tools | run <tool> [args…] | verify <mp4…> | sync <source> <clip> --timeline <tsv>

  Evals: the bar every reel clears before it ships (evals/rubric.md)
  eval <jobId|file.mp4> [--ratio 9:16] [--max 60] [--style 062] [--story 4 --pacing 3 --brand 4 --proof 5]
       [--story-note "…"] [--deep [--source raw.mp4 --timeline timeline.tsv]] [--json]
                       measures size, fps, length, audio, a/v match, loudness. Writes eval.json + eval.md
  note <style> "<note>" [--check] [--job <id>]   log a review note (a "don't", or a self-check with --check)
  note <style> --promote                          seen twice? write it into templates/guidance/<style>.md §11/§12
  note                                            notes waiting to become rules`);
}

async function learnCmd() {
  const D = await import('./packs/drafts.mjs');
  const fmtS = (ms) => `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}`;
  const summary = (v) => {
    console.log(`Answer ${v.id}  ${v.status}${v.error ? '  — ' + v.error : ''}`);
    for (const k of v.stepOrder) { const s = v.steps[k]; if (s) console.log(`  ${k.padEnd(10)} ${fmtS(s.ms).padStart(6)}  $${(s.costUSD || 0).toFixed(3)}${s.engine ? `  ${s.engine}/${s.model}` : ''}${s.note ? '  ' + s.note : ''}`); }
    console.log(`  total       ${fmtS(v.totals.ms).padStart(6)}  $${v.totals.costUSD.toFixed(3)}${v.tested === false ? '  (not tested)' : ''}`);
    if (v.compare) for (const r of v.compare.rows) console.log(`  ${r.off ? '≠' : '='} ${r.label}Originally: ${r.ref ?? '-'} - Try it ${r.test ?? '-'}${r.dev != null ? ` (screaming) ${Math.round(r.dev * 100)}%)` : ''}`);
    if (v.review?.diffs?.length) console.log('  the AI\'s bias is:\n' + v.review.diffs.map((x) => '   - ' + x).join('\n'));
    if (v.lint) { for (const e of v.lint.errors) console.log('  The answer: ' + e); for (const w of v.lint.warnings) console.log('  Warning: ' + w); }
    if (v.testJobId) console.log(`  I'm going to try it: jobs/${v.testJobId}/out.mp4`);
    if (v.savedAs) console.log(`  it's been saved: ${v.savedAs} "${v.savedName}"  (make --template ${v.savedAs})`);
  };
  if (cmd === 'learn') {
    if (!pos[0]) { usage(); process.exit(2); }
    if (opt.kind && opt.kind !== 'template') { console.error('This version only has --kind templates'); process.exit(2); }
    if (!opt.consent) { console.error(`You need --consent: "${D.CONSENT_TEXT}"`); process.exit(2); }
    const src = path.resolve(pos[0]);
    const d = await D.prepareDraft({ src, filename: path.basename(src), consent: true, name: typeof opt.name === 'string' ? opt.name : undefined, from: opt.from, note: typeof opt.note === 'string' ? opt.note : undefined, category: opt.category, skipTest: !!opt['no-test'] });
    if (!opt.json) console.log(`Answer ${d.id} — ${D.draftDir(d.id)}`);
    const r = await D.runDraft(d.id, { log: (l) => { if (!opt.json) console.log('  ' + l); } });
    const v = D.draftView(r);
    if (opt.json) out(v); else { summary(v); if (r.status === 'ready') console.log(`Xem guidance: node cli.mjs draft-show ${r.id} --text · Save: node cli.mjs draft-save is the first time ${r.id} --slug <ten-ma> --name "Name"`); }
    process.exit(r.status === 'ready' ? 0 : 1);
  }
  if (cmd === 'drafts') {
    const list = D.listDrafts().map((d) => D.draftView(d));
    if (opt.json) return out(list);
    if (!list.length) console.log('(no response yet)');
    for (const v of list) console.log(`${v.id}  ${v.status.padEnd(10)} ${fmtS(v.totals.ms).padStart(6)}  $${v.totals.costUSD.toFixed(3)}  ${v.savedAs || v.name || v.video?.filename || ''}`);
    return;
  }
  const v = D.draftView(D.readDraft(pos[0] || ''), { withText: !!opt.text || opt.json, withLog: !!opt.json });
  if (!v) { console.error('I can\'t see the spine'); process.exit(1); }
  if (cmd === 'draft-show') { if (opt.json) out(v); else { summary(v); if (opt.text) console.log('\n' + (v.guidance || '(no guidance)')); } return; }
  if (cmd === 'draft-save') {
    const r = D.saveDraft(v.id, { slug: opt.slug, name: typeof opt.name === 'string' ? opt.name : undefined });
    if (opt.json) out(r); else console.log(`Saved by the bell: ${r.ref} "${r.name}"${r.thumb ? ` (photo from job) ${r.thumbFrom})` : ''}. Language: node cli.mjs make --template ${r.ref} --content "…"`);
    return;
  }
  if (cmd === 'draft-rm') { D.discardDraft(v.id); console.log(`It's gone ${v.id} (Reference video playing + transcript)`); }
}

async function packCmd() {
  const P = await import('./packs/pack.mjs');
  const R = await import('./packs/registry.mjs');
  const sub = pos[0];
  const printReport = (pk) => {
    const m = pk.manifest;
    if (m) {
      console.log(`Package: ${m.id} ${m.version} — ${m.name}`);
      console.log(`By the author: ${m.author?.name || '?'}${m.author?.contact ? ' (' + m.author.contact + ')' : ''} - License ${m.license} / source ${m.provenance} / need ReelFactory ≥ ${m.engine?.min}`);
      const k = (kind) => pk.items.filter((x) => x.kind === kind).length;
      console.log(`Title: ${k('template')} the constructed model, ${k('edit-style')} how to build · sha256 file ${pk.fileSha256}`);
    }
    for (const e of pk.report.errors.slice(0, 30)) console.log('The answer: ' + e);
    if (pk.report.errors.length > 30) console.log(`... and ${pk.report.errors.length - 30} sorry again`);
    for (const w of pk.report.warnings.slice(0, 30)) console.log('Warning: ' + w);
    console.log(pk.report.errors.length ? `From the sea${pk.report.errors.length} sorry about that` : 'A community template running in lock mode: AI only reads/types the folder of this video');
  };
  if (sub === 'inspect' || sub === 'install') {
    if (!pos[1]) { usage(); process.exit(2); }
    const pk = P.readPack(pos[1], { source: 'file' });
    if (opt.json && sub === 'inspect') out({ manifest: pk.manifest, fileSha256: pk.fileSha256, report: pk.report, items: pk.items.map((x) => ({ kind: x.kind, slug: x.slug, warnings: x.warnings })) });
    else if (!opt.json) printReport(pk);
    if (sub === 'inspect') process.exit(pk.report.errors.length ? 1 : 0);
    if (pk.report.errors.length) { if (opt.json) out({ ok: false, errors: pk.report.errors }); process.exit(1); }
    if (!opt.yes) {
      if (!process.stdin.isTTY) { console.error('Add --yes to set (no keyboard to ask)'); process.exit(2); }
      const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stdout });
      const a = (await rl.question('This package? ')).trim().toLowerCase(); rl.close();
      if (!['c', 'co', 'yes, you are', 'y', 'yes'].includes(a)) { console.log('The destruction.'); process.exit(0); }
    }
    const m = P.installPack(pk, { source: 'file', replace: !!opt.replace });
    if (opt.json) out(m); else console.log(`It's on ${m.id} ${m.version} get in there ${R.packDir(m.id)}`);
    process.exit(0);
  }
  if (sub === 'list') {
    const list = R.listPacks();
    if (opt.json) return out(list.map(({ id, version, name, author, license, items, source, verified, installedAt }) => ({ id, version, name, author, license, items: items.length, source, verified, installedAt })));
    if (!list.length) console.log(`(not yet packed) ${R.packsDir()}`);
    for (const m of list) console.log(`${m.id.padEnd(30)} ${m.version.padEnd(8)} ${String(m.items.length).padStart(3)} subject  ${m.license.padEnd(12)} ${m.name}`);
    return;
  }
  if (sub === 'rm') {
    if (!pos[1]) { usage(); process.exit(2); }
    P.uninstallPack(pos[1]);
    console.log('I unpacked it ' + pos[1]);
    return;
  }
  if (sub === 'export') {
    const str = (k) => (typeof opt[k] === 'string' ? opt[k] : undefined);
    let items = [];
    if (str('items')) items.push(...str('items').split(',').map((x) => x.trim()).filter(Boolean));
    if (opt['all-templates']) items.push(...loadCatalog().filter((t) => hasGuidance(t.id)).map((t) => 'template:' + t.id));
    if (opt['all-styles']) items.push(...R.BUILTIN_STYLES.map((x) => 'style:' + x));
    if (opt.mine) items.push(...P.mineRefs());
    items = [...new Set(items)];
    const file = str('o') || str('out');
    if (!str('id') || !str('name') || !str('author') || !file || !items.length) { usage(); process.exit(2); }
    const r = P.exportPack({ id: str('id'), version: str('version') || '1.0.0', name: str('name'), nameEn: str('name-en'), description: str('description'),
      author: { name: str('author'), ...(str('contact') ? { contact: str('contact') } : {}) }, license: str('license') || 'CC-BY-4.0', provenance: str('provenance') || 'original', items });
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, r.buffer);
    if (opt.json) out({ file: path.resolve(file), bytes: r.buffer.length, fileSha256: r.fileSha256, items: r.manifest.items.length, warnings: r.report.warnings.length });
    else console.log(`It's out ${r.manifest.items.length} subject → ${path.resolve(file)} (${(r.buffer.length / 1024 / 1024).toFixed(2)} MB, sha256 ${r.fileSha256}, ${r.report.warnings.length} (Written warning)`);
    return;
  }
  usage(); process.exit(2);
}

const readContent = (c) => (fs.existsSync(c) && fs.statSync(c).isFile() ? fs.readFileSync(c, 'utf8') : c);

// Cut (boring-tools), evals and the note ledger. They return early so the rest of the CLI stays as it was.
if (cmd === 'cut') {
  const { cutCmd } = await import('./cut/cut.mjs');
  try { process.exit(await cutCmd(process.argv.slice(3))); } catch (e) { console.error('cut: ' + e.message); process.exit(1); }
}
if (cmd === 'eval') {
  if (!pos[0]) { usage(); process.exit(2); }
  try {
    const { evalReel } = await import('./evals/eval.mjs');
    const scores = {}; const notes = {};
    for (const k of ['story', 'pacing', 'brand', 'craft', 'proof']) {
      if (opt[k] != null && opt[k] !== true) scores[k] = Number(opt[k]);
      if (typeof opt[k + '-note'] === 'string') notes[k] = opt[k + '-note'];
    }
    const r = await evalReel(pos[0], { ratio: typeof opt.ratio === 'string' ? opt.ratio : undefined, maxSeconds: opt.max ? Number(opt.max) : undefined, style: typeof opt.style === 'string' ? opt.style : undefined, scores, notes, deep: !!opt.deep, source: typeof opt.source === 'string' ? opt.source : undefined, timeline: typeof opt.timeline === 'string' ? opt.timeline : undefined });
    if (opt.json) out(r);
    else { for (const c of r.measured.checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name.padEnd(18)} ${c.value}  (want ${c.want})`); console.log(`\n${r.verdict}  →  ${r.files.md}`); }
    process.exit(r.measured.pass ? 0 : 1);
  } catch (e) { console.error('eval: ' + e.message); process.exit(1); }
}
if (cmd === 'note') {
  try {
    const N = await import('./evals/notes.mjs');
    if (!pos[0]) { const d = N.due(); if (opt.json) out(d); else if (!d.length) console.log('No notes waiting to become rules.'); else for (const g of d) console.log(`${g.style}  ×${g.count}  [${g.kind}]  ${g.text}`); process.exit(0); }
    if (opt.promote) { const r = N.promote(pos[0]); if (opt.json) out(r); else console.log(r.promoted.length ? `Wrote ${r.promoted.length} rule(s) into ${r.recipe}:\n` + r.promoted.map((x) => `  [${x.kind}] ${x.text}`).join('\n') : `Nothing to promote for ${pos[0]} yet.`); process.exit(0); }
    const text = pos.slice(1).join(' ');
    if (!text) { usage(); process.exit(2); }
    const r = N.addNote(pos[0], text, { kind: opt.check ? 'check' : 'dont', jobId: typeof opt.job === 'string' ? opt.job : null });
    if (opt.json) out(r); else console.log(r.ready ? `Logged. That's the ${r.seen}${r.seen === 2 ? 'nd' : 'th'} time for ${r.style}. Make it a rule: node cli.mjs note ${r.style} --promote` : `Logged for ${r.style}.`);
    process.exit(0);
  } catch (e) { console.error('note: ' + e.message); process.exit(1); }
}

try {
  if (cmd === 'rewrite') {
    if (!opt.template || !opt.content) { usage(); process.exit(2); }
    const r = await rewriteScript({ templateId: String(opt.template), content: readContent(String(opt.content)), durationS: opt.duration === true ? undefined : opt.duration, engine: typeof opt.engine === 'string' ? opt.engine : undefined });
    if (opt.json) out(r);
    else {
      console.log(r.script + (r.notes ? `\n\n--- note ---\n${r.notes}` : ''));
      console.error(`\n(engine ${r.engine}${r.fallbackFrom ? ', after ' + r.fallbackFrom : ''}${r.usage ? `, ${r.usage.inputTokens} the token is in ${r.usage.outputTokens} ra${r.usage.costUSD != null ? ` ≈ $${r.usage.costUSD}` : ''}` : ''})`);
    }
    process.exit(0);
  } else if (cmd === 'make') {
    if (!opt.template || opt.template === true || !opt.content) { usage(); process.exit(2); }
    const content = readContent(String(opt.content));
    const mode = opt.mode || process.env.VIDEOAI_CLI_MODE || 'manual';
    const ids = parseTemplateIds(String(opt.template));
    const input = { content, durationS: opt.duration === true ? undefined : opt.duration, aspect: typeof opt.ratio === 'string' ? opt.ratio : undefined, mode, model: typeof opt.model === 'string' ? opt.model : undefined, runAt: opt.at, source: 'cli',
      audio: (({ music, voice, sfx }) => ({ music: music ?? 'auto', voice: voice ?? 'auto', sfx: sfx ?? true }))(audioOpts()) };
    // One sample: same as before. Multiple samples: check the batch, create it all, then run each job in turn.
    const jobs = ids.length > 1 ? createJobs({ ...input, templateIds: ids }) : [createJob({ ...input, templateId: ids[0] || String(opt.template) })];
    const results = [];
    for (const [i, job] of jobs.entries()) {
      const p = jobPaths(job.id);
      const done = await runJob(job.id);
      results.push({ ...done, paths: p });
      if (opt.json) continue;
      if (jobs.length > 1) console.log(`\n[${i + 1}/${jobs.length}] sample ${job.templateId}`);
      console.log(`job: ${job.id}  state of play: ${done.status}`);
      if (done.status === 'scheduled') console.log(`I'll see you at: ${new Date(done.runAt).toLocaleString('vi-VN')} , the server is running will run itself, or: node cli.mjs run-due`);
      else if (done.status === 'waiting_agent') {
        console.log(`Prompt: ${p.prompt}\nIt says: ${p.scene}\\index.html (+ brief.json)\nThen run: node cli.mjs render ${job.id}`);
      } else if (done.status === 'done') console.log(`MP4: ${p.mp4}\nPreview: ${p.preview}`);
      else if (done.error) console.log('The error: ' + done.error);
    }
    if (opt.json) out(jobs.length > 1 ? { jobs: results } : results[0]);
    process.exit(results.some((d) => d.status === 'error') ? 1 : 0);
  } else if (['edit', 'edit-run', 'edit-revise', 'edit-show', 'edit-rm'].includes(cmd)) {
    const E = await import('./edit/jobs.mjs');
    const log = opt.json ? () => {} : console.log;
    let r;
    if (cmd === 'edit-rm') {
      if (!pos[0]) { usage(); process.exit(2); }
      E.deleteEdit(pos[0]);
      console.log('deleted edit ' + pos[0]);
      process.exit(0);
    }
    if (cmd === 'edit-show') {
      const v = pos[0] && E.editView(pos[0]);
      if (!v) { console.error('I can\'t see the edit ' + (pos[0] || '')); process.exit(1); }
      if (opt.json) out(v);
      else {
        console.log(`${v.id} · ${v.status}${v.step ? ` · ${v.step} ${v.pct}%` : ''}`);
        console.log(`MP4: ${v.files.out || '-'}`);
        if (v.fixes.length) console.log('LLM corrected by: ' + v.fixes.map((f) => `${f.heard} → ${f.text || '(screaming)'}`).join(', '));
        if (v.checks?.figures?.length) console.log('Uncertain number (not printed on graph): ' + v.checks.figures.map((f) => `${f.text}: ${f.why}`).join('; '));
        console.log((v.log || []).slice(-8).join('\n'));
      }
      process.exit(0);
    }
    if (cmd === 'edit') {
      if (!pos[0]) { usage(); process.exit(2); }
      const job = await E.createEdit({ video: pos[0], style: typeof opt.style === 'string' ? opt.style : 'sach-gon', ratio: typeof opt.ratio === 'string' ? opt.ratio : undefined, music: typeof opt.music === 'string' ? opt.music : undefined,
        content: typeof opt.content === 'string' ? readContent(opt.content) : undefined, names: typeof opt.names === 'string' ? opt.names : undefined,
        draft: !!opt.draft, llm: opt.llm === 'off' ? 'off' : 'on', target: opt.target === undefined || opt.target === true ? undefined : opt.target });
      r = await E.runEditJob(job.id, { log });
    } else if (cmd === 'edit-run') {
      if (!pos[0]) { usage(); process.exit(2); }
      r = await E.runEditJob(pos[0], { log });
    } else {
      // correction: arguments, or --file <path> (MCP uses: words beginning with "--" not to be mistaken for flags)
      const text = typeof opt.file === 'string' ? fs.readFileSync(opt.file, 'utf8') : pos.slice(1).join(' ');
      if (!pos[0] || !text.trim()) { usage(); process.exit(2); }
      r = await E.reviseEditJob(pos[0], text, { log });
    }
    if (opt.json) out(E.editView(r.id));
    else {
      console.log(r.ok ? [`edit: ${r.id}`, `MP4: ${r.out}`, `EDL: ${r.edl}`, `Let's see ${path.join(r.dir, 'preview.jpg')}`].join('\n') : 'The error: ' + r.error);
      for (const f of r.checks?.figures || []) console.log(`Uncertain number, not printed on the graph: ${f.text} — ${f.why}`);
      for (const w of (r.warnings || []).filter((x) => x.startsWith('I\'m still writing'))) console.log(w);
    }
    process.exit(r.ok ? 0 : 1);
  } else if (cmd === 'render') {
    if (!pos[0]) { usage(); process.exit(2); }
    const done = await renderJob(pos[0], { quality: opt.quality || 'looks', audio: opt.audio });
    const p = jobPaths(pos[0]);
    if (opt.json) out({ ...done, paths: p });
    else {
      console.log(`job: ${done.id}  state of play: ${done.status}${done.error ? '  the error: ' + done.error : ''}`);
      if (done.status === 'done') console.log(`MP4: ${p.mp4}\nPreview: ${p.preview}`);
    }
    process.exit(done.status === 'done' ? 0 : 1);
  } else if (cmd === 'audio') {
    // Mix new sound + paste it into the built-in image, NOT render the image<n>.mp4.
    if (!pos[0]) { usage(); process.exit(2); }
    const { reAudio } = await import('./generator/audio-job.mjs');
    const res = await reAudio(pos[0], audioOpts(), { log: (l) => console.log(l), exportOut: !!opt.export });
    if (opt.json) out(res);
    else console.log(`MP4: ${jobPaths(pos[0]).mp4} (translated) ${res.version})${res.warnings.length ? `
${res.warnings.length} sound warning (see above)` : ''}`);
    process.exit(0);
  } else if (cmd === 'audio-options') {
    const { audioOptions } = await import('./engine/audio/prefs.mjs');
    const o = audioOptions();
    if (opt.json) out(o);
    else {
      console.log('Music: ' + o.music.map((m) => m.id).join(', '));
      console.log('The voice: ' + o.voices.map((v) => v.id).join(', '));
      if (o.hint) console.log(o.hint);
    }
  } else if (['voices', 'voice-add', 'voice-rm', 'voice-rename'].includes(cmd)) {
    const S = await import('./engine/audio/voice-store.mjs');
    if (cmd === 'voices') {
      const { audioOptions } = await import('./engine/audio/prefs.mjs');
      const mine = S.listClones().map(S.cloneView);
      const preset = audioOptions().voices.filter((v) => v.engine && !v.mine);
      if (opt.json) out({ mine, preset: preset.map((v) => ({ id: v.id, name: v.name, engine: v.engine, lang: v.lang })) });
      else {
        console.log(`My voice${mine.length}Keep it ${S.VOICES_DIR}`);
        for (const c of mine) console.log(`  ${c.id}  ${c.status.padEnd(10)} ${c.name}${c.refText ? `  / model: "${c.refText.slice(0, 60)}"` : ''}${c.error ? '  - What? ' + c.error : ''}`);
        if (!mine.length) console.log('  (not yet available), node cli.mjs voice-add <file> --name "Name" --consent');
        console.log('Voice is available: ' + preset.map((v) => v.id).join(', '));
      }
    } else if (cmd === 'voice-add') {
      if (!pos[0] || typeof opt.name !== 'string') { usage(); process.exit(2); }
      if (!opt.consent) { console.error('Error: Add --consent to confirm this is your voice, or you are authorized by the person using it'); process.exit(2); }
      const C = await import('./engine/audio/voice-clone.mjs');
      if (!C.cloneSupport().vieneu) { console.error('Error: the machine does not have VieNeu-TTS (pip install vieneu)'); process.exit(1); }
      const log = opt.json ? () => {} : console.log;
      const meta = await C.prepareClone({ src: pos[0], filename: pos[0], name: opt.name, consent: true, refText: typeof opt.text === 'string' ? opt.text : undefined });
      log(`the voice ${meta.id}Example: ${meta.ref.durS}s from seconds ${meta.ref.startS} (file ${meta.source.durS}I'm writing the words + coding + reading the sentences...`);
      const done = await C.finishClone(meta.id, { log });
      const v = S.cloneView(done);
      if (opt.json) out({ ...v, dir: S.cloneDir(meta.id) });
      else console.log(done?.status === 'ready' ? `Xong: ${v.id} "${v.name}"\nLet's hear it ${path.join(S.cloneDir(v.id), 'sample.wav')}\nUse: node cli.mjs to make --template <id> --content … --voice ${v.id}` : 'The error: ' + (done?.error || 'not sure'));
      process.exit(done?.status === 'ready' ? 0 : 1);
    } else if (cmd === 'voice-rename') {
      if (!pos[0] || !pos[1]) { usage(); process.exit(2); }
      const m = S.renameClone(pos[0], pos.slice(1).join(' '));
      console.log(`I changed my name ${m.id} → ${m.name}`);
    } else {
      if (!pos[0]) { usage(); process.exit(2); }
      S.deleteClone(pos[0]);
      console.log('I deleted the voice ' + pos[0]);
    }
    process.exit(0);
  } else if (cmd === 'run') {
    // Run a job (scene in + render mode). MCP uses this command in separate separation processes.
    if (!pos[0]) { usage(); process.exit(2); }
    const done = await runJob(pos[0], { force: true });
    if (opt.json) out(done); else console.log(`job: ${done.id}  state of play: ${done.status}${done.error ? '  the error: ' + done.error : ''}`);
    process.exit(done.status === 'error' ? 1 : 0);
  } else if (cmd === 'run-due') {
    const res = await runDue({ log: (l) => console.log(l) });
    if (opt.json) out(res); else if (!res.length) console.log('No appointment work yet.'); else for (const r of res) console.log(`${r.id}  ${r.status}${r.error ? '  ' + r.error : ''}`);
    process.exit(res.some((r) => r.status === 'error') ? 1 : 0);
  } else if (cmd === 'list') {
    const jobs = listJobs();
    if (opt.json) out(jobs);
    else for (const j of jobs) console.log(`${j.id}  ${j.status.padEnd(13)} ${j.templateId}  ${j.content.slice(0, 50).replace(/\s+/g, ' ')}`);
  } else if (cmd === 'show') {
    const j = readJob(pos[0] || '');
    if (!j) { console.error('I can\'t find a job'); process.exit(1); }
    out({ ...j, paths: jobPaths(j.id), log: readLog(j.id, 40) });
  } else if (cmd === 'pack') {
    await packCmd();
  } else if (['learn', 'drafts', 'draft-show', 'draft-save', 'draft-rm'].includes(cmd)) {
    await learnCmd();
  } else if (cmd === 'edit-styles') {
    const { editStyles } = await import('./edit/jobs.mjs');
    const list = editStyles();
    if (opt.json) out(list);
    else for (const s of list) console.log(`${String(s.order).padStart(2)} ${s.id.padEnd(20)} ${(s.source === 'builtin' ? 'originating' : s.source === 'local' ? 'I made it myself' : 'community').padEnd(9)} ${s.thumb ? '▣' : '·'} ${s.target ? `${s.target} s` : '   -'}  ${s.name} · ${s.summary}`);
  } else if (cmd === 'templates') {
    const { listTemplates } = await import('./packs/registry.mjs');
    const list = listTemplates().map((t) => ({ id: t.ref, name: t.name, category: t.category, genre: t.genre, technique: t.technique, difficulty: t.difficulty, guidance: t.hasGuidance, source: t.source, ...(t.packId ? { packId: t.packId } : {}), restricted: t.restricted }));
    const label = { builtin: 'Root', local: 'Self-created', pack: 'The Community' };
    if (opt.json) out(list);
    else for (const t of list) console.log(`${t.id} ${t.guidance ? '✓' : ' '} ${(label[t.source] || t.source).padEnd(9)} [${t.category}] ${t.name}`);
  } else usage();
} catch (e) {
  console.error('The error: ' + e.message);
  process.exit(1);
}
