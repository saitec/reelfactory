// Build prompt for the AI environment: template guidance + AUTHORING + user content.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectLang, voiceLang, DEFAULT_VOICE_EN } from '../engine/audio/voice.mjs';
import { isCloneVoice } from '../engine/audio/voice-store.mjs';
import crypto from 'node:crypto';
import { readGuidance, wrapUntrusted } from '../packs/registry.mjs';
import { normRatio, dimsOf, safeArea } from '../engine/ratio.mjs';

/* *
 * Frame rules when job is NOT 9:16: guidance (143 samples) and AUTHORING write for 1080 x 1920 vertical frames, without editing each file,
 * instead a general set of rules: change the frame size, change the width, type in short edges, safe zones, how to rearrange the layout.
 */
export function ratioRule(aspect) {
  const r = normRatio(aspect);
  if (r === '9:16') return '';
  const { width: W, height: H } = dimsOf(r);
  const sa = safeArea(r);
  const L = Math.round(sa.x0 * W); const T = Math.round(sa.y0 * H); const B = Math.round((1 - sa.y1) * H);
  const land = W > H;
  const layout = land ? `- **Rearrange the layout for the horizontal frame** (guidance aligns everything vertically; this frame is low ${H}px and width ${W}px):
  - Vertical overlapping blocks (top title → shape/object in the middle → number/letter below) **columns**: subject/figure illustration on one side (~45-55% horizontal), letter + number on the other, middle guard in vertical direction. Or: heading running horizontally at the top, below divided into 2 columns.
  - Lists/tags/steps arranged along multiple lines → grid 2-3 columns or 1 horizontal; maximum 3-4 lines per column.
  - Column/line/line progression graph: spread horizontally, ≤ 55% frame height; the pixel size is not less than 28px.
  - Round/square subjects (clock, circle, ground pig, 3D model): keep the scale right, NOT stretch horizontally; maximum edge ≤ 70% of frame height ${W}/${H}\`, renderer.setSize(${W}, ${H}); the camera is set so that the subject remains fully in a low frame.
  - Vertical sliding motion (roll, drop) → retraction of the path to new height; can be changed to horizontal slide if sample compound.` : `- **Lower frame 9:16** (${H}px instead of 1920): keep the vertical composition of guidance but compress the space, all x axes${(H / 1920).toFixed(2)}; high block (chart, list) capture the previous buffer space, insufficient block capture ≤ 15%; DO NOT write below minimum, reduce sub-line if cramped.`;
  return `
## Khung ${r} = ${W}×${H} (guidance + AUTHORING writes for 1080 x 1920 vertical frame, apply the lower rule, this rule wins)
- **Frame size**: all over the place 1080 x 1920\`<meta viewport>\`, html/body/#root, \`data-width\`/\`data-height\`, \`VideoScene.define({ width, height })\`, the width/height property of canvas, WebGL renderer) → **${W}×${H}**Engine rejects scene if #root is wrong size.
- **The px-degree approximation** in the calculation guidance on a 1080 wide x 1920 high frame: horizontal position x${(W / 1080).toFixed(3)}, the vertical position of x${(H / 1920).toFixed(3)}; with the undistorted element (letter, circle, image, subject) just shifting the focus, keeping the size.
- **Lettering on the short side**The short edge is still ${Math.min(W, H)}px should be the px size of guidance; only when the block is not in place, not less than 28px (main font ≥ 40px, number/main title ≥ 72px). Long lines down or shortened to fit the safe zone.
- **The safe zone**: letters and main elements in left/right margins ≥ ${L}px, above ≥ ${T}px, below ≥ ${B}the background, the full-blooded sequence must cover everything ${W}×${H} (note the number of grid/particle/vertical cells in both W and H, leaving no blank edges).
${layout}
- \`ref-sheet.jpg\` (if any) is a vertical frame: only material, color, font, rhythm; DO NOT copy its vertical structure.
- **More self-control** (preview.jpg is a grid of 4 by 4 frames ${W}×${H}): no edge-cut or frame-overlapping letters, no overlapping elements, no large (>40% frame) spaces extended, subject not distorted.
`;
}

