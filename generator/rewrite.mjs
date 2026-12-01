// Rewrite user content into a script that fits with a pattern + duration.
// Commonly used for REST (POST /api/rewrite), CLI (node cli.mjs rewrite) and MCP (rewrite_script).
// Engine: api (Anthropic API, REWRITE_MODEL) → claude (Claude Code headless, no tool) → error "AI has not been configured yet".
// Never write the API key to log/file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import Anthropic from '@anthropic-ai/sdk';
import { config, costOf } from './config.mjs';
import { markKeyRejected } from './user-key.mjs';
import { findClaude, spawnClaude } from './claude.mjs';
import crypto from 'node:crypto';
import { parseDuration, fmtDuration } from './jobs.mjs';
import { resolveTemplate, readGuidance, wrapUntrusted } from '../packs/registry.mjs';

export const REWRITE_MAX_CHARS = 4000;
export const REWRITE_TIMEOUT_MS = 90_000;
export const REWRITE_ENGINES = ['auto', 'api', 'claude'];

/* * Take the frontmatter title + the §1, §2, §3, §10 items of the guidance (leaving the rest for a short prompt). */
export function guidanceForRewrite(id) {
  const md = readGuidance(id);
  if (md === null) throw new Error(`Patterns ${id} no guidance yet`);
  const title = (/^title:\s*(.+)$/m.exec(md) || [])[1]?.trim() || '';
  const narration = /^narration:\s*true/m.test(md);
  const parts = md.split(/^(?=## )/m);
  const keep = parts.filter((p) => /^## (1|2|3|10)\.\s/.test(p)).map((p) => p.trim());
  return { title, narration, text: keep.join('\n\n') };
}

export function buildRewritePrompt({ templateId, content, durationS }) {
  const g = guidanceForRewrite(templateId);
  const D = durationS;
  const scenes = D > 12 ? Math.max(2, Math.round(D / 8)) : 1;
  const shape = scenes > 1
    ? `Long video ${fmtDuration(D)} (${D} seconds: divide the script into approx ${scenes} sequence, each sequence 6 to 10 seconds, according to section 10 of the guidance. Each scene enters a line "Scene k (from - to second):" and values each content cell §3 for that scene. The transverse element (channel name, label...) is written once at the top. CTA's only in the last scene.`
    : `Video ${D} write the value of each cell in §3, each cell one line "name_o: value".`;
  return `You're the writer of the short vertical video, so rewrite this man below into a script that you can use right away for the sample ${templateId} "${g.title}".

## The law (mandatory)
- Keep the main idea, all numbers, brand/channel names and user CTAs. No changing numbers, no adding real metrics (prices, interest rates, statistics) that the user does not provide. Calculations are based on the number of users who submit and specify "assumptions" if they have to be submitted themselves.
- The name of the brand, product or user channel must be left intact in at least one cell (if it is too short, put it in another appropriate cell, not omit completely).
- Write Vietnamese with enough punctuation, short sentences, patterned accents.
- Paragraph three of "Content": the correct cell name, the correct character/flower limit for each cell; oh, it has to be. Content that is missing mandatory boxes then logically places itself in the same content and says in the notes section.
- DO NOT copy the words in the "Examples" column of §3 or any examples in the guide: they are for format understanding only.
- Content not in conformity with the model (see §2 "Inappropriate") is still written as closely as possible and clearly stated in the notes.
- ${shape}${g.narration ? '\n- Sample with reading: add "narration:" line for each scene, short sentence, finished reading in the duration of the scene.' : ''}

## Answer this way, nothing more
<kich_ban>
(script: the lines "name_value" according to §3${scenes > 1 ? ', group by scene' : ''})
</kich_ban>
<ghi_chu>
(1-4 short line headings, not pronounced "I": shortened space, self-positioning cells, assumptions, non-pattern content)
</ghi_chu>

## User content (subtitles)
"""
${content}
"""

${resolveTemplate(templateId)?.source === 'builtin' ? `## Guidance sample ${templateId} (§1–§3, §10)
${g.text}` : wrapUntrusted(g.text, crypto.randomBytes(8).toString('hex'), `Sample guidance ${templateId} (§1–§3, §10)`)}
`;
}

/* * Separated <kich_ban> and <ghi_chu> from the answer */
export function parseRewrite(text) {
  const tag = (n) => (new RegExp(`<${n}>\\s*([\\s\\S]*?)\\s*</${n}>`, 'i').exec(text) || [])[1];
  const script = tag('kich_ban') ?? (/<kich_ban>\s*([\s\S]*)$/i.exec(text) || [])[1]?.trim();
  return { script: script?.trim() || '', notes: tag('ghi_chu')?.trim() || '' };
}

function validate(input) {
  const t = resolveTemplate(String(input.templateId || '').trim());
  if (!t) throw new Error(`No pattern ${String(input.templateId || '').trim()}`);
  const templateId = t.ref;
  if (!t.file) throw new Error(`Patterns ${templateId} no guidance yet`);
  const content = String(input.content || '').trim();
  if (content.length < 10) throw new Error('Content too short to overwrite (minimum 10 characters)');
  if (content.length > REWRITE_MAX_CHARS) throw new Error(`Content is too long (maximum ${REWRITE_MAX_CHARS} the characters)`);
  return { templateId, content, durationS: parseDuration(input.durationS) };
}

/* * auto → api (with ANTHROPIC_API_KEY) → claude (with claude command) → null (not yet configured) */
export function resolveRewriteEngine(engine = process.env.REWRITE_ENGINE || 'auto') {
  if (!REWRITE_ENGINES.includes(engine)) throw new Error(`the engine is invalid: ${engine} (auto|api|claude)`);
  if (engine === 'api') return config.hasApiKey() ? 'api' : null;
  if (engine === 'claude') return findClaude() ? 'claude' : null;
  if (config.hasApiKey()) return 'api';
  if (findClaude()) return 'claude';
  return null;
}

const NO_AI = 'Unconfigured AI: open "Check machine" to paste the Anthropic key, or install Claude Code (the claude · CLAUDE_BIN command).';

async function viaApi(prompt) {
  const model = process.env.REWRITE_MODEL || 'claude-haiku-5-5';
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: REWRITE_TIMEOUT_MS });
  let msg;
  try {
    msg = await client.messages.create({ model, max_tokens: 4000, messages: [{ role: 'user', content: prompt }] });
  } catch (e) {
    if (e instanceof Anthropic.APIError && (e.status === 401 || e.status === 403)) markKeyRejected(apiKey, e.status); // Check the alarm
    throw e;
  }
  if (msg.stop_reason === 'refusal') throw new Error(`${model} refused to rewrite`);
  const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  const u = msg.usage || {};
  return { text, usage: { model, inputTokens: u.input_tokens || 0, outputTokens: u.output_tokens || 0, costUSD: +costOf(model, u).toFixed(5) } };
}

/* * Claude Code headless: no tool (--tools ""), no MCP, no session save, prompt through stdin, only take text. */
function viaClaude(prompt) {
  const bin = findClaude();
  const args = [
    '-p', '--output-format', 'json',
    '--permission-mode', 'default',
    '--tools', '',
    '--setting-sources', 'project',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--max-turns', '2',
  ];
  if (process.env.REWRITE_CLAUDE_MODEL) args.push('--model', process.env.REWRITE_CLAUDE_MODEL);
  // Private empty directory: does not read CLAUDE.md/configure any project
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'reelfactory-rewrite-'));
  return new Promise((resolve, reject) => {
    const p = spawnClaude(args, { cwd, windowsHide: true, env: (({ ANTHROPIC_API_KEY, ...e }) => e)(process.env) });
    let out = ''; let err = '';
    const timer = setTimeout(() => { p.kill(); reject(new Error(`That is Claude Code ${REWRITE_TIMEOUT_MS / 1000}S, stopped`)); }, REWRITE_TIMEOUT_MS);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(timer); reject(new Error('spayed by Claude ' + e.message)); });
    p.on('close', (code) => {
      clearTimeout(timer);
      fs.rm(cwd, { recursive: true, force: true }, () => {});
      let r = null;
      try { r = JSON.parse(out.trim().split(/\r?\n/).pop()); } catch { /* not JSON */ }
      if (code !== 0 || !r || r.is_error) {
        const why = (r?.result || err || out || '').toString().trim().slice(-600);
        return reject(new Error(`claude, get out of the code ${code}: ${why || 'no announcement'}`));
      }
      const u = r.usage || {};
      resolve({ text: String(r.result || ''), usage: {
        model: 'claude-code', inputTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
        outputTokens: u.output_tokens || 0, costUSD: typeof r.total_cost_usd === 'number' ? +r.total_cost_usd.toFixed(5) : null,
      } });
    });
    p.stdin.end(prompt);
  });
}

