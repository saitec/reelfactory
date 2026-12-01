// Format the package sample .reelpack (1 JSON file), read + check (L8, L6, L7, L10, L11), insert the atom, remove, export.
// THIET-KE package sample §2. No paths from the package: all files write to themselves from the id/slug checked.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { lintGuidance, lintEditStyle, lintWebp } from './lint.mjs';
import {
  packsDir, packDir, validPackId, validSlug, RESERVED_AUTHORS, KINDS, readPackManifest, resolveTemplate, resolveEditStyle,
  parsePackRef, listPacks,
} from './registry.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const ENGINE_VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; } catch { return '0.0.0'; } })();
export const MAX_FILE_BYTES = 12 * 1024 * 1024;
export const MAX_ITEMS = 200;
export const LICENSES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'MIT'];
export const PROVENANCE = ['original', 'own-video', 'style-study'];
const TOP_KEYS = ['reelpack', 'id', 'version', 'name', 'nameEn', 'description', 'author', 'license', 'engine', 'createdAt', 'provenance', 'items', 'contentHash', 'sig'];
const ITEM_KEYS = ['kind', 'slug', 'spec', 'text', 'blurb', 'thumb'];
const SEMVER = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;
// eslint-disable-next-line no-control-regex
const PLAIN = /^[^<>{}`\\\u0000-\u001f\u007f]*$/u;

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
export function cmpVersion(a, b) {
  const x = SEMVER.exec(a).slice(1).map(Number); const y = SEMVER.exec(b).slice(1).map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
/* * sha256 of "kind\nslug\nsha256(text)\nsha256 ((byte image or blank)\n"in the order of kind, slug */
export function contentHash(items) {
  const lines = [...items].sort((a, b) => (a.kind === b.kind ? (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0) : a.kind < b.kind ? -1 : 1))
    .map((it) => `${it.kind}\n${it.slug}\n${sha256(Buffer.from(it.text, 'utf8'))}\n${sha256(it.thumb ? Buffer.from(it.thumb, 'base64') : Buffer.alloc(0))}\n`);
  return 'sha256:' + sha256(lines.join(''));
}

/* *
 * Read + check one packet. Input: Buffer | the path to the file. opts.source: 'file' | 'library' | 'local' | 'export'.
 * Returns {manifest, items:[{kind, slug, text (standardized), blurb, thumbBuf, preset?, frontmatter?, warnings[]}], report:{errors[], warnings[) }, fileSha256}. This is the first time that I have seen this.
 * If an error occurs, items are still loaded (to be viewed) but instalPack refuses.
 */
export function readPack(input, { source = 'file' } = {}) {
  const errors = [];
  const warnings = [];
  const fail = (msg) => ({ manifest: null, items: [], report: { errors: [...errors, msg], warnings }, fileSha256: null });
  let buf;
  if (Buffer.isBuffer(input)) buf = input;
  else {
    let st;
    try { st = fs.statSync(input); } catch { return fail('cannot read package file'); }
    if (!st.isFile()) return fail('it\'s not a file');
    if (st.size > MAX_FILE_BYTES) return fail(`the package file > ${MAX_FILE_BYTES / 1024 / 1024} MB`);
    buf = fs.readFileSync(input);
  }
  if (buf.length > MAX_FILE_BYTES) return fail(`the package file > ${MAX_FILE_BYTES / 1024 / 1024} MB`);
  const fileSha256 = sha256(buf);
  let j;
  try { j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf)); } catch { return { ...fail('is not a package file (.reelpack is JSON UTF-8)'), fileSha256 }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { ...fail('it\'s not a package file'), fileSha256 };
  if (j.reelpack !== 1) return { ...fail('not a ReelFactory package (lacking "reelpack": 1) or newer format'), fileSha256 };
  const extra = Object.keys(j).filter((k) => !TOP_KEYS.includes(k));
  if (extra.length) errors.push(`unknown keys in the pack: ${extra.slice(0, 5).join(', ')}`);
  const str = (v, max, name, { required = true } = {}) => {
    if (v === undefined && !required) return;
    if (typeof v !== 'string' || !v.trim() || v.length > max || !PLAIN.test(v)) errors.push(`${name}: 1 to ${max} characters, no < > { } \` \\ or control characters`);
  };
  // id + dedicated author (2.3)
  if (!validPackId(j.id)) errors.push('id packages in the form tac-gia.ten-goi (regular letters, numbers, hyphens; each half 2-24 characters)');
  else {
    const author = j.id.split('.')[0];
    if (author === 'local' && source !== 'local') errors.push('"local" author is for the machine-generated templates only');
    if (['reelfactory', 'lumtek'].includes(author) && source !== 'export') errors.push(`author "${author}"only accepted with a valid signature (this is unsigned)`);
  }
  if (typeof j.version !== 'string' || !SEMVER.test(j.version)) errors.push('the correct version is 1.0.0');
  str(j.name, 60, 'name'); str(j.nameEn, 60, 'nameEn', { required: false }); str(j.description, 300, 'description', { required: false });
  if (!j.author || typeof j.author !== 'object' || Array.isArray(j.author)) errors.push('the author must be {name, contact?}');
  else {
    const ak = Object.keys(j.author).filter((k) => !['name', 'contact'].includes(k));
    if (ak.length) errors.push(`weird code in author: ${ak.join(', ')}`);
    str(j.author.name, 60, 'author.name'); str(j.author.contact, 100, 'author.contact', { required: false });
  }
  if (!LICENSES.includes(j.license)) errors.push(`license must be one of ${LICENSES.join(', ')}`);
  if (!j.engine || typeof j.engine !== 'object' || Object.keys(j.engine).some((k) => k !== 'min') || typeof j.engine.min !== 'string' || !SEMVER.test(j.engine.min)) errors.push('the engine should be {min: "x.y.z"}');
  else if (cmpVersion(j.engine.min, ENGINE_VERSION) > 0) errors.push(`package needs ReelFactory ≥ ${j.engine.min} (this machine: ${ENGINE_VERSION})`);
  if (j.createdAt !== undefined && (typeof j.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(j.createdAt))) errors.push('createdAt to the right in YYYY-MM-DD format');
  if (!PROVENANCE.includes(j.provenance)) errors.push(`the provenance must be one of ${PROVENANCE.join(', ')}`);
  if (j.sig !== null && j.sig !== undefined) warnings.push('package is signed but this version has not been signed: ignore (not granted)');
  if (!Array.isArray(j.items) || !j.items.length) return { ...fail('package not included'), fileSha256 };
  if (j.items.length > MAX_ITEMS) return { ...fail(`package has ${j.items.length} item, maximum ${MAX_ITEMS}`), fileSha256 };

  const items = [];
  const seen = new Set();
  j.items.forEach((it, i) => {
    const at = `subject ${i + 1}`;
    if (!it || typeof it !== 'object' || Array.isArray(it)) { errors.push(`${at}It must be an object`); return; }
    const ik = Object.keys(it).filter((k) => !ITEM_KEYS.includes(k));
    if (ik.length) errors.push(`${at}The stranger's key ${ik.slice(0, 5).join(', ')}`);
    if (!KINDS[it.kind]) { errors.push(`${at}: kind must be a template | edit-style`); return; }
    if (!validSlug(it.slug)) { errors.push(`${at}: slug "${String(it.slug).slice(0, 40)}" invalid (regular/number/intercept, 2-32 characters, not the Windows device name)`); return; }
    const name = `${at} (${it.kind} ${it.slug})`;
    const key = `${it.kind}/${it.slug}`;
    if (seen.has(key)) errors.push(`${name}The slug match`);
    seen.add(key);
    if (it.spec !== 1) errors.push(`${name}: right spec = 1`);
    if (typeof it.text !== 'string') { errors.push(`${name}: missing text`); return; }
    if (it.blurb !== undefined) str(it.blurb, 140, `${name} blurb`);
    const r = it.kind === 'template' ? lintGuidance(it.text) : lintEditStyle(it.text, { slug: it.slug });
    for (const e of r.errors) errors.push(`${name}: ${e}`);
    let thumbBuf = null;
    if (it.thumb !== undefined && it.thumb !== null) {
      if (typeof it.thumb !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(it.thumb) || it.thumb.length > 300 * 1024) errors.push(`${name}: it must be base64 ≤ 200 KB`);
      else {
        thumbBuf = Buffer.from(it.thumb, 'base64');
        for (const e of lintWebp(thumbBuf).errors) errors.push(`${name}: ${e}`);
      }
    }
    items.push({ kind: it.kind, slug: it.slug, text: r.text, rawText: it.text, blurb: it.blurb, thumbBuf, preset: r.preset, frontmatter: r.frontmatter, warnings: r.warnings });
    for (const w of r.warnings) warnings.push(`${name}: ${w}`);
  });
  if (typeof j.contentHash !== 'string') errors.push('contentHash is missing');
  else if (!errors.length && contentHash(j.items) !== j.contentHash) errors.push('contentHash does not match the contents (file fixed?)');
  const { items: _i, ...rest } = j;
  const manifest = { ...rest, items: items.map((x) => ({ kind: x.kind, slug: x.slug, spec: 1, ...(x.blurb ? { blurb: x.blurb } : {}), thumb: !!x.thumbBuf })) };
  return { manifest, items, report: { errors, warnings }, fileSha256 };
}

