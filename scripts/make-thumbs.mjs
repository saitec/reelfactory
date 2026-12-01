#!/usr/bin/env node
// Cut a keyframe as the image representing the pattern in the UI grid (360 x 640 webp):
// original template "106" → templates/thumbs/106.webp (available in repo)
// template self generated "local.x/slug" → ~/.reelfactory/packs/local.X/thumbs/template-slug.webp (always type thumb:true into the pack.json)
// community package template: reject (picture goes with package, not edit other's package)
//   node scripts/make-thumbs.mjs <mã template> <jobId | file.mp4> [--at 5.5] [--force] [-o file.webp]
// vd: node scripts/make-thumbs.mjs 106 261128071500-106-ab12 (get the jobs/<jobId>/out.mp4)
// Cuts by default to 5.5 seconds (usually when the scene has enough elements); shorter videos are taken near the end.
// You need ffmpeg/ffprobe in PATH. If there is an image, it's not overwritten unless --force.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, probe, run } from '../engine/lib.mjs';
import { resolveTemplate, parsePackRef, packDir, readPackManifest, TEMPLATES_DIR } from '../packs/registry.mjs';
import { lintWebp } from '../packs/lint.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = path.join(TEMPLATES_DIR, 'thumbs');
const { pos, opt } = parseArgs(process.argv.slice(2));
const [idArg, src] = pos;
if (!idArg || !src) {
  console.log('Use: node scripts/make-thumbs.mjs is a command to use <templateId> <jobId | file.mp4> [--at 5.5] [--force]');
  process.exit(2);
}
const tpl = resolveTemplate(String(idArg));
if (!tpl) {
  if (/^\d{1,3}$/.test(String(idArg))) console.warn(`Warning: sample ${String(idArg).padStart(3, '0')} not yet in the catalog.json (run node scripts/sync-catalog.mjs)`);
  else { console.error(`No pattern found"${idArg}" (originally 1-3 digit model or pack code tac-gia.ten-goi/slug installed)`); process.exit(2); }
}
if (tpl && tpl.source === 'pack') { console.error(`Patterns ${tpl.ref} it's in the public domain: it goes with the package, it can't be fixed.`); process.exit(2); }
const id = tpl ? tpl.ref : String(idArg).padStart(3, '0');
const packRef = tpl && tpl.source === 'local' ? parsePackRef(tpl.ref) : null;

let mp4 = src;
if (!/\.mp4$/i.test(src)) {
  if (!/^[\w-]{1,80}$/.test(src)) { console.error('jobId is invalid'); process.exit(2); }
  mp4 = path.join(ROOT, 'jobs', src, 'out.mp4');
}
if (!fs.existsSync(mp4)) { console.error(`I can't see ${mp4} (Render job before: node cli.mjs render) <jobId>)`); process.exit(1); }

const out = typeof opt.o === 'string' ? path.resolve(opt.o)
  : packRef ? path.join(packDir(packRef.packId), 'thumbs', `template-${packRef.slug}.webp`) : path.join(OUT_DIR, `${id}.webp`);
if (fs.existsSync(out) && !opt.force) { console.error(`${out} I've got it, plus-- force to override.`); process.exit(1); }

const dur = Number((await probe(mp4))?.format?.duration) || 0;
let at = opt.at === undefined || opt.at === true ? 5.5 : Number(String(opt.at).replace(',', '.'));
if (!Number.isFinite(at) || at < 0) { console.error('--at should be the number of seconds'); process.exit(2); }
if (dur && at > dur - 0.1) at = Math.max(0, dur - 0.5);

fs.mkdirSync(path.dirname(out), { recursive: true });
const r = await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', mp4, '-frames:v', '1',
  '-vf', 'scale=360:640:force_original_aspect_ratio=increase:flags=lanczos,crop=360:640', '-c:v', 'libwebp', '-quality', '80', out]);
if (r.code !== 0 || !fs.existsSync(out)) { console.error('the error:\n' + r.out); process.exit(1); }
if (packRef && typeof opt.o !== 'string') {
  const bad = lintWebp(fs.readFileSync(out)).errors;
  if (bad.length) { fs.rmSync(out, { force: true }); console.error('he didn\'t pass ' + bad[0]); process.exit(1); }
  const man = readPackManifest(packRef.packId);
  const items = man.items.map((x) => (x.kind === 'template' && x.slug === packRef.slug ? { ...x, thumb: true } : x));
  fs.writeFileSync(path.join(packDir(packRef.packId), 'pack.json'), JSON.stringify({ ...man, items }, null, 2));
}
console.log(`${path.relative(ROOT, out)} (${Math.round(fs.statSync(out).size / 1024)} KB, khung ${at}s of ${path.relative(ROOT, mp4)})`);
