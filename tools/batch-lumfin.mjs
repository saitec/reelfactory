// Run the Lumfin batch with Anthropic API (key in .env).
// - The pattern has been rendered → ignored.
// - The "coded" model (already scene) → only render (no API).
// - Template not yet → Haiku writing script (if not already) → job mode api (Haiku setting, Opus browsing 2 rounds) → render.
// Use: node tools/batch-lumfin.mjs [--budget 40] [--concurrency 3] [--only 001.002]
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { config, costOf } from '../generator/config.mjs';
import { createJob, runJob, renderJob, readJob, loadCatalog, jobDir } from '../generator/jobs.mjs';

const ROOT = config.root;
const T = path.join(ROOT, 'tests', 'lumfin');
const RES = path.join(T, 'results');
const SCR = path.join(T, 'scripts');
const STATE = path.join(T, 'batch-state.json');
fs.mkdirSync(RES, { recursive: true });
fs.mkdirSync(SCR, { recursive: true });

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const BUDGET = Number(arg('budget', 40));
const CONC = Number(arg('concurrency', 3));
const ONLY = arg('only', '') ? arg('only').split(',') : null;

const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { spentUSD: 0, jobs: {} };
const saveState = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const readRes = (id) => { try { return JSON.parse(fs.readFileSync(path.join(RES, id + '.json'), 'utf8')); } catch { return null; } };
const writeRes = (id, d) => fs.writeFileSync(path.join(RES, id + '.json'), JSON.stringify({ ...(readRes(id) || {}), ...d }, null, 1));

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 });

const LUMFIN = `Lumfin is a personal money management app for young Vietnamese: write down your daily expenses, budget, set goals, learn about money through short essays. The voice: straight, close, a little funny.`;

async function writeScript(id, guidance, category) {
  const kind = category === 'ads'
    ? 'Advertising for the Lumfin app (a feature/benefit + CTA "Free Lumfin Download"). Keep the shape of the template, change the subject to match money (land scraps, wallet, invoice, expense book...).'
    : 'A story/trick/calculation about money, ending with "Lumfin - <punchline ngắn>".';
  const msg = await client.messages.create({
    model: config.genModel(), max_tokens: 1500,
    messages: [{ role: 'user', content: `${LUMFIN}

Write a script for an eight-second video as shown below. ${kind}
The rules: Three to six sentences of Vietnamese with sufficient punctuation; in accordance with point 2 'What content does it cover'; the on-screen text is limited to the characters of each cell in section 3; the number of circles, the sensitivity, the correct calculation; it does not promise interest, it does not fabricate statistics. Just give me the script, no explanation.

Guidance for us ${id}:
${guidance.split(/\n## 4\./)[0]}` }],
  });
  const c = costOf(config.genModel(), msg.usage);
  state.spentUSD += c;
  return { text: msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(), cost: c };
}

async function doOne(t) {
  const id = t.id;
  const r = readRes(id);
  if (r?.stage === 'rendered') return;
  // already has a scene → only render
  if (r?.jobId && fs.existsSync(path.join(jobDir(r.jobId), 'scene', 'index.html'))) {
    log(id, 'rendering is available', r.jobId);
    const j = await renderJob(r.jobId);
    writeRes(id, { stage: j.status === 'done' ? 'rendered' : 'render_failed', error: j.error });
    log(id, j.status, j.error || '');
    return;
  }
  if (state.spentUSD >= BUDGET) { log(id, 'I\'m not going to touch the ceiling', BUDGET); return; }
  const guidance = fs.readFileSync(path.join(ROOT, 'templates', 'guidance', id + '.md'), 'utf8');
  const sf = path.join(SCR, id + '.txt');
  let scriptCost = 0;
  if (!fs.existsSync(sf)) {
    const s = await writeScript(id, guidance, t.category);
    fs.writeFileSync(sf, s.text);
    scriptCost = s.cost;
  }
  const job = createJob({ templateId: id, content: fs.readFileSync(sf, 'utf8'), mode: 'api', source: 'batch-lumfin' });
  state.jobs[id] = job.id; saveState();
  writeRes(id, { id, jobId: job.id, stage: 'generating' });
  log(id, 'job', job.id);
  const done = await runJob(job.id);
  const cost = (done.usage?.costUSD || 0) + scriptCost;
  state.spentUSD += done.usage?.costUSD || 0; saveState();
  writeRes(id, { stage: done.status === 'done' ? 'rendered' : 'failed', engine: 'api', costUSD: +cost.toFixed(4), error: done.error });
  log(id, done.status, `$${cost.toFixed(3)}`, `total of $${state.spentUSD.toFixed(2)}`, done.error || '');
}

const queue = loadCatalog().filter((t) => !ONLY || ONLY.includes(t.id));
log(`the lot ${queue.length} the model, the ceiling${BUDGET}I spent $${state.spentUSD.toFixed(2)}Run alongside ${CONC}`);
let i = 0;
await Promise.all(Array.from({ length: CONC }, async () => {
  while (i < queue.length) {
    const t = queue[i++];
    try { await doOne(t); } catch (e) { log(t.id, 'LỖI', e.message); writeRes(t.id, { id: t.id, stage: 'failed', error: e.message }); }
  }
}));
log(`Total spending is estimated at $${state.spentUSD.toFixed(2)}`);