/* * One set at a time */
let installing = false;

/* *
 * ReadPack results. opts.replace: for replacing the installed (higher version).
 * Atomic: written in packs/.tmp-<rand> then rename it; in the meantime, erase the temporary folder.
 */
export function installPack(pack, { source = 'file', replace = false } = {}) {
  if (!pack?.manifest || pack.report.errors.length) throw new Error('package rejected: ' + (pack?.report?.errors?.[0] || 'I can\'t read it'));
  if (installing) throw new Error('I\'m installing another package');
  installing = true;
  const id = pack.manifest.id;
  const base = packsDir();
  const dest = packDir(id);
  let tmp = null;
  try {
    const cur = readPackManifest(id);
    if (cur) {
      const c = cmpVersion(pack.manifest.version, cur.version);
      if (c === 0 && cur.contentHash === pack.manifest.contentHash) throw new Error(`package ${id} ${cur.version} I got it`);
      if (c === 0) throw new Error(`package ${id} ${cur.version} installed, this is the same version that the other one: reject`);
      if (c < 0) throw new Error(`I got it ${id} ${cur.version}, newer than this edition (${pack.manifest.version})`);
      if (!replace) throw new Error(`I got it ${id} ${cur.version}Installed ${pack.manifest.version} need --replace`);
    }
    fs.mkdirSync(base, { recursive: true });
    tmp = path.join(base, `.tmp-${crypto.randomBytes(6).toString('hex')}`);
    fs.mkdirSync(tmp);
    const inTmp = (...p) => {
      const f = path.resolve(tmp, ...p);
      if (!f.startsWith(tmp + path.sep)) throw new Error('paths out of the package folder');
      return f;
    };
    for (const sub of ['templates', 'styles', 'thumbs']) fs.mkdirSync(inTmp(sub));
    for (const it of pack.items) {
      if (!validSlug(it.slug) || !KINDS[it.kind]) throw new Error('the item is invalid');
      fs.writeFileSync(inTmp(KINDS[it.kind], `${it.slug}.md`), it.text, { flag: 'wx' });
      if (it.thumbBuf) fs.writeFileSync(inTmp('thumbs', `${it.kind}-${it.slug}.webp`), it.thumbBuf, { flag: 'wx' });
    }
    const manifest = { ...pack.manifest, installedAt: new Date().toISOString(), source, fileSha256: pack.fileSha256, verified: false };
    fs.writeFileSync(inTmp('pack.json'), JSON.stringify(manifest, null, 2));
    let old = null;
    if (fs.existsSync(dest)) { old = path.join(base, `.old-${crypto.randomBytes(6).toString('hex')}`); fs.renameSync(dest, old); }
    try { fs.renameSync(tmp, dest); } catch (e) { if (old) fs.renameSync(old, dest); throw e; }
    tmp = null;
    if (old) fs.rmSync(old, { recursive: true, force: true });
    return manifest;
  } finally {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
    installing = false;
  }
}

