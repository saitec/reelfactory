// T6 (P2 sample packs): REST packs/http.mjs on a server that is ON with temporary REELFACTORY_HOME (not touching real ~/.reelfactory).
//   PORT=4480 REELFACTORY_HOME=<thư mục tạm> node server/server.mjs and then node packs/test/t6-http.mjs 4480
// Points: Origin unknown → 403 for inspect/install/export/delete; inspect does not write anything to packs/; install needs correct fileSha256 has been viewed;
// bug → 409; name packet <img onerror> is rejected and the return word is just data; webp image + nosniff;
// /api/templates has a package template with source label; export the "My" package and read it again; dedicated author → 400; remove → 404 afterwards.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { check, info, done, ROOT } from './helpers.mjs';
import { readPack } from '../pack.mjs';

const PORT = Number(process.argv[2]) || 4480;
const HOST = `127.0.0.1:${PORT}`;
const SELF = `http://${HOST}`;
const PACK = path.join(ROOT, '_final', '14-goi-mau', 'thu.goi-thu-1.0.0.reelpack');

function req({ method = 'GET', p, headers = {}, body }) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { Host: HOST, ...headers } }, (res) => {
      const c = []; res.on('data', (d) => c.push(d));
      res.on('end', () => { const b = Buffer.concat(c); let j = null; try { j = JSON.parse(b.toString('utf8')); } catch { /* not JSON */ } resolve({ code: res.statusCode, headers: res.headers, buf: b, json: j }); });
    });
    r.on('error', (e) => resolve({ code: -1, json: { error: e.message }, headers: {}, buf: Buffer.alloc(0) }));
    r.end(body);
  });
}
function multipart(buf, name = 'pack.reelpack') {
  const b = 'LumT6Boundary';
  const body = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/json\r\n\r\n`), buf, Buffer.from(`\r\n--${b}--\r\n`)]);
  return { body, headers: { 'Content-Type': `multipart/form-data; boundary=${b}`, 'Content-Length': String(body.length) } };
}
const inspect = (buf, origin = SELF) => { const m = multipart(buf); return req({ method: 'POST', p: '/api/packs/inspect', headers: { ...m.headers, Origin: origin }, body: m.body }); };
const json = (method, p, obj, origin = SELF) => { const body = Buffer.from(JSON.stringify(obj)); return req({ method, p, headers: { 'Content-Type': 'application/json', 'Content-Length': String(body.length), Origin: origin }, body }); };

const list0 = await req({ p: '/api/packs' });
if (list0.code !== 200) { console.log(`I can't call you ${SELF}/api/packs (${list0.code}Run the server with REELFACTORY_HOME first.`); process.exit(2); }
if (list0.json.packs.some((x) => x.id === 'thu.goi-thu')) { console.log('The .goi-thu package is installed on this server: uninstall first and then run again.'); process.exit(2); }
const buf = fs.readFileSync(PACK);

// The origin is unknown
for (const [what, r] of [
  ['inspect', await inspect(buf, 'https://evil.example')],
  ['install', await json('POST', '/api/packs/install', { fileSha256: 'a'.repeat(64) }, 'https://evil.example')],
  ['export', await json('POST', '/api/packs/export', { id: 'a.b' }, 'https://evil.example')],
  ['unpack the package', await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu', headers: { Origin: 'null' } })],
  ['creating jobs', await json('POST', '/api/jobs', { templateId: '009', content: 'hello, people' }, 'https://evil.example')],
]) check(r.code === 403, `The Origin of Strange ${what}: 403`, `${r.code}`);

// ---- inspect: nothing is recorded, returns data ----
const before = (await req({ p: '/api/packs' })).json.packs.length;
const ins = await inspect(buf);
check(ins.code === 200 && ins.json.ok && ins.json.canInstall, 'inspect the test package: 200, pass, set', `${ins.code} ${ins.json?.errors?.[0] || ''}`);
check((await req({ p: '/api/packs' })).json.packs.length === before, 'inspect is not installed');
check(ins.json.items.every((x) => typeof x.text === 'string' && x.text.length > 100), 'inspect returns plaintext for each item to read');
const pv = ins.json.items.find((x) => x.thumb);
if (pv) {
  const im = await req({ p: pv.thumb });
  check(im.code === 200 && im.headers['content-type'] === 'image/webp' && im.headers['x-content-type-options'] === 'nosniff', 'I\'m going to see if I can get a copy of this');
}

// ---- install ----
check((await json('POST', '/api/packs/install', { fileSha256: 'b'.repeat(64) })).code === 410, 'install with sha not seen → 410');
const noCt = await req({ method: 'POST', p: '/api/packs/install', headers: { 'Content-Type': 'text/plain', Origin: SELF }, body: JSON.stringify({ fileSha256: ins.json.fileSha256 }) });
check(noCt.code === 415, 'install is not application/json → 415', `${noCt.code}`);
const inst = await json('POST', '/api/packs/install', { fileSha256: ins.json.fileSha256 });
check(inst.code === 201 && inst.json.id === 'thu.goi-thu', 'install correct version viewed → 201', `${inst.code} ${inst.json?.error || ''}`);
const again = await inspect(buf);
check(again.json.install.state === 'installed' && !again.json.canInstall, 'state installed, cannot be reinstalled');
check((await json('POST', '/api/packs/install', { fileSha256: again.json.fileSha256 })).code === 409, 'reinstall the same version → 409');

// ---- source label in the sample list + how to build ----
const tpls = (await req({ p: '/api/templates' })).json;
const mine = tpls.find((x) => x.id === 'thu.goi-thu/mau-045');
check(!!mine && mine.source === 'pack' && mine.restricted === true && /^\/pack-thumbs\/thu\.goi-thu\/template-mau-045\.webp$/.test(mine.thumb), '/api/templates has a package template: source pack, restricted, image /pack-thumbs/...');
check(tpls.filter((x) => x.source === 'builtin').length >= 143, '/api/templates is still a source builtin');
const th = await req({ p: mine.thumb });
check(th.code === 200 && th.headers['content-type'] === 'image/webp', 'image/webp)');
check((await req({ p: '/pack-thumbs/thu.goi-thu/template-..%2F..%2Fx.webp' })).code === 404, 'package image: unknown path → 404');
const eo = (await req({ p: '/api/edit-options' })).json;
const st = eo?.styles?.find((x) => x.id === 'thu.goi-thu/sach-gon');
check(!!st && st.source === 'pack', '/api/edit-options has a build of the package, source pack', st ? st.thumb : 'I can\'t see');

// ---- package with HTML in name: rejected, just data ----
const j = JSON.parse(buf.toString('utf8'));
const evil = Buffer.from(JSON.stringify({ ...j, id: 'xss.ten-goi', name: '<img src=x onerror=alert(1)>', author: { name: '<script>alert(2)</script>' } }));
const ev = await inspect(evil);
check(ev.code === 200 && !ev.json.ok && ev.json.code === 'rejected' && !ev.json.canInstall, 'package name <img onerror>: rejected, not installed');
check(ev.json.pack?.name === '<img src=x onerror=alert(1)>', 'name returns the full letter (UI is inserted into textContent)');
check((await json('POST', '/api/packs/install', { fileSha256: ev.json.fileSha256 })).code === 422, 'package attempt rejected → 422');
const notPack = await inspect(Buffer.from('hi, this is not JSON'));
check(notPack.json?.code === 'not-pack', 'file not packaged → code not-pack', `${notPack.code} ${notPack.json?.code}`);

// I'm going to get it
const exRes = await json('POST', '/api/packs/export', { id: 'local.thu', name: 'x', author: 'y', items: ['template:thu.goi-thu/mau-045'] });
check(exRes.code === 400, 'published by local → 400');
const ex = await json('POST', '/api/packs/export', { id: 'nguoi-thu.goi-xuat', name: 'Trial pack', author: 'The Tester', license: 'CC-BY-4.0', version: '1.0.0', items: ['template:thu.goi-thu/mau-045', 'style:thu.goi-thu/sach-gon'] });
const back = ex.code === 200 ? readPack(ex.buf) : null;
check(ex.code === 200 && /attachment; filename="nguoi-thu\.goi-xuat-1\.0\.0\.reelpack"/.test(ex.headers['content-disposition'] || '') && back && !back.report.errors.length && back.items.length === 2,
  'export → file .reelpack readable, two items, zero errors', `${ex.code} ${back?.report.errors[0] || ''}`);

// ---- remove the ----
check((await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu/items/template/mau-045', headers: { Origin: SELF } })).code === 400, 'delete one item from the community package → 400 (only remove the entire package)');
const rm = await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu', headers: { Origin: SELF } });
check(rm.code === 200, 'unpacking → 200');
check(!(await req({ p: '/api/templates' })).json.some((x) => x.id === 'thu.goi-thu/mau-045'), 'removed: package template disappeared from /api/templates');
check((await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu', headers: { Origin: SELF } })).code === 404, 'remove the 2 → 404');
info(`server ${SELF}`);
done('T6');
