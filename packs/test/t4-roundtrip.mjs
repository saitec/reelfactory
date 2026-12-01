// T4 (THIET-KE package of template §3.3): export 143 templates + 14 original configurations and then re-enter them into the temporary REELFACTORY_HOME:
// 0 error, text matches byte by byte with file in repo (file CRLF in repo: matches after change) \r\n → \n, because L6 normalizes down the line).
//   node packs/test/t4-roundtrip.mjs [--out <thư mục>] (--out: write two more official package files reelfactory.* out of that folder)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, info, done, ROOT } from './helpers.mjs';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reelfactory-t4-'));
process.env.REELFACTORY_HOME = HOME;
const { exportPack, readPack, installPack } = await import('../pack.mjs');
const { packsDir, BUILTIN_STYLES, resolveTemplate, listTemplates } = await import('../registry.mjs');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'catalog.json'), 'utf8'));
const outDir = (() => { const i = process.argv.indexOf('--out'); return i > 0 ? path.resolve(process.argv[i + 1]) : null; })();

const tplItems = catalog.map((t) => 'template:' + t.id);
const styleItems = BUILTIN_STYLES.map((s) => 'style:' + s);
console.log(`== T4: ${tplItems.length} sample + ${styleItems.length} how to set up (REELFACTORY_HOME=${HOME})`);
const common = { author: { name: 'Lumtek', contact: '5aitec.com' }, license: 'MIT', provenance: 'original', version: '1.0.0' };
const packs = [
  { id: 't4.mau-goc', name: 'Original ReelFactory', items: tplItems, kind: 'template', dir: 'templates', src: (slug) => path.join(ROOT, 'templates', 'guidance', `${slug.replace(/^mau-/, '')}.md`), thumb: (slug) => path.join(ROOT, 'templates', 'thumbs', `${slug.replace(/^mau-/, '')}.webp`) },
  { id: 't4.cach-dung-goc', name: 'How to build ReelFactory', items: styleItems, kind: 'edit-style', dir: 'styles', src: (slug) => path.join(ROOT, 'edit-styles', `${slug}.md`), thumb: (slug) => path.join(ROOT, 'edit-styles', 'thumbs', `${slug}.webp`) },
];
for (const p of packs) {
  const t0 = Date.now();
  const ex = exportPack({ ...common, id: p.id, name: p.name, items: p.items });
  info(`${p.id}: ${ex.manifest.items.length} the heading, ${(ex.buffer.length / 1024 / 1024).toFixed(2)} MB, ${ex.report.warnings.length} the warning words, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  check(ex.manifest.items.length === p.items.length, `${p.id}Enough is enough ${p.items.length} subject`);
  check(ex.buffer.length <= 12 * 1024 * 1024, `${p.id}: file ≤ 12 MB`, `${ex.buffer.length} byte`);
  const f = path.join(HOME, `${p.id}.reelpack`);
  fs.writeFileSync(f, ex.buffer);
  const rd = readPack(f);
  check(rd.report.errors.length === 0, `${p.id}: re-entered 0 error`, rd.report.errors.slice(0, 2).join(' | '));
  installPack(rd);
  let same = 0; let sameLf = 0; const diff = []; let thumbs = 0; let thumbOk = 0;
  for (const it of rd.items) {
    const repo = fs.readFileSync(p.src(it.slug));
    const got = fs.readFileSync(path.join(packsDir(), p.id, p.dir, `${it.slug}.md`));
    if (repo.equals(got)) same++;
    else if (Buffer.from(repo.toString('utf8').replace(/\r\n/g, '\n'), 'utf8').equals(got)) sameLf++;
    else diff.push(it.slug);
    if (fs.existsSync(p.thumb(it.slug))) {
      thumbs++;
      const g = path.join(packsDir(), p.id, 'thumbs', `${p.kind}-${it.slug}.webp`);
      if (fs.existsSync(g) && fs.readFileSync(g).equals(fs.readFileSync(p.thumb(it.slug)))) thumbOk++;
    }
  }
  check(diff.length === 0, `${p.id}The text matches the repo, ${same} I'm going to match each byte ${sameLf} only different CRLF→LF`, diff.slice(0, 5).join(', '));
  check(thumbOk === thumbs, `${p.id}: it matches every byte ${thumbOk}/${thumbs}`);
}
const lt = listTemplates();
check(lt.filter((t) => t.source === 'pack').length === tplItems.length, `listTemplates found ${tplItems.length} package model + ${lt.filter((t) => t.source === 'builtin').length} original sample`);
const r = resolveTemplate('t4.mau-goc/mau-009');
check(!!r && r.restricted && r.source === 'pack' && r.meta.name === catalog.find((t) => t.id === '009').name, 'resolveTemplate (("t4.mau-goc/mau-009"): source pack, run key, correct name');

if (outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const p of packs) {
    const id = p.id.replace(/^t4\./, 'reelfactory.');
    const ex = exportPack({ ...common, id, name: p.name, items: p.items });
    const f = path.join(outDir, `${id}-1.0.0.reelpack`);
    fs.writeFileSync(f, ex.buffer);
    info(`I got it ${f} (${(ex.buffer.length / 1024 / 1024).toFixed(2)} MB, sha256 ${ex.fileSha256})`);
  }
}
fs.rmSync(HOME, { recursive: true, force: true });
done('T4');
