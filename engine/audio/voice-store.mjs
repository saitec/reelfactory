// My Voice: each voice is a folder outside the repo, default ~/.reelfactory/voices/<id>/
// meta.json name, state (processing | ready | error), the selected sample, confirming voice access
// ref.wav sample clearance 8-15 s, mono 48 kHz
// ref.npz reference is pre-encoded (speaker embedding + sound code), tts_vieneu.py self-records the first time
// ref.txt word of sample (whisper copy, or user type). v3 Turbo not needed, keep it for another VieNeu version
// sample.wav to try
// Replace the save: REELFACTORY_VOICES_DIR. This module is read/write only, does not call models (see voice-clone.mjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const VOICES_DIR = process.env.REELFACTORY_VOICES_DIR || path.join(os.homedir(), '.reelfactory', 'voices');
/* * Human voice id: "vc-" + 8 hex. Only this form is a path (not inbound ../). */
export const CLONE_ID_RE = /^vc-[a-f0-9]{8}$/;
export const isCloneVoice = (v) => CLONE_ID_RE.test(String(v || ''));
export const NAME_MAX = 40;

const httpErr = (code, msg) => Object.assign(new Error(msg), { code });

export function cloneDir(id) {
  if (!isCloneVoice(id)) throw httpErr(400, 'voice id is invalid');
  return path.join(VOICES_DIR, id);
}
export function newCloneId() {
  for (;;) {
    const id = 'vc-' + crypto.randomBytes(4).toString('hex');
    if (!fs.existsSync(path.join(VOICES_DIR, id))) return id;
  }
}

/* * Voice name: omit any extra spaces + control characters, 1 to 40 characters. */
export function cleanName(name) {
  const s = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) throw httpErr(400, 'Name the voice (1-40 characters)');
  if ([...s].length > NAME_MAX) throw httpErr(400, `Maximum name ${NAME_MAX} characters`);
  return s;
}
/* * User typed sample words: up to 600 characters */
export function cleanRefText(t) {
  const s = String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > 600) throw httpErr(400, 'Sample paragraphs up to 600 characters');
  return s || null;
}

export function readClone(id) {
  if (!isCloneVoice(id)) return null;
  try { return JSON.parse(fs.readFileSync(path.join(VOICES_DIR, id, 'meta.json'), 'utf8')); } catch { return null; }
}
export function writeClone(id, patch) {
  const dir = cloneDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const cur = readClone(id) || {};
  const next = { ...cur, ...patch, id, updatedAt: new Date().toISOString() };
  const f = path.join(dir, 'meta.json');
  fs.writeFileSync(f + '.tmp', JSON.stringify(next, null, 2));
  fs.renameSync(f + '.tmp', f);
  return next;
}

/* * The list of voices */
export function listClones() {
  let ids = [];
  try { ids = fs.readdirSync(VOICES_DIR).filter((d) => CLONE_ID_RE.test(d)); } catch { return []; }
  return ids.map(readClone).filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
export const cloneReady = (id) => readClone(id)?.status === 'ready';

/* * Reference path for TTS. Voice not completed · deleted → obvious error. */
export function cloneRef(id) {
  const m = readClone(id);
  if (!m) throw new Error(`The artificial voice"${id}"no more (deleted)?`);
  const dir = cloneDir(id);
  const wav = path.join(dir, 'ref.wav');
  if (!fs.existsSync(wav)) throw new Error(`The sound${m.name}"not yet sampled (in progress or error).`);
  const txt = path.join(dir, 'ref.txt');
  return { id, name: m.name, wav, npz: path.join(dir, 'ref.npz'), text: fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8').trim() : '', stamp: m.refHash || m.createdAt };
}

export function renameClone(id, name) {
  if (!readClone(id)) throw httpErr(404, 'I can\'t hear the voice');
  return writeClone(id, { name: cleanName(name) });
}
export function setRefText(id, text) {
  if (!readClone(id)) throw httpErr(404, 'I can\'t hear the voice');
  const t = cleanRefText(text);
  const f = path.join(cloneDir(id), 'ref.txt');
  if (t) fs.writeFileSync(f, t + '\n'); else fs.rmSync(f, { force: true });
  return writeClone(id, { refText: t, refTextSource: t ? 'user' : null });
}
export function deleteClone(id) {
  if (!readClone(id)) throw httpErr(404, 'I can\'t hear the voice');
  fs.rmSync(cloneDir(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/* * Voice is "processing" when the process has shut down → error, so that the user reloads. */
export function markStaleClones(activeIds = new Set()) {
  for (const c of listClones()) {
    if (c.status === 'processing' && !activeIds.has(c.id)) writeClone(c.id, { status: 'error', error: 'Shut down the app, delete and reload.' });
  }
}

/* * Form submitted to UI/API (does not reveal machine path). */
export function cloneView(m) {
  if (!m) return null;
  const has = (f) => fs.existsSync(path.join(VOICES_DIR, m.id, f));
  return {
    id: m.id, name: m.name, status: m.status, step: m.step || null, error: m.error || null, createdAt: m.createdAt, updatedAt: m.updatedAt,
    refText: m.refText || null, refTextSource: m.refTextSource || null, ref: m.ref || null, sourceDurS: m.source?.durS ?? null,
    lang: 'vi',
    sample: has('sample.wav') ? `/api/voices/mine/${m.id}/sample.wav` : null,
    refAudio: has('ref.wav') ? `/api/voices/mine/${m.id}/ref.wav` : null,
  };
}