/* * Remove the package. local.mine (self-created template) cannot remove the package. The old job can still run again (PROMPT.md has taken guidance). */
export function uninstallPack(packId) {
  if (packId === 'local.mine') throw new Error('you can\'t remove the local.mine, you just delete it individually');
  const d = packDir(packId);
  if (!fs.existsSync(path.join(d, 'pack.json'))) throw new Error(`not packed yet ${packId}`);
  fs.rmSync(d, { recursive: true, force: true });
  return true;
}

/* * Delete one item of the local package. The community package only removes the entire package. The directory also removes the package folder. */
export function removeItem(packId, kind, slug) {
  if (!String(packId).startsWith('local.')) throw new Error('you can delete only individual items with your own template; the community package removes all packages');
  if (!KINDS[kind] || !validSlug(slug)) throw new Error('the item is invalid');
  const d = packDir(packId);
  const man = readPackManifest(packId);
  if (!man?.items?.some((x) => x.kind === kind && x.slug === slug)) throw new Error(`I don't see the item ${kind} ${slug} trong ${packId}`);
  const items = man.items.filter((x) => !(x.kind === kind && x.slug === slug));
  if (!items.length) { fs.rmSync(d, { recursive: true, force: true }); return { removed: true, packRemoved: true }; }
  const tmp = path.join(d, `.pack-${crypto.randomBytes(4).toString('hex')}.json`);
  fs.writeFileSync(tmp, JSON.stringify({ ...man, items }, null, 2));
  fs.renameSync(tmp, path.join(d, 'pack.json'));
  fs.rmSync(path.join(d, KINDS[kind], `${slug}.md`), { force: true });
  fs.rmSync(path.join(d, 'thumbs', `${kind}-${slug}.webp`), { force: true });
  return { removed: true, packRemoved: false };
}

