# ReelFactory, the detail document

[← About the readme](../readme.md)

## Running range
Running locally on a machine (running on Windows 11). Server only binds 127.0.0.1.

## Catch and run
Required: Node ≥ 22, ffmpeg/ffprobe in PATH, or Google Chrome.
```
npm install # postinstall: copy three/gsap into engine/vendor, 25 of them font OFL has Vietnamese in engine/fonts
npm start # UI + API at http://127.0.0.1:4400 (only bind 127.0.0.1)
```
`.env` at the root (optional, no commit):
| Conversion | Meaning |
|---|---|
| `ANTHROPIC_API_KEY` | turn on the mode `api` (app writes itself with Claude API) |
| `GEN_MODEL` / `REVIEW_MODEL` / `REVIEW_ROUNDS` | scripting model (default `claude-haiku-5-5`) /model view preview and edit (`claude-opus-5-5`) / number of browsing cycles (≤ 2) |
| `OUTPUT_DIR` | when you're done rendering, copy the MP4 to this folder in Google Drive for Desktop |
| `PORT`, `VIDEOAI_MODE` | port; the default mode of the web (`auto`) |
| `CLAUDE_BIN` | the path `claude` if it's not in PATH |
| `REWRITE_MODEL` / `REWRITE_ENGINE` | model for the "Rewrite Script" button in API mode (default `claude-haiku-5-5`/pressure engine `api` or `claude` (default `auto`) |
| `REELFACTORY_HF_SLOTS` | number of HyperFrames running in parallel on the machine (default 3) |
| `VIDEOAI_FONTCHECK=0` | turn off font checking during preview/render |
| Model theo job | the "Script Model" box on the UI, `model` trong `POST /api/jobs` / MCP `create_video`, CLI `--model`: `auto` (default: Opus for the 3D model/shader, Sonnet for the 2D model), `opus`, `sonnet`, `haiku`Push the system `claude` and `api` (api used instead) `GEN_MODEL`The model size is 010 (2D): Opus 1.25 USD → Sonnet 0.67 USD as API price |
| `REELFACTORY_FULL_PROMPT=1` | load AUTHORING + guidance and for 2 edits as the old version (default: subject has been cut according to the technique/font of the template, 1 editing round, compile manipulation in few turns; measured over 3 samples: cheaper ~20%) |

The following is the link to the agent (pictured): [docs/AGENT-GUIDE.md]

## The stream
```
job {templateId, content, durationS=8 (3 seconds → 10 minutes; "90" or "1:30"), aspect=9:16, mode, runAt?}
  ─ runAt in future → scheduled; server (15 seconds/times) or `node cli.mjs run-due` run when it's time
  ─ generator/prompt.mjs: PROMPT.md = content + templates/guidance/ This is the first time I've seen this<id>.md + engine/AUTHORING.md + common rules
      ─ auto : api (with key) → claude (with claude command) → manual
      ─ api : Anthropic Messages API: GEN_MODEL writes brief.json + scene; REVIEW_MODELE looks at preview.jpg (+ ref-sheet.jpg if the machine has one),
      │ contrast §12 Self-checking, correction ≤ 2 rounds. Token + cost recorded in job.json (usage)
      ├─ claude : claude -p trong jobs/<id>/, only read/write/edit + 2 node preview/render commands
      ─ manual (= agent) : stop at waiting_agent; agent outside the submit_scene · write file and then render
  ─ engine/preview.mjs → preview.jpg (grid 4 x 4 frames 0.0 · 0.5 · ... · 7.5s) + check the font + catch shader error
  ─ engine/render.mjs → out.mp4 (H.264, yuv420p, 1080 x 1920, 30fps) → copied from OUTPUT_DIR
```
The status: `scheduled → queued → generating → (waiting_agent) → previewing → rendering → done | error`.

**Long video** (> 12 seconds): PROMPT tells the AI to split into multiple scenes of 6-10 seconds in sequence according to §10 of guidance, keeping elements continuous, each frame being a net function of t, `render(t)` < one second. Rendering increases exponentially (video 8 seconds ~ 20-60 seconds render → 1:30 ~ 4-11 minutes; 10 to 25 minutes). Each HyperFrames turn is limited to 10 minutes + 2 minutes for each 8 second video (3 hour limit); Claude Code writes 25 minutes of footage, videos > 1 minute plus 5 minutes per minute (90 minutes).

## Rewrite the script
The button **Rewrite the script** next to the Contents box (and `POST /api/rewrite {templateId, content, durationS}` → `{script, notes, engine, usage}`, CLI `node cli.mjs rewrite`, MCP `rewrite_script`): AI reads the §1 - §3 and §10 guidance of the pattern, rewrites content into content cells that match character limits, divides scenes by duration; keep the idea, the numbers, the brand, the CTA; I'm not making up real numbers. Content ≤ 4000 characters, maximum 90 seconds/slide, server only running one turn at a time (interval ≥ 3 seconds). The core: `generator/rewrite.mjs`.
Engine: `api` (yes `ANTHROPIC_API_KEY`, model `REWRITE_MODEL`) → `claude` (Claude Code headless `claude -p --tools ""`, no tool, no MCP, runs in a blank temporary folder) → if neither is present it says "Not yet configured AI" `auto`, the API key is rejected (401/403) which the machine with Claude Code automatically passes to `claude` and clearly stated in the results (`fallbackFrom`).

## Choose multiple patterns at once
Turn the switch **Choose from a variety of patterns** next to the filter, click on patterns (maximum 12; the selected tab has a serial number), type content once, click **Setting up video**: app creation **One job for each sample**, the same content, duration, audio, mode, model, appointment time. The "Self-selected" model is where each job selects its own pattern (3D/shader → Opus, 2D → Sonnet). The right-hand panel shows the selection bar of samples (x to omit each sample, "Omit all"). "Rewrite script" is used only when selecting a template (each with different content cells). Turn off the switch and go back to 1.
The whole lot is checked **first of all,** when creating (`validateBatch` trong `generator/jobs.mjs`): an incorrect id or no guidance does not create any jobs and specifies which id. Jobs are created in a single job queue (running one job at a time).
- REST: `POST /api/jobs/batch {templateIds:["009","045"], content, durationS, mode, model, runAt, audio}` → `201 {jobs:[...]}`; wrong → `400 {error, badIds}`.
- CLI: `node cli.mjs make --template 009,045,062 --content nd.txt [--mode manual …]` , create and run in turn, print each job (`--json` → `{jobs:[...]}`).
- MCP: `create_video` received `templateIds` (array, maximum 12) instead of `templateId`Pay up `{count, jobs:[{jobId, templateId, status, promptFile?}]}` (agent mode: read) `promptFile` of each job).

