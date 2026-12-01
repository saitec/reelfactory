// REST for "Create template from video" (THIET-KE package template §5.1). server/server.mjs calls handleDraftRoute before other routes.
//   POST   /api/drafts                 multipart: video=<file mp4/mov/webm ≤ 200 MB, 4 s – 3 phút>, kind=template, consent=1,
// name?, from?, note?, category?, skipTest? → 202 + take (background)
// GET /api/drafts list of drafts (excluding the omitted drafts) · GET /abi/drafts/:id (guidance + log column)
//   PUT    /api/drafts/:id/text        {text} user manual guidance → results of the test
// POST /api/drafts/:id/retest rebuild and retry the current guidance
// POST /api/drafts/:id/save {slug, name} → to the local.mine ("My") package
// Delete /api/drafts/:id is deleted
//   GET    /drafts/:id/(ref.<ext>|sheet.jpg|test-sheet.jpg|thumb.webp) file is viewed
//   GET    /pack-thumbs/<packId>/<kind>-<slug>.webp image representing sample of the package installed
// The origin block command is strange (like route Edit)<12 number>-<4 hex>.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseMultipart, originOk, sendAndClose } from '../edit/http.mjs';
import { draftsDir, DRAFT_ID_RE, validPackId, validSlug, thumbFile, KINDS } from './registry.mjs';
import * as D from './drafts.mjs';

const httpErr = (code, msg) => Object.assign(new Error(msg), { code });
let uploading = false;

export function initDrafts() { D.markStaleDrafts(); }

/* * Running in the background. runTest: function (jobId) → Promise<job> let's run the job through the server queue */
function startDraft(id, runTest, fn = D.runDraft) {
  fn(id, { runTest, log: (l) => console.log(`[draft ${id}] ${l}`) }).catch((e) => console.error('[draft]', id, e.message));
}

/* * Returns true if the route has been processed */
export async function handleDraftRoute(req, res, p, { send, readBody, serveFile, allowedHosts, runTest }) {
  // image representing the package sample (the "My" template is taken from the test build)
  const pt = /^\/pack-thumbs\/([a-z0-9.-]{5,49})\/(template|edit-style)-([a-z0-9-]{2,32})\.webp$/.exec(p);
  if (pt && ['GET', 'HEAD'].includes(req.method)) {
    const f = validPackId(pt[1]) && validSlug(pt[3]) && KINDS[pt[2]] ? thumbFile(pt[1], pt[2], pt[3]) : null;
    if (!f) send(res, 404, { error: 'I can\'t see him' }); else serveFile(req, res, path.dirname(f), path.basename(f));
    return true;
  }
  const pf = /^\/drafts\/([^/]+)\/([\w.-]{1,24})$/.exec(p);
  if (pf && ['GET', 'HEAD'].includes(req.method)) {
    const f = DRAFT_ID_RE.test(pf[1]) ? D.draftFilePath(pf[1], pf[2]) : null;
    if (!f) send(res, 404, { error: 'I can\'t find the file' }); else serveFile(req, res, path.dirname(f), path.basename(f));
    return true;
  }
  if (p !== '/api/drafts' && !p.startsWith('/api/drafts/')) return false;
  if (['POST', 'DELETE', 'PUT', 'PATCH'].includes(req.method) && !originOk(req, allowedHosts)) { sendAndClose(res, req, send, 403, { error: 'origin is invalid' }); return true; }
  try {
    if (p === '/api/drafts') {
      if (req.method === 'GET') {
        send(res, 200, { drafts: D.listDrafts().filter((d) => d.status !== 'discarded').map((d) => D.draftView(d)), active: D.activeDraft(), limits: { ...D.LIMITS, consent: D.CONSENT_TEXT }, engine: D.learnEngine() });
        return true;
      }
      if (req.method === 'POST') { await createFromUpload(req, res, send, runTest); return true; }
      send(res, 405, { error: 'method' });
      return true;
    }
    const m = /^\/api\/drafts\/([^/]+)(?:\/(text|retest|save))?$/.exec(p);
    if (!m || !DRAFT_ID_RE.test(m[1])) throw httpErr(400, 'the id is invalid');
    const id = m[1];
    const d = D.readDraft(id);
    if (!d) throw httpErr(404, 'I can\'t see the spine');
    if (!m[2] && req.method === 'GET') { send(res, 200, D.draftView(d, { withText: true, withLog: true })); return true; }
    if (!m[2] && req.method === 'DELETE') { send(res, 200, D.discardDraft(id)); return true; }
    if (m[2] === 'text' && req.method === 'PUT') {
      const body = await readBody(req, 80 * 1024);
      const r = D.setDraftText(id, body.text);
      send(res, 200, { ...r, draft: D.draftView(D.readDraft(id), { withText: true }) });
      return true;
    }
    if (m[2] === 'retest' && req.method === 'POST') {
      if (D.activeDraft()) throw httpErr(429, 'I\'m creating another sample, waiting for it to finish and then trying again');
      if (!['ready', 'error'].includes(d.status)) throw httpErr(409, 'current or saved/dismissed');
      startDraft(id, runTest, D.retestDraft);
      send(res, 202, D.draftView(D.readDraft(id)));
      return true;
    }
    if (m[2] === 'save' && req.method === 'POST') {
      const body = await readBody(req, 8 * 1024);
      send(res, 200, { ...D.saveDraft(id, { slug: body.slug, name: body.name }), draft: D.draftView(D.readDraft(id)) });
      return true;
    }
    send(res, 405, { error: 'method' });
  } catch (e) {
    send(res, Number.isInteger(e.code) ? e.code : 400, { error: e.message });
  }
  return true;
}