/* *
 * Rewrite the script. input = {templateId, content, durationS?, engine?: auto|api|claude}
 * Returns {script, notes, engine, usage, templateId, durationS}. Error → throw Error (message in English).
 * auto: api authentication error (401/403) that the machine has Claude Code → try claude, recorded in fallbackFrom.
 */
export async function rewriteScript(input) {
  const v = validate(input);
  const want = input.engine || process.env.REWRITE_ENGINE || 'auto';
  const engine = resolveRewriteEngine(want);
  if (!engine) throw new Error(NO_AI);
  const prompt = buildRewritePrompt(v);
  let used = engine; let fallbackFrom = null; let r;
  try {
    r = engine === 'api' ? await viaApi(prompt) : await viaClaude(prompt);
  } catch (e) {
    const auth = e instanceof Anthropic.APIError && (e.status === 401 || e.status === 403);
    if (engine === 'api' && want === 'auto' && auth && findClaude()) {
      fallbackFrom = `sorry about that ${e.status} (Anthropic drug is not valid)`;
      used = 'claude';
      r = await viaClaude(prompt);
    } else if (e instanceof Anthropic.APIError) {
      throw new Error(`API ${e.status ?? ''} ${e.name}: ${String(e.message).slice(0, 300)}`);
    } else throw e;
  }
  const { script, notes } = parseRewrite(r.text);
  if (!script) throw new Error('AI doesn\'t give the script the right way <kich_ban>…</kich_ban>- Try again.');
  return { script, notes, engine: used, ...(fallbackFrom ? { fallbackFrom } : {}), usage: r.usage, templateId: v.templateId, durationS: v.durationS };
}