const fmt = (s) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/* * Optional user-selected audio (job.audio = {music, voice, sfx}) → additional rules for audio.json */
function audioRule(a, content = '') {
  if (!a || typeof a !== 'object') return '';
  const r = [];
  // language of reading: specific voice → according to voice; "auto" → guess from content (with Vietnamese sign → vi, otherwise en)
  const lang = a.voice && a.voice !== 'auto' && a.voice !== 'none' ? voiceLang(a.voice) : detectLang(content);
  if (a.music === 'none') r.push('No music `"music": null`');
  else if (a.music && a.music !== 'auto') r.push(`the background music is the right style:${a.music}"\``);
  if (a.sfx === false) r.push('- What\'s going on? `"sfx": []`');
  if (a.voice === 'none') r.push('No, it says: `"voice": null` (including the narrative pattern)');
  else if (a.voice && a.voice !== 'auto') r.push(`The reading (even the non-narration model), \`"speaker": "${a.voice}"\`: 1-3 short sentences of on-screen content, the last sentence mentioning your brand name/CTA if available`);
  if (isCloneVoice(a.voice)) r.push('reading written text in VIETNAMESE (human voice of the user reads only Vietnamese), even if the content is in English');
  else if (a.voice !== 'none' && lang === 'en') r.push(`reading (if any) written in TENSE, ~2.7 words/second${a.voice === 'auto' || !a.voice ? `, \`"speaker": "${DEFAULT_VOICE_EN}"\`` : ''}`);
  return r.length ? `  - The user has selected the sound: ${r.join('; ')}.
` : '';
}

// ---- short for token: keep only the relevant part of the template in construction ----
// Turn off with REELFACTORY_FULL_PROMPT=1 (fill in the AUTHORING + guidance as before).
const THREE_ONLY = ['10.1', '10.2', '10.3', '10.4', '10.7', '10.9', '10.10', '10.11'];

/* * Separate markdown by heading ##/### → [{ head, body }] (the first heading is preceded by head = ''). */
function sections(md) {
  const out = [];
  let cur = { head: '', body: '' };
  for (const line of md.split(/\r?\n/)) {
    if (/^#{2,3} /.test(line)) { out.push(cur); cur = { head: line, body: '' }; } else cur.body += line + '\n';
  }
  out.push(cur);
  return out;
}
const join = (secs) => secs.map((s) => (s.head ? s.head + '\n' : '') + s.body).join('').replace(/\n{3,}/g, '\n\n');

export function techniquesOf(guidance) {
  const m = guidance.match(/^technique:\s*\[?([^\]\n]*)\]?/m);
  return m ? m[1].split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean) : [];
}

/* * "Guidance calls X → uses Y": keep only the line that this font guidance refers to. */
function slimFontMap(body, guidance) {
  const g = guidance.toLowerCase();
  const lines = body.split('\n');
  const kept = lines.filter((l) => {
    if (!/^\|/.test(l) || /^\|\s*(Guidance ghi|---)/.test(l)) return true;
    const names = l.split('|')[1].split(',').map((s) => s.replace(/\(.*?\)/g, '').trim().toLowerCase()).filter(Boolean);
    return names.some((n) => g.includes(n));
  });
  return kept.filter((l) => /^\|/.test(l)).length > 2 ? kept.join('\n') : body;
}

export function slimAuthoring(authoring, guidance) {
  const tech = techniquesOf(guidance);
  const gl = tech.some((t) => /three|webgl|shader/i.test(t));
  return join(sections(authoring).filter((s) => {
    if (/^## 7\. The process/.test(s.head)) return false; // same steps as the task list in this prompt
    const sub = s.head.match(/^### (10\.\d+)/);
    if (sub && THREE_ONLY.includes(sub[1]) && !gl) return false;
    return true;
  }).map((s) => (/^### Guidance calls X/.test(s.head) ? { ...s, body: slimFontMap(s.body, guidance) } : s)));
}

export function slimGuidance(guidance, D) {
  return join(sections(guidance).filter((s) => {
    if (/^## 2\. Fits the content/.test(s.head)) return false; // only used when selecting patterns
    if (/^## 10\. /.test(s.head) && D <= 8) return false; // only if the video is longer than 8 seconds
    return true;
  }));
}

export function buildPrompt(job) {
  const full = process.env.REELFACTORY_FULL_PROMPT === '1';
  const guidanceRaw = readGuidance(job.templateId);
  if (guidanceRaw === null) throw new Error(`Can't read the pattern guidance ${job.templateId}`);
  // L5: non-original pattern → guidance is the D LIEU of strangers, wrapped in nonce code, set BEFORE the rules of the subject
  const untrusted = !!job.templateSource && job.templateSource !== 'builtin';
  const authoringRaw = fs.readFileSync(path.join(ROOT, 'engine', 'AUTHORING.md'), 'utf8');
  const guidance = full ? guidanceRaw : slimGuidance(guidanceRaw, job.durationS);
  const authoring = full ? authoringRaw : slimAuthoring(authoringRaw, guidanceRaw);
  const D = job.durationS;
  const { width: FW, height: FH } = dimsOf(normRatio(job.aspect));
  const scaleNote = D === 8
    ? 'Duration 8 seconds: stick to the chart §6 Timeline of guidance.'
    : `Duration ${D} second (guidance written for 8 seconds): if ${D} < 8 then the slope of the curve is 6 ${D}If you ${D} > 8 then follow §10 "When content is longer than 8 seconds".`;
  const scenes = Math.max(2, Math.round(D / 8));
  const longNote = D > 12 ? `

## Long video ${D} seconds (${fmt(D)}): many connected scenes
Guidance wrote an eight-second screenplay ${D} seconds, follow section 10 "When content is longer than 8 seconds" of the guidance:
- Divide the contents into approximate ${scenes} sequences, each 6 to 10 seconds long < 5s hay > Write the scene list in\`brief.json\` school\`scenes\`: \`[{ "from": 0, "to": 8, "y": "main", "slots": {...} }, ...]\`; each scene has its own content box according to §3.
- Keep the elements throughout §10 (background, channel label, tape running...) flowing continuously through all scenes; it's just the content changes. Scenes as described in §10 (if §10 does not say scan/spin ≤ 0.5s, same sample material). CTA/closing card only at the end.
- Each frame is the RATE of t: current state by \`i = scene containing t\`, \`p = (t − from_i)/(to_i − from_i)\`; rebuild from the start in t, NOT adding deployment across frames, not dependent on the previous frame (engine seek jump).
- Efficiency: every time\`render(t)\` it's got to be < 1 second, even at the last second. No new DOM/mesh element is created in render(t) (pre-built once, only changes properties), no scale loop with t, hidden (display:none · visible=false) scene elements are not shown.
- Sound: sfx about one every 1-1.5 seconds in the correct motion pattern; background music sufficiently covers ${D} just a second.` : '';
  const guidanceBlock = untrusted
    ? `---
${wrapUntrusted(guidance, crypto.randomBytes(8).toString('hex'), `Guidance sample ${job.templateId}`)}
`
    : '';
  return `# The job: to create a video from the sample ${job.templateId} "${job.templateTitle}"

You're the AI setting up the scene${job.id}\`.
The head: \`brief.json\`, \`scene/index.html\` (${FW}×${FH}${FW !== 1080 || FH !== 1920 ? ` — khung ${job.aspect}, see "Frames" below` : ''}, ${D}s, 30fps) and \`scene/audio.json\` (Music + sound), the same pattern, user-generated content.

## User content (subtitles)
"""
${job.content}
"""

## The steps (in the right order)
1. Carefully read GUIDANCE (below) and AUTHORING (below).
2. Pull the content slots out of the user content according to §3 of the guidance. Write Vietnamese with enough characters. If you need numbers, TRUE (add formula + assumption)\`brief.json\`:
   \`{ "templateId": "${job.templateId}", "durationS": ${D}, "slots": { <slot name>: <value> }, "calc": { "formula": "...", "assumptions": "...", checks: "..." }, "notes": "where to draw/measure" }\`
   The content without the mandatory cells is placed in a logical position and written into notes.
3. Write \`scene/index.html\` according to AUTHORING (required frame, all frames are functions of t, use only ./lib, no network call) and GUIDANCE §4 - §8. ${scaleNote}
4. Preview with Bash (not PowerShell): \`node ../../engine/preview.mjs scene -o preview.jpg\`
5. ${job.hasRef ? 'Open up `preview.jpg` and `ref-sheet.jpg` (Video reference, same 4x4 grid) placed side by side.' : 'Open up `preview.jpg` (this model is not accompanied by a reference photo: compare with the description of §4 - §7 of the guidance).'} Answer each question of §12 "Self-check" (yes/no) +control: sufficient Vietnamese characters without cut marks, brief matching data, no framing elements, no copy of the example words of §3 into the video.
6. Fix every "no" and go back to step 4, at most ${full ? 2 : 1} repair round(s).
No MP4 rendering, ending with 5-8 lines: self-checking results of the last round, missing spots.
${full ? '' : `
## Compress (each call to the tool costs a token: as few calls as possible)
- Everything you need is in here${job.hasRef ? ' and `ref-sheet.jpg`' : ''}.NOT ls/cat/glob/read other files (scene.js, job.json, log...).
- Ghi \`brief.json\`, \`scene/index.html\`, \`scene/audio.json\` with three write commands, send the last turn.
- Edit: add ALL the edits at once (multiple edit sends at once; write over 6 edits to rewrite the file), then preview once.
- Don't write long explanations between steps.
`}
${guidanceBlock}
## General rule (answer for all samples)
- **No copy examples**: the example column in §3 of the guide only indicates the type of box. All letters, names, numbers on the video are taken from user content; if not, they are placed by that content, without using the example letter.
- **Branded end cards**: content with a brand name/channel or CTA for which §3 of the guidance does not have parentheses → place one small line in the last ~1.5 seconds, using the correct font and color scheme of the pattern, where no blank space covers the main element, without breaking up the layout. If there is a cell available (channel_label, cta...) use that cell, no lines added.
- **Changing the subject**: the user can change the character/object of the pattern (tree → ground pig, cat → dog...). Keep the raw material, background color scheme, composition, rhythm and state of mind of the subject as a pattern. The subject's own color is exchanged for matching, but the contrast between states (e.g., healthy/shallow, full/empty) must be clear as a pattern.
- **That's technically correct**: frontmatter \`technique\` the guidance is there\`three\` or \`webgl-shader\` then it MUST be built with the real Three.js/shader WebGL (./lib/vendor/three.module.js), not down to 2D flat\`technique_note\`).
- Font: only use the font in AUTHORING §4, according to the chart there.
- **Sound (required)**: attached \`scene/audio.json\` according to AUTHORING §9, the missing file is video without sound\`music.style\` §9 "Sound" of guidance; 6-15 sfx for 8 seconds (longer video increases in scale) set \`t\` exactly the motion patterns you just wrote in\`render(t)\`; \`voice\` only if the frontmatter guidance is there\`narration: true\`The system mixes and matches itself when rendering.
${audioRule(job.audio, job.content)}${ratioRule(job.aspect)}
Only: read/write/edit files IN this job directory (relative path \`./…\`), run the preview command correctly at step 4 (the numerator points to \`scene\` no reading of files outside the job directory, no installing, no networking.${longNote}

${untrusted ? '' : `---
# Guidance sample ${job.templateId}
${guidance}

`}---
# AUTHORING
${authoring}
`;
}
