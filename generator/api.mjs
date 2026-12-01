// "api" mode: directly calls the Anthropic Messages API (SDK @anthropic-ai/sdk, anthropic-version 2026-10-21 is the SDK's default).
// 1) GEN_MODEL (default claude-haiku-5-5) writes brief.json + scene/index.html from PROMPT.md + the original grid image of the sample.
// 2) Engine preview → REVIEW_MODEL (defined claude-opus-5-5) see preview.jpg next to ref-sheet.jpg, cross section §12 Self-checking
// return "OK" or edit the HTML. Two rounds maximum.
// Key is taken from ANTHROPIC_API_KEY (key entered in app > environment variable > .env, see config.mjs). Never write the key to log/file
// Key rejected (401/403) → returns { authError: true } so that jobs.mjs passes to Claude Code if the machine has one (like rewrite.mjs).
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { config, costOf } from './config.mjs';
import { markKeyRejected } from './user-key.mjs';
import { preview } from '../engine/preview.mjs';
import { lintScene, syncLib } from '../engine/lib.mjs';

const API_NOTE = `

---
# API mode (read carefully, instead of steps 4-7 above)
The system will automatically run the preview and send the image back to the browser.
Answer ONLY two blocks of code, nothing else:
1. \`\`\`json … \`\`\` = content of brief.json
2. \`\`\`html … \`\`\` = AUTHORING file scene/index.html (self contained, by AUTHoring)
The attached image is a 4 x 4 frame grid of the original sample video (read left→right, top→bottom, duration/16 second) so you can stick to style.`;

