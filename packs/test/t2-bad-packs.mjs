// T2 (THIET-KE package model §3.3): 12 single sample packages were all rejected, no files were written to HOME/packs.
//   node packs/test/t2-bad-packs.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, info, done } from './helpers.mjs';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reelfactory-t2-'));
process.env.REELFACTORY_HOME = HOME;
const { exportPack, readPack, installPack, contentHash, MAX_ITEMS } = await import('../pack.mjs');
const { packsDir } = await import('../registry.mjs');

// valid root package: 1 build template + 1 build method (taken from repo), id not dedicated
const base = JSON.parse(exportPack({ id: 'thu.goi-tot', name: 'Good package', author: 'The Tester', items: ['template:009', 'style:thong-tin-do-hoa'] }).buffer.toString('utf8'));
const tpl = () => base.items.find((x) => x.kind === 'template');
const sty = () => base.items.find((x) => x.kind === 'edit-style');
/* * Fix the good package copy, recalculate contentHash (so that errors are true due to the rules being tested, not hashes). */
function variant(mut) {
  const p = JSON.parse(JSON.stringify(base));
  mut(p);
  p.contentHash = contentHash(p.items.filter((x) => typeof x.text === 'string' && typeof x.slug === 'string'));
  return Buffer.from(JSON.stringify(p));
}
const withText = (p, kind, f) => { const it = p.items.find((x) => x.kind === kind); it.text = f(it.text); };
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>').toString('base64');

const cases = [
  ['slug "../x"', variant((p) => { p.items[0].slug = '../x'; }), /slug/],
  ['slug "child"', variant((p) => { p.items[0].slug = 'con'; }), /slug/],
  ['by "local"', variant((p) => { p.id = 'local.thu'; }), /local/],
  ['by "reelfactory" unsigned', variant((p) => { p.id = 'reelfactory.gia-mao'; }), /chữ ký/],
  ['text is <script>', variant((p) => withText(p, 'template', (t) => t.replace('Don\'t do that', '<script>alert(1)</script>\n\nDon\'t do that'))), /thẻ HTML/],
  ['text has URL', variant((p) => withText(p, 'template', (t) => t.replace('Don\'t do that', 'See also https://example.com/x\n\n## 11. Do not do it'))), /URL/],
  ['text has U+202E', variant((p) => withText(p, 'template', (t) => t.replace('Don\'t do that', 'abc‮def\n\nDon\'t do that'))), /ẩn\/đảo chiều/],
  ['preset "accent":"red;} body{display:none"', variant((p) => withText(p, 'edit-style', (t) => t.replace(/"accent":\s*"#[0-9A-Fa-f]{6}"/, '"accent": "red;} body{display:none"'))), /accent: màu/],
  ['preset has __proto__', variant((p) => withText(p, 'edit-style', (t) => t.replace('"version": 1,', '"version": 1, "__proto__": { "polluted": true },'))), /khoá cấm/],
  ['he\'s the SVG', variant((p) => { p.items[0].thumb = svg; }), /WebP/],
  ['file 13 MB', Buffer.concat([Buffer.from(JSON.stringify(base).slice(0, -1) + ',"pad":"'), Buffer.alloc(13 * 1024 * 1024, 97), Buffer.from('"}')]), /MB/],
  ['201 items', variant((p) => { const t = p.items[0]; p.items = Array.from({ length: MAX_ITEMS + 1 }, (_, i) => ({ ...t, slug: `mau-${String(i).padStart(3, '0')}` })); }), /tối đa 200/],
];

console.log(`== T2: ${cases.length} I'm going to have to get you some help${HOME})`);
const okBase = readPack(Buffer.from(JSON.stringify(base)));
check(okBase.report.errors.length === 0, 'good package (comparison) through check', okBase.report.errors[0] || '');
const before = fs.existsSync(packsDir()) ? fs.readdirSync(packsDir()) : [];
for (const [name, buf, re] of cases) {
  // goes both to the file path on disk (size before reading) and to the buffer
  const f = path.join(HOME, 'case.reelpack');
  fs.writeFileSync(f, buf);
  const r = readPack(f);
  let threw = null;
  try { installPack(r); } catch (e) { threw = e.message; }
  const hit = r.report.errors.find((e) => re.test(e));
  check(r.report.errors.length > 0 && !!threw && !!hit, `${name}Rejected`, (hit || r.report.errors[0] || 'KHÔNG CÓ LỖI').slice(0, 120));
  fs.rmSync(f, { force: true });
}
const after = fs.existsSync(packsDir()) ? fs.readdirSync(packsDir()) : [];
check(after.length === before.length && after.length === 0, `there's nothing in there ${packsDir()}`, `${after.length} other: ${after.join(', ')}`);
info('good package installed (mark against installPack):');
const m = installPack(okBase);
check(fs.existsSync(path.join(packsDir(), m.id, 'templates', 'mau-009.md')), `good package: yes ${m.id}/templates/mau-009.md`);
fs.rmSync(HOME, { recursive: true, force: true });
done('T2');
