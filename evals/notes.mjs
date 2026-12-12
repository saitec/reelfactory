// The note ledger. Every review note goes in, tagged with the style it was about.
// The second time the same note shows up for the same style, it gets promoted into
// that style's recipe: §11 "Don't" or §12 "Self-check". Then it never needs saying again.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = process.env.REELFACTORY_HOME || path.join(ROOT, 'jobs');
export const LEDGER = path.join(HOME, 'notes.jsonl');

const norm = (s) => s.toLowerCase().replace(/['’`]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

export function readNotes() {
  if (!fs.existsSync(LEDGER)) return [];
  return fs.readFileSync(LEDGER, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

export function addNote(style, text, { kind = 'dont', jobId = null } = {}) {
  if (!/^[\w./-]+$/.test(style)) throw new Error('style id looks wrong');
  if (!text || !text.trim()) throw new Error('empty note');
  if (!['dont', 'check'].includes(kind)) throw new Error('kind is dont or check');
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  const n = { at: new Date().toISOString(), style, kind, text: text.trim(), key: norm(text), jobId, promoted: false };
  fs.appendFileSync(LEDGER, JSON.stringify(n) + '\n');
  const seen = readNotes().filter((x) => x.style === style && x.key === n.key).length;
  return { ...n, seen, ready: seen >= 2 };
}

// Notes seen twice or more for a style and not promoted yet.
export function due(style) {
  const groups = new Map();
  for (const n of readNotes()) {
    if (style && n.style !== style) continue;
    const k = `${n.style}::${n.key}`;
    const g = groups.get(k) || { style: n.style, kind: n.kind, text: n.text, count: 0, promoted: false };
    g.count++; g.promoted = g.promoted || n.promoted; groups.set(k, g); // keeps the first wording
  }
  return [...groups.values()].filter((g) => g.count >= 2 && !g.promoted);
}

function recipePath(style) {
  const p = path.join(ROOT, 'templates', 'guidance', `${style}.md`);
  if (!fs.existsSync(p)) throw new Error(`no recipe for style ${style} at templates/guidance/${style}.md`);
  return p;
}

// Write due notes into the recipe. A "dont" goes at the end of §11, just above §12.
// A "check" goes at the end of §12.
export function promote(style) {
  const list = due(style);
  if (!list.length) return { style, promoted: [] };
  const file = recipePath(style);
  let lines = fs.readFileSync(file, 'utf8').split('\n');
  const s12 = lines.findIndex((l) => /^##\s*12\b/.test(l));
  if (s12 < 0) throw new Error(`${style}: no §12 heading found, add the note by hand`);
  const donts = list.filter((g) => g.kind === 'dont').map((g) => `- ${g.text}`);
  const checks = list.filter((g) => g.kind === 'check').map((g) => `- ${g.text}`);
  let end12 = lines.findIndex((l, i) => i > s12 && /^##\s/.test(l));
  if (end12 < 0) end12 = lines.length;
  while (end12 > s12 + 1 && lines[end12 - 1].trim() === '') end12--;
  lines.splice(end12, 0, ...checks);
  let before = s12;
  while (before > 0 && lines[before - 1].trim() === '') before--;
  lines.splice(before, 0, ...donts);
  fs.writeFileSync(file, lines.join('\n'));
  // mark them promoted
  const keys = new Set(list.map((g) => norm(g.text)));
  const all = readNotes().map((n) => (n.style === style && keys.has(n.key) ? { ...n, promoted: true } : n));
  fs.writeFileSync(LEDGER, all.map((n) => JSON.stringify(n)).join('\n') + '\n');
  return { style, recipe: path.relative(ROOT, file), promoted: list.map((g) => ({ kind: g.kind, text: g.text })) };
}