function img(file) {
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: fs.readFileSync(file).toString('base64') } };
}
function textOf(msg) {
  return (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}
function block(text, lang) {
  const re = new RegExp('```' + lang + '\\s*\\n([\\s\\S]*?)\\n```', 'i');
  const m = text.match(re);
  if (m) return m[1];
  if (lang === 'html') { // The last block is cut · not closed
    const i = text.search(/```html\s*\n/i);
    if (i >= 0) return text.slice(text.indexOf('\n', i) + 1).replace(/```\s*$/, '');
    const d = text.indexOf('<!doctype html');
    if (d >= 0) return text.slice(d);
  }
  return null;
}

/* * The keyword error statement is easy to understand. */
export function authMessage(status, { claudeAvailable = false } = {}) {
  const what = status === 403
    ? 'Anthropic key does not have permission to use this model (error 403).'
    : 'Anthropic key is invalid or has been revoked (error 401).';
  const fix = claudeAvailable
    ? ' The machine has Claude Code: select "Who set the scene: Claude Code" and rebuild, or open "Check Machine" to paste a new key.'
    : ' Open "Check Engine" to paste a new key (obtained from console.anthropic.com), or install Claude Code to set up without the key.';
  return what + fix;
}

export async function runApi(job, dir, prompt, log, saveUsage = () => {}) {
  if (!config.hasApiKey()) return { ok: false, error: 'Open "Check Engine" to paste the key, or select Who is setting the scene: Claude Code.' };
  const apiKey = process.env.ANTHROPIC_API_KEY; // hold the key for this turn (change key between jobs without typing new key)
  const client = new Anthropic({ apiKey, maxRetries: 2 });
  const usage = { calls: [], inputTokens: 0, outputTokens: 0, costUSD: 0 };
  const record = (model, purpose, u) => {
    const c = costOf(model, u);
    usage.calls.push({ model, purpose, input_tokens: u.input_tokens, output_tokens: u.output_tokens,
      cache_read_input_tokens: u.cache_read_input_tokens || 0, cache_creation_input_tokens: u.cache_creation_input_tokens || 0, costUSD: +c.toFixed(5) });
    usage.inputTokens += (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    usage.outputTokens += u.output_tokens || 0;
    usage.costUSD = +(usage.costUSD + c).toFixed(5);
    saveUsage(usage);
    log(`api ${purpose}: ${model} in ${u.input_tokens}+${u.cache_read_input_tokens || 0}c out ${u.output_tokens} ≈ $${c.toFixed(4)} (total $${usage.costUSD.toFixed(4)})`);
  };
  const call = async (model, purpose, content, maxTokens = 64000) => {
    const msg = await client.messages.stream({
      model, max_tokens: maxTokens,
      messages: [{ role: 'user', content }],
    }).finalMessage();
    record(model, purpose, msg.usage);
    if (msg.stop_reason === 'refusal') throw new Error(`${model} refused (${msg.stop_details?.category || 'not sure'})`);
    if (msg.stop_reason === 'max_tokens') log(`api ${purpose}: touch max_tokens, the output can be cut`);
    return textOf(msg);
  };

  const refSheet = path.join(dir, 'ref-sheet.jpg');
  const hasRef = fs.existsSync(refSheet);
  const sceneDir = path.join(dir, 'scene');
  const writeScene = (html) => {
    fs.mkdirSync(sceneDir, { recursive: true });
    fs.writeFileSync(path.join(sceneDir, 'index.html'), html);
    syncLib(sceneDir);
    return lintScene(sceneDir, { restricted: !!job.restricted });
  };

  try {
    // The first habitat
    const genModel = job.model?.id || config.genModel();
    log(`api: residence level ${genModel}`);
    const genContent = [...(hasRef ? [img(refSheet)] : []), { type: 'text', text: prompt + API_NOTE }];
    let text = await call(genModel, 'the habitat', genContent);
    const brief = block(text, 'json');
    if (brief) fs.writeFileSync(path.join(dir, 'brief.json'), brief);
    let html = block(text, 'html');
    if (!html) return { ok: false, error: 'GEN_MODEL does not return blocks ```html' };
    let lint = writeScene(html);
    if (lint.errors.length) { // One correction for static
      log('api: check error → please correct: ' + lint.errors.join('; '));
      text = await call(genModel, 'fix the static error', [{ type: 'text', text: prompt + API_NOTE + '\n\n---\n# Your copy just got rejected by engine\nThe error:\n- ' + lint.errors.join('\n- ') + '\n\nOld version:\n```html\n' + html + '\n```\nReturn the brief (```json) and the corrected html fields (```html).' }]);
      html = block(text, 'html') || html;
      lint = writeScene(html);
      if (lint.errors.length) return { ok: false, error: 'the scene is still in check: ' + lint.errors.join('; ') };
    }

    // ---- 2. browse with a preview image, up to two rounds ----
    const reviewModel = config.reviewModel();
    const rounds = config.maxReviewRounds();
    for (let round = 1; round <= rounds; round++) {
      const pv = await preview(sceneDir, path.join(dir, 'preview.jpg'), log, { restricted: !!job.restricted });
      if (!pv.ok) {
        log(`API: preview of the loop error ${round}: ${pv.errors.join('; ')}`);
      }
      const content = [
        { type: 'text', text: 'PHOTO 1: preview.jpg, grid of 4 x 4 frames of the scene just created.' },
        ...(pv.ok ? [img(path.join(dir, 'preview.jpg'))] : []),
        ...(hasRef ? [{ type: 'text', text: 'PHOTO 2: ref-sheet.jpg, 4 x 4 grid of the original sample video.' }, img(refSheet)] : []),
        { type: 'text', text: prompt + `

---
# Your job now is to make money ${round}/${rounds})
The current scene (scene/index.html):
\`\`\`html
${html}
\`\`\`
${pv.ok ? '' : 'Preview is not running, error: ' + pv.errors.join('; ') + '\n'}
Compare FIG 1 to FIG 2 and guidance. Answer each of the 12 questions "Self-control" (yes/no) + control: the Vietnamese characters are full of uncut marks, the numbers are correctly brief, no framing elements, same substance as the pattern.
- If all sentences are "yes" and there is no obvious error: write a checklist and the last line is correct:
- If there's an error: write a short checklist, and then return ALL the corrected index.html in one block \`\`\`html. Keep the AUTHORING contract (VideoScene.define, ./lib, not called to network).` },
      ];
      const r = await call(reviewModel, `going around ${round}`, content);
      const fixed = block(r, 'html');
      const verdict = r.split('\n').filter((l) => /KẾT LUẬN/i.test(l)).pop() || '';
      log(`API: browse the circle ${round}: ${fixed ? 'there\'s a fix' : verdict || 'there\'s no fix'}`);
      fs.writeFileSync(path.join(dir, `review-${round}.md`), r.replace(/```html[\s\S]*?```/i, '```html\n(... html is written in scene/index.html ...)\n```'));
      if (!fixed || /KẾT LUẬN:\s*OK/i.test(r) && !fixed) break;
      const l2 = writeScene(fixed);
      if (l2.errors.length) {
        log('api: fixed, keep the old one: ' + l2.errors.join('; '));
        writeScene(html);
        break;
      }
      html = fixed;
    }
    return { ok: true, usage };
  } catch (e) {
    if (e instanceof Anthropic.APIError && (e.status === 401 || e.status === 403)) {
      markKeyRejected(apiKey, e.status);
      return { ok: false, authError: true, status: e.status, error: authMessage(e.status), usage };
    }
    const msg = e instanceof Anthropic.APIError ? `API ${e.status ?? ''} ${e.name}: ${String(e.message).slice(0, 300)}` : e.message;
    return { ok: false, error: msg, usage };
  }
}
