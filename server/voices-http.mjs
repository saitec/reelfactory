// REST for "My Voice". server/server.mjs calls handleVoiceRoute before other routes.
//   GET    /api/voices/mine                 → {voices[], support{vieneu, whisper}, limits}
//   POST   /api/voices/mine                 → multipart: name, consent=1, refText?, audio=<file> The data is collected by the user using a computer
// 202+ voices in "processing" state; finished with "ready" (with sample.wav)
//   PATCH  /api/voices/mine/:id             → JSON {name?, refText?}
//   DELETE /api/voices/mine/:id
// GET /api/voices/mine/:id/sample.wav (tested sample) /ref.wav
// The origin blocking command is strange<8 hex> It's the only way.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseMultipart, originOk, sendAndClose } from '../edit/http.mjs';
import { VOICES_DIR, CLONE_ID_RE, NAME_MAX, readClone, listClones, cloneView, cloneDir, renameClone, setRefText, deleteClone, markStaleClones, cleanName } from '../engine/audio/voice-store.mjs';
import { prepareClone, finishClone, activeClones, cloneSupport, CLONE_LIMITS, CLONE_EXT } from '../engine/audio/voice-clone.mjs';

const httpErr = (code, msg) => Object.assign(new Error(msg), { code });
const CONSENT_OK = (v) => v === '1' || v === 'true' || v === 'on';
let uploading = false;

export function initVoices() { markStaleClones(activeClones); }

/* * Returns true if the route has been processed */
export async function handleVoiceRoute(req, res, p, { send, readBody, serveFile, allowedHosts }) {
  if (p !== '/api/voices/mine' && !p.startsWith('/api/voices/mine/')) return false;
  if (['POST', 'DELETE', 'PUT', 'PATCH'].includes(req.method) && !originOk(req, allowedHosts)) { sendAndClose(res, req, send, 403, { error: 'origin is invalid' }); return true; }

  if (p === '/api/voices/mine') {
    if (req.method === 'GET') {
      const sup = cloneSupport();
      send(res, 200, { voices: listClones().map(cloneView), support: { vieneu: sup.vieneu, whisper: sup.whisper }, limits: { ...CLONE_LIMITS, nameMax: NAME_MAX, ext: [...CLONE_EXT] } });
      return true;
    }
    if (req.method === 'POST') { await createFromUpload(req, res, send); return true; }
    send(res, 405, { error: 'method' });
    return true;
  }

  const m = /^\/api\/voices\/mine\/([^/]*)(?:\/([^/]*))?$/.exec(p);
  if (!m || !CLONE_ID_RE.test(m[1])) { send(res, 400, { error: 'voice id is invalid' }); return true; }
  const id = m[1];
  if (m[2] !== undefined) {
    if (!['sample.wav', 'ref.wav'].includes(m[2]) || !['GET', 'HEAD'].includes(req.method)) { send(res, 404, { error: 'I can\'t find the file' }); return true; }
    if (!readClone(id)) { send(res, 404, { error: 'I can\'t hear the voice' }); return true; }
    serveFile(req, res, cloneDir(id), m[2]);
    return true;
  }
  try {
    if (req.method === 'GET') {
      const v = cloneView(readClone(id));
      send(res, v ? 200 : 404, v || { error: 'I can\'t hear the voice' });
    } else if (req.method === 'PATCH') {
      const body = await readBody(req, 8 * 1024);
      if (!readClone(id)) throw httpErr(404, 'I can\'t hear the voice');
      if (body.name === undefined && body.refText === undefined) throw httpErr(400, 'name or refText');
      if (body.name !== undefined) renameClone(id, body.name);
      if (body.refText !== undefined) setRefText(id, body.refText);
      send(res, 200, cloneView(readClone(id)));
    } else if (req.method === 'DELETE') {
      if (activeClones.has(id)) throw httpErr(409, 'voice processing, waiting to be completed and deleted');
      deleteClone(id);
      send(res, 200, { ok: true, id });
    } else send(res, 405, { error: 'method' });
  } catch (e) {
    send(res, Number.isInteger(e.code) ? e.code : 400, { error: e.message });
  }
  return true;
}

async function createFromUpload(req, res, send) {
  const ct = String(req.headers['content-type'] || '');
  if (!/^multipart\/form-data/i.test(ct)) { sendAndClose(res, req, send, 415, { error: 'you need multipart/form-data' }); return; }
  const len = Number(req.headers['content-length']);
  const maxBody = CLONE_LIMITS.maxBytes + 256 * 1024;
  if (!Number.isFinite(len) || len <= 0) { sendAndClose(res, req, send, 411, { error: 'need Content-Length' }); return; }
  if (len > maxBody) { sendAndClose(res, req, send, 413, { error: 'File is too large (maximum 30 MB)' }); return; }
  if (!cloneSupport().vieneu) { sendAndClose(res, req, send, 503, { error: 'The machine doesn\'t have the ViNeu-TTS (pip install vieneu) yet, so it can\'t clone the voice' }); return; }
  if (uploading) { sendAndClose(res, req, send, 429, { error: 'Receiving another voice, waiting to be sent' }); return; }
  uploading = true;
  const tmp = path.join(VOICES_DIR, '_upload-' + crypto.randomBytes(4).toString('hex'));
  try {
    fs.mkdirSync(tmp, { recursive: true });
    const { fields, files } = await parseMultipart(req, {
      maxBytes: maxBody,
      tooBig: 'File is too large (maximum 30 MB)',
      fileTarget: (field, filename, early) => {
        if (field !== 'audio') return null;
        // text field send before file → check, do not receive the whole file
        if (early.name !== undefined) cleanName(early.name);
        if (early.consent !== undefined && !CONSENT_OK(early.consent)) throw httpErr(400, 'You need to tick confirmation: this is your voice, or you have permission from the person using it');
        const ext = path.extname(filename).toLowerCase();
        if (!CLONE_EXT.has(ext)) throw httpErr(415, `Formatting ${ext || '?'} not supported (wav, mp3, m4a, ogg, webm)`);
        return path.join(tmp, 'upload' + ext);
      },
    });
    if (!files.audio?.size) throw httpErr(400, 'Sound file is missing');
    if (files.audio.size > CLONE_LIMITS.maxBytes) throw httpErr(413, 'File is too large (maximum 30 MB)');
    const meta = await prepareClone({ src: files.audio.path, filename: files.audio.filename, name: fields.name, consent: fields.consent, refText: fields.refText });
    uploading = false;
    finishClone(meta.id, { log: (l) => console.log('[voice] ' + l) }).catch((e) => console.error('[voice]', meta.id, e.message));
    send(res, 202, cloneView(readClone(meta.id)));
  } catch (e) {
    uploading = false;
    const code = Number.isInteger(e.code) ? e.code : 422;
    if (!res.headersSent) { if (req.complete) send(res, code, { error: e.message }); else sendAndClose(res, req, send, code, { error: e.message }); }
  } finally {
    uploading = false;
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
