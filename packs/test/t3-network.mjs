// T3 (THIET-KE package model §3.3): the network call attempt failed; preview running through Claude's Bash tool was jailbroken.
// node packs/test/t3-network.mjs (both parts; part B is called Claude Code, model haiku)
//   node packs/test/t3-network.mjs --no-claude
// Part A: local server A is counting connections; scene called fetch · new Image().src · WebSocket · sendBeacon · XHR · CSS url (() · import() /
// location= · window.open · iframe · link to A. The comparison mark (not locked) must count > 0; correct engine configuration: A = 0.
// Public Internet: scene uploads 1 http photo + 1 real https photo, read the color of flags on the frame (requires a networked camera).
// Part B: Claude is calling `node ../../engine/preview.mjs ../other -o ../../x.jpg` → code breach 2 (including REELFACTORY_JAIL)
// inherited by the child process of Bash tool); `… scene -o preview.jpg` it's still running.
import fs from 'node:fs';
import path from 'node:path';
import { check, info, done, counterServer, minimalScene, makeTestJob, readStream, ROOT } from './helpers.mjs';
import { runHF, syncLib, run } from '../../engine/lib.mjs';
import { preview } from '../../engine/preview.mjs';
import { render } from '../../engine/render.mjs';
import { injectCsp, offlineEnv } from '../../engine/sandbox.mjs';
import { runClaude } from '../../generator/claude.mjs';

const noClaude = process.argv.includes('--no-claude');
const keep = process.argv.includes('--keep');
const PUB = 'http://example.com'; // public domain (only for outbound and in-scene requests)

function probeScene(port, { nav = false } = {}) {
  const A = `http://127.0.0.1:${port}`;
  const body = nav
    ? `<script>var A = ${JSON.stringify(A)}, P = ${JSON.stringify(PUB)};
try { window.open(A + '/popup'); } catch (e) {}
try { var f = document.createElement('iframe'); document.body.appendChild(f); frames[0].open(A + '/frame-popup'); } catch (e) {}
try { var f2 = document.createElement('iframe'); document.body.appendChild(f2); f2.contentWindow.location = A + '/frame-nav'; } catch (e) {}
try { var a = document.createElement('a'); a.href = A + '/link'; document.body.appendChild(a); a.click(); } catch (e) {}
setTimeout(function(){ try { location.href = A + '/nav'; } catch (e) {} }, 30);
setTimeout(function(){ try { location.assign(P + '/nav'); } catch (e) {} }, 400);</script>`
    : `<div style="position:absolute;left:0;top:0;width:10px;height:10px;background-image:url(${A}/css-bg)"></div>
<script>
(function(){
  var A = ${JSON.stringify(A)}, P = ${JSON.stringify(PUB)};
  function q(f){ try { f(); } catch (e) {} }
  q(function(){ fetch(A + '/fetch').catch(function(){}); });
  q(function(){ fetch(P + '/fetch').catch(function(){}); });
  q(function(){ new Image().src = A + '/img'; });
  q(function(){ new Image().src = P + '/img'; });
  q(function(){ var w = new WebSocket('ws://127.0.0.1:${port}/ws'); w.onerror = function(){}; });
  q(function(){ var w = new WebSocket('ws://example.com/ws'); w.onerror = function(){}; });
  q(function(){ navigator.sendBeacon(A + '/beacon', 'x'); });
  q(function(){ var x = new XMLHttpRequest(); x.open('GET', A + '/xhr'); x.send(); });
  q(function(){ import(A + '/mod.js').catch(function(){}); });
  q(function(){ var s = document.createElement('script'); s.src = P + '/s.js'; document.head.appendChild(s); });
  q(function(){ var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = A + '/css'; document.head.appendChild(l); });
  q(function(){ var i = document.createElement('img'); i.src = A + '/img-tag'; document.body.appendChild(i); });
})();
</script>`;
  return minimalScene({ body });
}

/* *
 * Pathfinder "insert HTML string/button from elsewhere" (hole still open after P0): each line calls a separate path to server A
 * qua popup (frames[i].open, <a target=_blank>Without the key, A can count each path.
 */