async function createFromUpload(req, res, send, runTest) {
  const ct = String(req.headers['content-type'] || '');
  if (!/^multipart\/form-data/i.test(ct)) { sendAndClose(res, req, send, 415, { error: 'it needs multipart/form-data' }); return; }
  const len = Number(req.headers['content-length']);
  const maxBody = D.LIMITS.maxBytes + 256 * 1024;
  if (!Number.isFinite(len) || len <= 0) { sendAndClose(res, req, send, 411, { error: 'need Content-Length' }); return; }
  if (len > maxBody) { sendAndClose(res, req, send, 413, { error: 'Video is too heavy (maximum 200 MB)' }); return; }
  if (D.activeDraft()) { sendAndClose(res, req, send, 429, { error: 'I\'m creating another sample, waiting for it to finish and then trying again' }); return; }
  if (!D.learnEngine()) { sendAndClose(res, req, send, 503, { error: 'There is no AI to write guidance (use Claude Code or set ANTHROPIC_API_KEY)' }); return; }
  if (uploading) { sendAndClose(res, req, send, 429, { error: 'Another video coming in, wait for it to be ready and send it' }); return; }
  uploading = true;
  const tmp = path.join(draftsDir(), '_upload-' + crypto.randomBytes(4).toString('hex'));
  try {
    fs.mkdirSync(tmp, { recursive: true });
    const { fields, files } = await parseMultipart(req, {
      maxBytes: maxBody,
      tooBig: 'Video is too heavy (maximum 200 MB)',
      fileTarget: (field, filename, early) => {
        if (field !== 'video') return null;
        // text field send before file → check, do not receive the whole file
        if (early.consent !== undefined && !['1', 'true', 'on'].includes(early.consent)) throw httpErr(400, 'You need to tick confirmation: this video is yours, or you\'re just using it to learn how to edit');
        if (early.kind !== undefined && early.kind !== 'template') throw httpErr(400, 'This version only creates a template');
        const ext = path.extname(filename).toLowerCase();
        if (!D.LIMITS.ext.includes(ext)) throw httpErr(415, `Formatting ${ext || '?'} not supported (mp4, mov, webm)`);
        return path.join(tmp, 'upload' + ext);
      },
    });
    if (!files.video?.size) throw httpErr(400, 'Video file is missing');
    await files.video.done;
    const d = await D.prepareDraft({
      src: files.video.path, filename: files.video.filename, consent: fields.consent, kind: fields.kind || 'template',
      name: fields.name, from: fields.from, note: fields.note, category: fields.category, skipTest: ['1', 'true', 'on'].includes(fields.skipTest), move: true,
    });
    uploading = false;
    startDraft(d.id, runTest);
    send(res, 202, D.draftView(D.readDraft(d.id)));
  } catch (e) {
    uploading = false;
    const code = Number.isInteger(e.code) ? e.code : 422;
    if (!res.headersSent) { if (req.complete) send(res, code, { error: e.message }); else sendAndClose(res, req, send, code, { error: e.message }); }
  } finally {
    uploading = false;
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