/* * "009" | "template:009" | "style:sach-gon" | "tac-gia.goi/slug" → {kind, ref, file, thumbFile, slug, blurb} */
function resolveItem(spec) {
  const m = /^(template|style|edit-style):(.+)$/.exec(String(spec).trim());
  const want = m ? (m[1] === 'template' ? 'template' : 'edit-style') : null;
  const ref = m ? m[2] : String(spec).trim();
  const t = want !== 'edit-style' ? resolveTemplate(ref) : null;
  const s = want !== 'template' ? resolveEditStyle(ref) : null;
  if (t && s) throw new Error(`"${ref}" is both a template and how to build it: specify the template:${ref} or style:${ref}`);
  if (t) {
    if (!t.file) throw new Error(`sample ${ref} no guidance yet`);
    const slug = t.source === 'builtin' ? `mau-${t.ref}` : parsePackRef(t.ref).slug;
    return { kind: 'template', ref: t.ref, file: t.file, thumbFile: t.thumbFile, slug, blurb: t.meta.blurb || undefined, packId: t.packId };
  }
  if (s) return { kind: 'edit-style', ref: s.ref, file: s.file, thumbFile: s.thumbFile, slug: s.slug, packId: s.packId };
  throw new Error(`I don't see a pattern"${ref}"`);
}

/* * Package exit → {buffer, report}. Package not through the controller at entry does not throw. */
export function exportPack({ id, version = '1.0.0', name, nameEn, description, author, license = 'CC-BY-4.0', provenance = 'original', items, createdAt }) {
  if (!Array.isArray(items) || !items.length) throw new Error('no items selected for export');
  const out = [];
  for (const spec of items) {
    const r = resolveItem(spec);
    const lint = r.kind === 'template' ? lintGuidance(fs.readFileSync(r.file)) : lintEditStyle(fs.readFileSync(r.file), { slug: r.slug });
    if (lint.errors.length) throw new Error(`${r.ref}: ${lint.errors[0]}`);
    // §4.3 rule 3: photos of self-created samples must be cut from thumbFrom recording, never from reference video
    if (r.packId === 'local.mine' && r.thumbFile && !readPackManifest('local.mine')?.items?.find((x) => x.kind === r.kind && x.slug === r.slug)?.thumbFrom) {
      throw new Error(`${r.ref}: represented without source from job build (no thumbFrom), no output`);
    }
    const thumb = r.thumbFile ? fs.readFileSync(r.thumbFile) : null;
    out.push({ kind: r.kind, slug: r.slug, spec: 1, text: lint.text, ...(r.blurb ? { blurb: r.blurb.slice(0, 140) } : {}), ...(thumb ? { thumb: thumb.toString('base64') } : {}) });
  }
  const pack = {
    reelpack: 1, id, version, name, ...(nameEn ? { nameEn } : {}), ...(description ? { description } : {}),
    author: typeof author === 'string' ? { name: author } : author, license, engine: { min: ENGINE_VERSION },
    createdAt: createdAt || new Date().toISOString().slice(0, 10), provenance, items: out, contentHash: contentHash(out), sig: null,
  };
  const buffer = Buffer.from(JSON.stringify(pack, null, 1) + '\n', 'utf8');
  const check = readPack(buffer, { source: 'export' });
  if (check.report.errors.length) throw new Error('package not through the controller: ' + check.report.errors.slice(0, 3).join(' | '));
  return { buffer, report: check.report, manifest: check.manifest, fileSha256: check.fileSha256 };
}

/* * The reference code for each item of the installed packages (for `pack export --mine`). */
export function mineRefs() {
  const m = listPacks().find((p) => p.id === 'local.mine');
  return m ? m.items.map((x) => `${x.kind === 'template' ? 'template' : 'style'}:local.mine/${x.slug}`) : [];
}