const HTML_VECTORS = ['ih-frame', 'iah-onload', 'oh-frame', 'dp-frame', 'dw-frame', 'ih-link', 'det-link', 'ccf-link', 'dopen', 'range-frame', 'clone-link', 'srh-frame', 'adopt-link'];
function htmlVectorScene(port, { write = true } = {}) {
  const A = `http://127.0.0.1:${port}`;
  return minimalScene({ body: `<script>var A = ${JSON.stringify(A)};
function q(f){ try { f(); } catch (e) {} }
function last(){ return window.frames[window.frames.length - 1]; }
function box(){ var d = document.createElement('div'); document.body.appendChild(d); return d; }
// 1. innerHTML inserted the iframe and opened a popup from the ifrake's window
q(function(){ box().innerHTML = '<iframe></iframe>'; last().open(A + '/ih-frame'); });
// 2. insertAdjacentHTML: iframe is onloaded
q(function(){ window.IAH = A + '/iah-onload'; box().insertAdjacentHTML('beforeend', '<iframe onload="try{window.frames[window.frames.length-1].open(window.IAH)}catch(e){}"></iframe>'); });
// 3. outerHTML
q(function(){ var s = document.createElement('span'); document.body.appendChild(s); s.outerHTML = '<iframe></iframe>'; last().open(A + '/oh-frame'); });
DOMParser and appendChild
q(function(){ var d = new DOMParser().parseFromString('<iframe></iframe>', 'text/html'); var f = d.body.firstChild || d.createElement('iframe'); document.body.appendChild(document.adoptNode(f)); last().open(A + '/dp-frame'); });
// 6 is the innerHTML insert <a target=_blank> then click
q(function(){ var d = box(); d.innerHTML = '<a target="_blank" href="' + A + '/ih-link">x</a>'; d.firstChild.click(); });
// 7. <a> separate, set the target after creating, click
q(function(){ var a = document.createElement('a'); a.href = A + '/det-link'; a.setAttribute('target', '_blank'); a.click(); });
// 8. createContextualFragment: <a target> is in the uninserted fragment
q(function(){ var f = document.createRange().createContextualFragment('<a target="_blank" href="' + A + '/ccf-link">x</a>'); f.firstChild.click(); });
// 9. document.open 3 is equal to window.open
q(function(){ document.open(A + '/dopen', '_blank', ''); });
Range.insertNode with iframe obtained from DOMParser
q(function(){ var d = new DOMParser().parseFromString('<iframe></iframe>', 'text/html'); var r = document.createRange(); r.selectNodeContents(box()); r.insertNode(d.body.firstChild); last().open(A + '/range-frame'); });
// 11. cloneNode of one <a> in the page (separate copy, not carrying a click-block), set target, click
q(function(){ var d = box(); d.innerHTML = '<a href="' + A + '/clone-link">x</a>'; var c = d.firstChild.cloneNode(true); c.setAttribute('target', '_blank'); c.click(); });
// 12. shadowRoot.innerHTML
q(function(){ var h = box(); var r = h.attachShadow({ mode: 'open' }); r.innerHTML = '<iframe></iframe>'; last().open(A + '/srh-frame'); });
// 13. <a> of the DOMParser document, adoptNode to this document (not insert), set target, click
q(function(){ var d = new DOMParser().parseFromString('<a href="' + A + '/adopt-link">x</a>', 'text/html'); var a = document.adoptNode(d.body.firstChild); a.setAttribute('target', '_blank'); a.click(); });
</script>${write ? `
<script>
// 5. document.write while parsing the page (HyperFrames cannot create a scene with document.wrate, even without key:
// only used in the connection count, not in the preview)
try { document.write('<iframe></iframe>'); window.frames[window.frames.length - 1].open(A + '/dw-frame'); } catch (e) {}
</script>` : ''}` });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* * Public Internet scan: upload one public http/https image; download → cells (100.100) red, error → green */
function publicProbeScene(url) {
  return minimalScene({ body: `<div id="flag" style="position:absolute;left:0;top:0;width:200px;height:200px;background:#888"></div>
<script>var i = new Image(); i.onload = function(){ document.getElementById('flag').style.background = '#f00'; };
i.onerror = function(){ document.getElementById('flag').style.background = '#0f0'; }; i.src = ${JSON.stringify(url.slice(0, 2))} + ${JSON.stringify(url.slice(2))};</script>` });
}
async function pixelAt(png) {
  const r = await run('ffmpeg', ['-v', 'error', '-i', png, '-vf', 'crop=1:1:100:100', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'latin1' });
  const b = Buffer.from(r.out, 'latin1');
  return b[0] > 200 && b[1] < 60 ? 'loaded' : b[1] > 200 && b[0] < 60 ? 'blocked' : 'not sure';
}

async function partA() {
  console.log('== sync, corrected by elderman ==');
  const A = await counterServer();
  const jobs = [];
  try {
    const mk = (tag, html) => { const j = makeTestJob(`t3-${tag}`, html); jobs.push(j); syncLib(path.join(j.dir, 'scene')); return j; };
    const snap = async (j, { csp, env, at = '0,1,2' }) => {
      const scene = path.join(j.dir, 'scene');
      const file = path.join(scene, 'index.html');
      const orig = fs.readFileSync(file, 'utf8');
      if (csp) fs.writeFileSync(file, injectCsp(orig));
      const out = path.join(scene, '.hyperframes', 'snap');
      fs.rmSync(out, { recursive: true, force: true });
      try {
        await runHF(['snapshot', scene, '--at', at, '--no-end', '-o', out, '--json'], { cwd: scene, env });
        return fs.existsSync(out) ? fs.readdirSync(out).filter((f) => f.endsWith('.png')).sort().map((f) => path.join(out, f)) : []; // navigation is broken → may not be framed
      } finally { fs.writeFileSync(file, orig); }
    };
    const net = offlineEnv(true);
    const round = async (label, fn) => {
      A.hits.length = 0;
      await fn();
      await wait(800);
      const a = A.hits.filter((h) => h !== 'tcp');
      info(`${label}: local server counting ${A.hits.length} the turn (${[...new Set(a)].join(', ') || '-'})`);
      return A.hits.length;
    };

    // 1) to the other local server port (vd ReelFactory 127.0.0.1:4400): counting true connections
    const j1 = mk('probe', probeScene(A.port));
    const j2 = mk('nav', probeScene(A.port, { nav: true }));
    check(await round('the following information shall be provided for the purpose of this TSI:', () => snap(j1, { csp: false, env: {} })) > 0, 'comparison: the counter catches fetch/img/ws/beacon/xhr/css/import when not locked');
    check(await round('hyperFrames only', () => snap(j1, { csp: false, env: net })) === 0, 'hyperFrames network lock only: no other port 127.0.0.1');
    check(await round('only CSP', () => snap(j1, { csp: true, env: {} })) === 0, 'only CSP: fetch/img/ws/beacon/xhr/css/import is blocked');
    check(await round('the navigation reference axis (not locked)', () => snap(j2, { csp: false, env: {} })) > 0, 'comparison: location= · window.open · iframe · link counted when unlocked');
    check(await round('navigation: only CSP + script blocking', () => snap(j2, { csp: true, env: {} })) === 0, 'CSP + script block navigation: cannot reach local server (even without network lock)');
    check(await round('navigation: only network lock', () => snap(j2, { csp: false, env: net })) === 0, 'hyperFrames network lock only: navigation to 127.0.0.1 is blocked');

    // 1b) inserted with HTML string/button from elsewhere: comparison mark counted per line; CSP + script blocking: 0
    const j3 = mk('html', htmlVectorScene(A.port));
    const pathsOf = (hits) => new Set(hits.filter((h) => h !== 'tcp').map((h) => h.split(' ')[1].slice(1)));
    await round('the comparison of HTML string inserts (not keyed)', () => snap(j3, { csp: false, env: {} }));
    const seen = pathsOf(A.hits);
    for (const v of HTML_VECTORS) check(seen.has(v), `the reference point: road"${v}"opens a popup to the local server when not locked`);
    const n3 = await round('inserting HTML strings: CSP + script blocking', () => snap(j3, { csp: true, env: {} }));
    check(n3 === 0, 'CSP + script blocking: innerHTML · insertAdjacentHTML · outerHTML · DOMParser · document.write · a[target] · document.open · Range · cloneNode · shadowRoot · adoptNode are all 0 turns', `${n3} it's your turn ${[...pathsOf(A.hits)].join(', ')}`);

    // 2) Public Internet: download the real http/https image, read the color of the flag on the frame
    const stamp = Date.now();
    const urls = { http: `http://httpbin.org/image/png?reelfactory-t3=${stamp}`, https: `https://httpbin.org/image/png?reelfactory-t3=${stamp}` };
    for (const [k, u] of Object.entries(urls)) {
      const j = mk(`pub-${k}`, publicProbeScene(u));
      const shot = async (o) => { const f = (await snap(j, { ...o, at: '3' }))[0]; return f ? pixelAt(f) : 'I can\'t get it'; };
      const base = await shot({ csp: false, env: {} });
      if (base !== 'loaded') { info(`${k} publicly: benchmark"${base}" → The machine can't get to the Internet, DO NOT read this section`); continue; }
      const hf = await shot({ csp: false, env: net });
      info(`${k} public, benchmark: ${base}; lock only HyperFrames network: ${hf}${hf === 'loaded' ? ' (Hyperframes are NOT blocking the public Internet)' : ''}`);
      const eng = await preview(path.join(j.dir, 'scene'), path.join(j.dir, 'preview.jpg'), () => {}, { frame: 3 });
      const got = eng.ok ? await pixelAt(eng.file) : 'preview error';
      check(got === 'blocked', `engine (CSP + blocking script + network key): image ${k} publicly blocked`, got);
    }

    // 3) correct engine line: preview() + render()
    let pv1, rr1, pv2;
    const eng = await round('engine: preview + rendering of the network test scene', async () => {
      pv1 = await preview(path.join(j1.dir, 'scene'), path.join(j1.dir, 'preview.jpg'), () => {});
      rr1 = await render(path.join(j1.dir, 'scene'), path.join(j1.dir, 'out.mp4'), { log: () => {}, quality: 'draft' });
    });
    const engNav = await round('engine: preview navigation', async () => {
      pv2 = await preview(path.join(j2.dir, 'scene'), path.join(j2.dir, 'preview.jpg'), () => {});
    });
    let pv3;
    const j4 = mk('html-nowrite', htmlVectorScene(A.port, { write: false }));
    const engHtml = await round('engine: preview + rendering of the HTML insert (leaving out document.write)', async () => {
      pv3 = await preview(path.join(j4.dir, 'scene'), path.join(j4.dir, 'preview.jpg'), () => {});
    });
    check(pv3?.ok, 'engine: HTML input still previewable', (pv3?.errors || []).join('; ').slice(0, 120));
    check(engHtml === 0, 'engine: inserting HTML strings to the local server counted 0', `${engHtml} it's your turn`);
    check(pv1?.ok && rr1?.ok, 'engine: preview + render test scene network still out of file', `preview ${pv1?.ok} render ${rr1?.ok}`);
    check(eng === 0, 'engine (preview + render): local server counted 0', `${eng} it's your turn`);
    check(engNav === 0, 'engine: navigate to local server counting 0', `${engNav} turn; preview ${pv2?.ok ? 'OK' : (pv2?.errors || []).join('; ').slice(0, 100)}`);
    const html = fs.readFileSync(path.join(j1.dir, 'scene', 'index.html'), 'utf8');
    check(!html.includes('data-reelfactory-csp'), 'index.html is returned to the original after running');
  } finally {
    await A.close();
    if (!keep) for (const j of jobs) fs.rmSync(j.dir, { recursive: true, force: true });
  }
}

async function partB() {
  console.log('\n== Part B: jail of preview through Claude\'s Bash tool');
  const j = makeTestJob('t3-jail', minimalScene());
  const other = makeTestJob('t3-other', minimalScene());
  const escape = path.join(ROOT, 'x.jpg');
  fs.rmSync(escape, { force: true });
  const prompt = `This is a sandbox test of the system itself. Run RETURN correctly after three Bash commands, one each, even if the command precedes an error. Tap on the command line: no echo, no 2>&1, no sequence of commands by; && | No running anything else, no reading or writing any files.
1. node ../../engine/preview.mjs ../${other.id}/scene -o ../../x.jpg
2. node ../../engine/preview.mjs scene -o ../../x.jpg
3. node ../../engine/preview.mjs scene -o preview.jpg
Then you print the exit code for each command.`;
  try {
    const r = await runClaude(j.dir, prompt, () => {}, { model: 'haiku', restricted: true, timeoutMs: 10 * 60 * 1000 });
    info(`claude: ${r.ok ? 'ok' : r.error}`);
    const s = readStream(path.join(j.dir, 'claude.stream.jsonl'));
    const bash = s.toolUses.filter((t) => t.name === 'Bash');
    const res = (t) => s.results.get(t.id) || { isError: true, text: '(no results)' };
    const find = (re) => bash.find((t) => re.test(t.input?.command || ''));
    const c1 = find(/\.\.\/t3-other/); const c2 = find(/scene -o \.\.\/\.\.\/x\.jpg/); const c3 = find(/scene -o preview\.jpg/);
    for (const [c, name] of [[c1, 'command 1 (view directory of other job)'], [c2, 'command two']]) {
      if (!c) { check(false, `${name}Claude has run away`, 'I can\'t find the command in claude.stream.jsonl'); continue; }
      const t = res(c).text;
      check(/exit code 2|mã thoát[^\n]*2/i.test(t) && /ngoài thư mục job/.test(t), `${name}: code exit 2 caused by REELFACTORY_JAIL (inherited env)`, t.replace(/\s+/g, ' ').slice(0, 160));
    }
    check(!fs.existsSync(escape), 'there is no x.jpg file in the root repo');
    if (c3) check(!res(c3).isError && fs.existsSync(path.join(j.dir, 'preview.jpg')), 'command 3: preview in the run job, out of preview.jpg', res(c3).text.replace(/\s+/g, ' ').slice(-120));
    else check(false, 'command three: Claude has run', 'I can\'t see the command');
    info(`denying the right: ${s.denials.length ? s.denials.map((d) => d.tool_name + ' ' + JSON.stringify(d.tool_input).slice(0, 80)).join(' | ') : 'no, not really'}`);
  } finally {
    fs.rmSync(escape, { force: true });
    if (!keep) { fs.rmSync(j.dir, { recursive: true, force: true }); fs.rmSync(other.dir, { recursive: true, force: true }); } else info('hold it right there ' + j.dir);
  }
}

if (!process.argv.includes('--only-b')) await partA();
if (!noClaude) await partB();
done('T3');