## Edit the video
The user submits the video to self-recording (speak in front of the camera), selects **editing tag**; ReelFactory self-cut pause/talk, adds subtitles in Vietnamese, zooms, reframe 9:16, music to slow down when speaking, noise, adjustment of −14 LUFS **Edit your video** in the interface, CLI, REST and MCP; word editing and rendering without re-analysis.

- Fishing (once, you can run again): `node edit/setup.mjs [--cpu]` → own venv `edit/.venv` (does not touch the Python system; it is also possible to install a new version of the software, such as Python 3.10-3.12 + ffmpeg), Python package (~670 MB), cuBLAS + cuDNN if there is NVIDIA GPU (~2 GB), MediaPipe face/person model (21 MB, SHA-256 checker), Be Vietnam Pro TTF font (except from `engine/fonts`), whisper **large-v3** (~3 GB, in `~/.cache/huggingface`The last line: `READY` / `NEED_PYTHON` / `NEED_FFMPEG` / `NEED_NETWORK` / `NEED_NPM`.
- Running away `node cli.mjs edit <video> --style sach-gon|phu-de-nay-mau|[--music nhac.mp3] [--content "added command"] [--target 45] [--draft] [--llm off] [--json]` → `edits/<id>/`.
- The type card: `edit-styles/<id>.md` So this is equal to the square `---json` (preset version: silence threshold, number of subtitles, zoom, density, sfx, music) + instructions for the LLM. Yes `sach-gon` (pause, subtitles two or three words, slight zoom), `phu-de-nay-mau` (each colored dot, zoom in 1-2 seconds per shot, sfx per shot) and `thong-tin-do-hoa` (hardware/price review: subtitles 2-4 characters at bottom 1/3rd, color self-numbering, chart graphics, slight push zoom + whoosh/pop when graphics come in, default light lofi music).
- **Choose the Right Passage** (`--target <seconds>`, 15–180; REST/MCP `target`): long source clip (5-20 minutes) → LLM read the whole transcript, select passages (first paragraphs) `hook`The end `end`, in time order, complete sentence) so that the total word ~ target (code calculation, allow 0.8-1.3 x ; wrong if LLM corrects 1 loop, still too long if code omits the middle paragraph) `removed` the reason `trim`; then cut as usual (LLM only sees the selected section).
- **Graphics class** (`graphics[]` trong EDL, `edit/graphics.mjs`; block-shaped cards `graphics` it's on now `counter`, `bar_chart` (From two to five columns) `compare` (A versus B, the current is increasing), `spec_table`, `checklist` (slowly ticking) `price_tag`/`sticker` (clap) `line_chart` (point 3-7, line drawn gradually), `title_card`Each item: `type`, `start/end` (source, map through cutouts as subtitles), `data` (scratch) `at` of each line/column/point is also the source second), `estimate`, `box` (Pixel released, facial), `face` (covering the face at this moment).
  - LLM planning to follow **the number of characters** (pictured in writing) `at`Code check: type/subject/length of the text; **all numbers on the graph must be in words** (`edit/numbers.mjs` read both "12,990,000", "8GB", "6%" and the numbers in the text "12 million nine hundred", "1 million and a half", "9 and a half"; allowing for change of thousandth/millionth/trillion), otherwise, `estimate: true` The big diagram doesn't overlap, the small one doesn't.
  - Code keeps each graphic ≥ 1.5 s out (add 0.7 s after the last letter, maximum 14 s, no overlapping of the same second-order graphic; not enough space + warning), add zoom `push` 1.06 x when the graphic is enlarged (zoom of LLM nearest to yield), sfx whoosh/pop/stamp/tick.
  - The face: `reeledit faces <edl>` returns the original frame (originally, after reframe **and** the maximum value of the measurement shall be 0,25 μm each graph takes the current frame (+28 px), selects the largest blank band above/below the surface in the safe zone and above the subtitle, shrinks ≥ 0.5 x (not just → omits + warning). `validateEdl` check: in the keep, ≥ 1.5 s, ≤ 1 large graph at a time, no overflows of safety zone, no overlapping, no overlap.
  - Drawing: same scene as the HyperFrames of the subtitle (`render(t)` purely through t `VideoScene.define`, subtitled GSAP `tl.seek(t)`), a dark glass covering the angle 38 px + 1 pressed color (`graphics.accent`), Vietnamese Pro Be + Manrope (number, `tabular-nums`The "fading" part of the glass is due to the fact that it has a very low refractive index `reeledit render` this is a video blur just below the graphics frame`--draft`It's still rendering the graphics.
  - A word that is corrected by keeping the plan; a drawing with cut letters, it is abandoned.

```
the video ─ edit/ingest.mjs : ffprobe is sufficient (rotate, VFR, HDR, start_time) + SHA-256 → proxy.mov CFR 30 fps, H.264 SDR BT.709,
                            rotated, GOP 1 s, PCM 48 kHz, same timing axis as the source (t = PTS − start_time)
      ─ reeledit analyze : whisper large-v3 in Vietnamese (GPU) + listen to the suspected place + askEditor,
                            the silence, the face (BlazeFace) → analysis.json
      Claude (Sonnet, without tool, `--tools ""`) read the numbering + type card →
                            (remove spacing, keystroke, zoom/sfx on which letter, spell correct). Code checked; wrong → LLM corrected 1 round;
                            EDL code: cutting edge (+0.22 s after the letter because whisper or tell off early, −0.10 s before the letter), silencing,
                            zoom density, sfx by zoom → edl.json (marked with edit/edl.mjs)
      ─ reeledit stills: preview.jpg (frame 16 grid, subtitles included)
      ─ reeledit render: 1 turn: Timeline (line holding, original audio connecting crossfade 20 ms) + Framing (window 9:16 to the side) + zoom
                            (+ subtitle PIL if --draft) → base.mp4; then LISTEN to the cut, compare by letter (loss/write in cut)
      ─ edit/captions-hf : main subtitle = scene HyperFrames transparent background → captions.webm (VP9 alpha)
      ─ edit/audio.mjs : original voice + user music (sidechain by voice, final fade) + sfx engine/audio/sfx.mjs → −14 LUFS, ≤ −1.5 dBTP
      ─ ffmpeg : base + subtitles + sound → out.mp4 (1080 x 1920, 30 fps, H.264 + AAC)
      - check: ffprobe size/fps, measure LUFS, qc-check (AskEditor: black frame/stand, silent, clipping, safe area ...),
                            preview-final.jpg (frame 16 of the original) → result.json
```
- **EDL** (`edit/edl.schema.json`The source of truth is in the zodiac `edit/edl.mjs`; `node edit/edl.mjs <edl.json>` to check: `version`, `source` (sha256, xoay, VFR, HDR…), `proxy`, `output`, `keep[]` (holding, second source), `removed[]` (reason + omitted word), `reframe`, `zooms[]`, `captions{style, renderer, maxWords, position, words[], highlights[]}`, `sfx[]`, `music`, `audio{crossfadeMs: 20, keepSourceAudio}`All the moulds are **seconds of the source**.
- AskEditor (MIT) code is copied into `edit/askeditor/` (only core + clean-cut/captions/qc-check); edit the write in `edit/askeditor/VENDORED.md`Python always runs with `-X utf8` (Windows cp1252 breaks the Vietnamese) `LUMEDIT_WHISPER` (default `large-v3`), `FX_DEVICE` (`auto|cuda|cpu`; the actual whisper device is recorded in the analytical step log and `checks.whisperDevice`), `REELFACTORY_ENCODER` (`auto|gpu|cpu`By default, `auto`: with NVENC, proxies, background and encryption steps `h264_nvenc`, the error will automatically return to libx264; `edit/encoder.mjs`), `REELFACTORY_CAPTION_LAYER` (`png|webm|webm-fast|mov`By default, `png`: PNG RGBA sequence, which is about 30% faster than WebM VP9), `EDIT_MODEL` (modeled Claude, by default Sonnet), `LUMEDIT_PYTHON` (Python is used to create venv).
- Synthetic test clips (when there are no real-life clips): `node edit/test/make-synth.mjs edits/_synth/synth.mp4 [--wide]` (image + clean voice of some jobs, insert a 1.6 second silence and a stupid sentence and repeat; attached) `.truth.json`).
- **The interface**: the "Edit your video" tab next to the "Sample Word": drag and drop video (≤ 2 GB), style selection, music (available compilation or file download), "own name" box (AI used to correct machine misspellings, except for these names only correct obvious nonsense), extra boxes, captions; the nine-step progress bar, video out **the list of AI words has been corrected** for the reader, word correction cells + Render button, edits, logs. Not installed `edit/setup.mjs` the tab shows the setup command.
- **REST** (`edit/http.mjs`, same anti-DNS rebinding over hosts as other routes, added blocking `Origin` it's weird for a recording command:
  `GET /api/edit-options` (setup, edit style, music) `GET /api/edits` · `POST /api/edits` multipart (`video` ≤ 2 GB, `music`?, `style`, `musicStyle`?, `content`?, `names`?, `draft`?; write straight `edits/<id>/source.*`, not stored in RAM) or JSON `{path, style, music?, content?, names?, draft?}` when you call from the phone `GET /api/edits/:id` (states, steps, %, logs, and so on) `fixes`, `revisions`, `checks`) · `POST /api/edits/:id/revise {instruction}` · `GET /api/edits/:id/manual` (hand adjustment board) `POST /api/edits/:id/manual` (JSON patch, see below) `POST /api/edits/:id/music` (multipart `music` ≤ 200 MB → `{file, name}`) · `DELETE /api/edits/:id` (completely turned off; running → 409) · file `/edits/:id/(out.mp4|out-r<n>.mp4|preview.jpg|preview-final.jpg|edl.json)`.
  Upload: must have `Content-Length`, the disk must be empty ≥ 5 x upload size (507 if not), each time 1 upload (429) is received, the multipart cache always ≤ 64 KB + 1 chunk (before separator, beginning of section, space, after end; over 400 and shut down); any error after the file has been written will delete the entire folder `edits/<id>`. Videos and music are ffprobeed as soon as they're created (no images/sounds, < 1 s, > 30 minutes → 422) before running whisper/LLM.
- **Line up**: every time an edit runs on the entire machine (switch) `edits/.edit.lock` created an exclusive `wx`, there is a pid; the key of the dead process is removed under the subkey `.edit.lock.break` I'll be right there `wx`, so two processes cannot be deleted/kept together `edits/<id>/job.json`: `queued → running → done | error`, `step/pct`Each time you read the job (UI, REST, MCP, CLI): job `queued/running` the pid is dead → self-transmitted `error` (first word) or `done` + `reviseError` (correction), with reasons.
- **Clean the dishes**: completed each turn (right or wrong) delete `proxy.mov`, `captions/lib`, `audio/` except `mix.wav`; keep the source, `edl.json`, `out*.mp4`, `base.mp4` (Line), class of characters`captions-png/`), `audio/mix.wav`, `captions/index.html`, logs and small JSON (analysis, transcription, face), manually re-edit the background/letter layer/mix when signing in `render.sig.json` fixed by rebuilding the proxy from the source (~5 s; same parameters should be correct old file, cache word/face reuse) `DELETE /api/edits/:id`, `node cli.mjs edit-rm <id>`.
- **Are you set?** (`setupStatus`): python in venv + sign `edit/.venv/.reeledit-ready.json` the default is setup, which records the entire package after importing it, with a list of files that should be saved (model whisper, face/person model, font).
- **Oral correction** (`reviseEdit`): LLM read transcript with secondary marker BEST IN + current proposal → return new proposal, `cut_output` (current base, code changes to source seconds by keeping and edging for full text) and type knob (`zoomScale`, `zoomMinGap`, `captionsMaxWords`, `musicGainDb`, `pause`, `sfxOff`The code rebuilds the EDL, rendering from the preview step `out-r<n>.mp4` (Windows file key is playing so not overwritten), the previous version remains unchanged; EDL before editing n at `versions/edl-<n>.json`; `state.json.out` = latest version. Error between time → pay `edl.json` LLM is wrong two rounds → error message, old version still.
- **Keep your hands up** (`edit/manual.mjs`, `manualEdit`): no LLM. JSON patch is tightly controlled (strange error → 400): `captions: [{start, end, text}] (create image, *word* = keystroke), highlights: bool, look: id type`, `music {source: keep|none|synth:<name>|upload:music-up-<n>.<đuôi>♪ I'm gonna get you a new one ♪`, `voice {gainDb −12…12}`, `sfx {on}`, `I'm not going to be able to do this`, `graphics {remove: [id]}`. Only the following layers are needed: subtitle/look/keyword → text + layer; music/sound/sfx → sound mix + layer (no rendering); zoom/graphics delete → background (no playback) + layer `out-r<n>.mp4` as a verbal correction, EDL comes first in `versions/edl-<n>.json`; adjusting the hand lever at `state.manual` and is kept when edited with words (the hand-subtitled line only stays when the cut part remains unchanged).
- **CLI**: `node cli.mjs edit <video> … [--names "Lumfin, …"]`, `edit-revise <id> "<words>"` (or `--file <f>`: MCP transmits the editing message over a file, not through argv), `edit-rm <id>`, `edit-show <id> [--json]`, `edit-run <id>`. **MCP**: `edit_video {path, style, music?, notes?, names?, draft?}` (playing background, returning editId), `revise_edit {editId, instruction}`, `get_edit {editId?}`.
- **Subtitles do not overlap**: the law of time groups (together at `captions-hf.mjs` and `reeledit.py`): slit connections < 0.4 s, minimum 0.25 s but never more than the start of the latter group, compressed group < 0.1 s aggregated into the latter group; `cardOverlaps` (Old error: the word 0.22 seconds is pulled up to 0.25 seconds, so "WORK" over "STOP".)
- **Subtitle rate of HyperFrames** (measured over 23.8 s, 80 groups): 1080p 61 s; `-w 10` 59 s; set to 720p and then run 51s/47s. True acceleration is as follows: shoot only moving frames (0.2 s head per group + frame change), keep still frames with ffmpeg.
- Limitations: one speaker, Vietnamese; footage with loud background music that reproduces multiple types of text; reframe from 1080p horizontal window zoom 608 x 1080 to 1080 x 1920 (more blurry).

## The gate for the agent
**MCP** (stdio): `node mcp/server.mjs` — tool `list_templates`, `get_template`, `rewrite_script`, `create_video` (`durationS` 3-600 or `"1:30"`; `templateIds` for many samples, `submit_scene`, `preview_job` (photo) `render_job`, `get_job`, `list_jobs`, `list_packs`, `inspect_pack`The model code: origin `009` or package `tac-gia.ten-goi/slug` (the package is always locked; `get_template` MCP has no package installation tool `node scripts/mcp-smoke.mjs`.

**Sample package `.reelpack`** (REST `packs/http.mjs`, the origin blocking command strange 403): `GET /api/packs`, `GET /api/packs/:id`, `POST /api/packs/inspect` (multipart `file` ≤ 12 MB, not recorded), `POST /api/packs/install {fileSha256, replace?}` (just watched, hold for 10 minutes), `DELETE /api/packs/:id`, `DELETE /api/packs/:id/items/:kind/:slug` It's a self-made model `POST /api/packs/export`He is `/pack-thumbs/<gói>/<kind>-<slug>.webp`. UI: *Import package* (preview and then Share), *My package* (see, remove, export), the My/Community tab.

**CLI**
```
node cli.mjs templates
node cli.mjs rewrite --template 009 --content nd.txt [--duration 30] [--engine auto|api|claude] [--json]
node cli.mjs make --template 009[,045,062] --content nd.txt [--duration 8|90|1:30] [--mode manual|agent|claude|api|auto] [--at 2026-11-28T07:00] [--json]
node cli.mjs render <jobId> [--quality draft|looks|delivery] [--audio voice.mp3]
node cli.mjs run-due                     # cho Windows Task Scheduler
node cli.mjs list | show <jobId>

node engine/preview.mjs <sceneDir> [-o preview.jpg] [--frame 3.5] # grid of 16 frames, or one frame 1080 x 1920
node engine/render.mjs  <sceneDir> -o out.mp4 [--audio file]
node engine/fontcheck.mjs <sceneDir> [--readonly]                  # FONT_FALLBACK / OUTSIDE / WEIGHT / DIGITS / SMALL / DONG
```
**REST** (127.0.0.1:4400): `GET /api/templates`, `GET|POST /api/jobs`, `POST /api/jobs/batch` `{templateIds[], …}`, `GET /api/jobs/:id`, `POST /api/rewrite`, `POST /api/jobs/:id/scene` `{html, brief}`, `POST /api/jobs/:id/preview`, `POST /api/jobs/:id/render`, `GET /api/config`Receiving Host only `127.0.0.1`/`localhost`.

## The directory tree
```
the following pages link to the main page of the project:
             runtime/scene.js (VideoScene + the hyperframe search bridge is included) __fontReport), vendor/ & fonts/ (sinh)
generator/ jobs.mjs (shared core), rewrite.mjs, prompt.mjs and api.mjs are also available
mcp/         server.mjs (MCP stdio)
server/server.mjs, public/ (UI 1 page, not framework)
scripts/     sync-catalog.mjs, make-thumbs.mjs, mcp-smoke.mjs, font-audit.mjs, scan-guidance-fonts.mjs, docs-shots.mjs
docs/        AGENT-GUIDE.md, img/
templates/ catalog.json (template directory), GUIDANCE-SPEC.md, guidance/ This is a list of templates for the<id>.md, thumbs/<id>.webp (image representing 360 by 640)
             ref/<id>/, private/ (your own video reference, no commit)
site/ build.mjs + src/ (introduction), dist/media (demo video, used as a sample image/video in UI if available)
tools/       fetch_refs.py, batch-lumfin.mjs
jobs/<id>/ job.json, PROMPT.md, brief.json scene/index.html preview.jpg out.mp4, log.txt (not committed) This is the first time I've seen this
cli.mjs
```

## Sample library
`templates/catalog.json` lists over 100 style templates (id, name, group faceless/ads/multi-style, category, technique, difficulty, readable or not). Each template has a file `templates/guidance/<id>.md` description **style in letters**The color scheme, the font, the materials, the framing percentage, the timeline by second, the coding, the audio, the self-test.

Repo **no video reference included**. For example, in guidance (store name, slogan, price...) is a neutral example only to understand the format of the content cell; every word in the video is taken from your content. The image in the UI's template grid is taken in order: poster video demo (`site/dist/media/<id>.webp`Yes, after the run `node site/build.mjs`) → `templates/thumbs/<id>.webp` (keyframe created by ReelFactory itself, available in the repo so that the clone still sees the image) → self-reference video frame on the machine → spontaneous SVG poster. Try videos only if the machine has its own demo or reference video.

## Adding a new pattern
Choose your own video reference: shoot it yourself, edit it yourself, or use the video you have permission to use `templates/private/refs.json` (private directory, not commit): `[{"id": "106", "file": "D:/quay/mau.mp4"}]` (or `"url"`).
2. `python tools/fetch_refs.py 106` (or `python tools/fetch_refs.py --file D:/quay/mau.mp4 106`) → `templates/ref/106/` there are video.mp4, frames/f_01..16.jpg, sheet.jpg.
3. Write `templates/guidance/106.md` that's right `templates/GUIDANCE-SPEC.md`: describe style by measurement, e.g. neutral content cells, only use fonts in AUTHORING §4 (`node scripts/scan-guidance-fonts.mjs`) and techniques that run with the engine (AUTHORING §10).
4. `node scripts/sync-catalog.mjs` → adding a sample `templates/catalog.json` (named after `title` of guidance; self-writing `blurb` Patterns appear in the UI.
Five: Try a job `agent`, so `preview.jpg` with `ref/106/sheet.jpg`, correct the guidance where the AI misunderstands.
6. Rendered, create an image representing the pattern grid: `node scripts/make-thumbs.mjs 106 <jobId>` → `templates/thumbs/106.webp` (frame 5.5 seconds; exchanged for `--at 4`, overwritten by `--force`Commit this file with guidance. `sync-catalog.mjs` list any samples that are missing.

## The sound
Additional footage `scene/audio.json` (AUTHORING §9): the engine synthesizes the sound and background music (DSP pure JS), reads the words in Vietnamese (VieNeu, edge-tts backup) or English (Kokoro, edge -tts backup), mixes −14 LUFS and pairs them into MP4 when rendering. Rendered: `node cli.mjs audio <jobId>`The file attachment is available: `render.mjs --audio file`.

Music and sound don't need anything extra (just ffmpeg). **Voice reading is optional**, need Python 3.10+:
```
pip install vieneu # Vietnamese voice running on the machine (default, ~1 GB first-time model load; weak machine reading 1 sentence takes 1-10 minutes)
pip install kokoro soundfile # English voice running on the machine (Kokoro-82M, Apache-2.0, ~330 MB first load; CPU read one sentence for a few seconds)
pip install edge-tts # backup when VieNeu/Kokoro is not available or they are faulty (need network)
```
Without VieNeu, the UI says "Voice reads: pip install vieneu", without Kokoro, it says "English accent: pip install kokoro soundfile", and use edge-tts themselves in the same language, the same gender. Kokoro doesn't need to install its own specs (packages) `espeakng-loader` included); the first run automatically loads the model from Hugging Face and packages `en_core_web_sm`The machine has an old torch< 2.6) thì giữ `transformers<4.48` (`pip install "transformers>=4.40,<4.48"`), because transformers 5 turned off the old torch and Kokoro didn't run. `REELFACTORY_PYTHON` = python path if it's not `python`.

Select the sound when creating a job: `{ audio: { music: <style>|"auto"|"none", voice: <voice name>|"auto"|"none", sfx: true|false } }` (REST `POST /api/jobs`, MCP `create_video`, CLI `make --music chill --voice "Circle" --no-sfx`). `auto` = AI selected according to §9 guidance.
Video fame built (not image rebuilt): "Sound · music change, voice read" UI in each video, REST `POST /api/jobs/:id/audio {music, voice, sfx}`, MCP `set_audio`, CLI `node cli.mjs audio <jobId> - music epic - voice "Thi Minh"`. `out.mp4` it's always the newest, oldest `versions/out-<n>.mp4` (+ `audio-<n>.json`), silent form `out.silent.mp4`. Select vowels without words → AI writes short words (api → claude, as in "Rewrite script").
**English voice** (`lang: "en"`, Kokoro): `af_heart` Heart (US, female, by default) `af_bella` Bella (US, female) `am_michael` Michael (US, nam) · `am_fenrir` Fenrir (US, nam) · `bf_emma` Emma (UK, female) `bm_george` George (UK, male)`am_puck`I'm not going to tell you `af_*` → `en-US-AvaMultilingualNeural`, `am_*` → `en-US-AndrewNeural`, `bf_*` → `en-GB-SoniaNeural`, `bm_*` → `en-GB-RyanNeural`; select straight is equal to `edge:en-US-AvaMultilingualNeural`…
Every voice in `GET /api/audio/options` yes, you are `lang: "vi"|"en"`; group UI in Vietnamese / English. `voice: "auto"` guess language from context (there are Vietnamese characters with a → vi, otherwise en); en is the AI writing the English reading, default voice `af_heart`. Select another accent language with the existing word (VND, select `am_michael`Let's get rid of the old words, let's just rewrite the actual language`12%` → twelve percent, `$4.99` → four dollars and ninety-nine cents, `$1.5M` → one point five million dollars, `2024` → twenty twenty-four, `1st`, `the 1990s`).
Choice + listen to this: `GET /api/audio/options`, `GET /api/audio/preview?style=chill`, `GET /api/audio/preview?voice=Uploaded and text=...`, `?voice=af_heart` (English sample story) (cache in `engine/audio/samples/`Listen to all the noise: `engine/audio/samples/sfx-all.wav` (repeated: `node engine/audio/samples.mjs`).
## Engine
HyperFrames (npm `hyperframes`The HyperFrames machine-wide render key is turned off and replaced with a separate queue (`REELFACTORY_HF_SLOTS`). Runtime `scene.js` registered `window.__timelines.main` for HyperFrames and output `window.__scene.seek(t)` so you can switch cameras if you need to.
