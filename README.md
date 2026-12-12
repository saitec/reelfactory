<p align="center">
  <a href="https://5aitec.com"><img src="docs/img/readme/banner.png" alt="ReelFactory: type a line, pick a style, an agent codes the scene and renders a 9:16 reel" width="100%"></a>
</p>

<p align="center">
  <a href="https://5aitec.com"><img alt="5aitec.com" src="https://img.shields.io/badge/5aitec.com-content_factory-ff4f6d?style=for-the-badge"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-a46bff?style=for-the-badge"></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-3c873a?style=for-the-badge&logo=node.js&logoColor=white">
  <img alt="MCP ready" src="https://img.shields.io/badge/MCP-ready-111?style=for-the-badge">
  <img alt="143 styles" src="https://img.shields.io/badge/styles-143-ffb020?style=for-the-badge">
</p>

```
 ██████╗ ███████╗███████╗██╗         ███████╗ █████╗  ██████╗████████╗ ██████╗ ██████╗ ██╗   ██╗
 ██╔══██╗██╔════╝██╔════╝██║         ██╔════╝██╔══██╗██╔════╝╚══██╔══╝██╔═══██╗██╔══██╗╚██╗ ██╔╝
 ██████╔╝█████╗  █████╗  ██║         █████╗  ███████║██║        ██║   ██║   ██║██████╔╝ ╚████╔╝
 ██╔══██╗██╔══╝  ██╔══╝  ██║         ██╔══╝  ██╔══██║██║        ██║   ██║   ██║██╔══██╗  ╚██╔╝
 ██║  ██║███████╗███████╗███████╗    ██║     ██║  ██║╚██████╗   ██║   ╚██████╔╝██║  ██║   ██║
 ╚═╝  ╚═╝╚══════╝╚══════╝╚══════╝    ╚═╝     ╚═╝  ╚═╝ ╚═════╝   ╚═╝    ╚═════╝ ╚═╝  ╚═╝   ╚═╝
            one line of text in ─────────►  one 9:16 reel out, in any of 143 styles
```

You type a line. You pick a style. An agent writes the whole scene as code. A headless browser films it frame by frame. Out comes a 1080×1920 MP4 with music, sound effects and a voice.

No stock footage. No drag-and-drop templates. No AI video model guessing at pixels. Every style is a written recipe, and every frame is a pure function of time. The same input gives you the same reel, every single run.

This is the engine behind my content factory. It's built from the better practices I've seen in people who push content out every single day, distilled into one repo. Everything is a remix, much like this repository.

<p align="center">
  <a href="#-quickstart-in-60-seconds"><b>Quickstart</b></a> ·
  <a href="#the-whole-thing-on-one-card"><b>How it works</b></a> ·
  <a href="#the-style-library"><b>Styles</b></a> ·
  <a href="#connect-your-agent"><b>Agents</b></a> ·
  <a href="#skills-for-claude"><b>Skills</b></a> ·
  <a href="docs/FACTORY.md"><b>The factory</b></a>
</p>

```
  ╔═══════════════════════════════════════════════════════════════════════════════════╗
  ║   QUICKSTART IN 60 SECONDS                                                        ║
  ╠═══════════════════════════════════════════════════════════════════════════════════╣
  ║                                                                                   ║
  ║   $ git clone https://github.com/saitec/reelfactory.git && cd reelfactory         ║
  ║   $ npm install                                                                   ║
  ║   $ npm start                                   ──►  http://127.0.0.1:4400        ║
  ║                                                                                   ║
  ║   [ok] node 22   [ok] ffmpeg   [ok] chrome   [ok] disk   [ok] scene writer        ║
  ║                                                                                   ║
  ║   pick a style ─► paste your card ─► glance at 16 stills ─► reel lands in drafts  ║
  ║                                                                                   ║
  ╚═══════════════════════════════════════════════════════════════════════════════════╝
```

## ⚡ Quickstart in 60 seconds

Clone, install, start. The app opens in your browser and runs a system check that tells you the exact fix for anything missing. Full install notes, including the one-file Windows setup, are in [Install](#install).

---

## The whole thing on one card

```
  ┌───────────────────────────────────────────────────────────────────────────────────────┐
  │                                  THE CONTENT FACTORY                                  │
  │                                                                                       │
  │   CARD            RECIPE            SCENE AS CODE        CHECK             REEL       │
  │  ┌──────┐        ┌────────┐        ┌────────────┐      ┌────────┐      ┌─────────┐    │
  │  │ who  │        │ style  │        │ index.html │      │ 16     │      │ out.mp4 │    │
  │  │ what │──────► │ guide  │──────► │ render(t)  │────► │ frames │────► │ 1080×   │    │
  │  │ why  │        │ #001.. │        │ SVG·Canvas │      │ 4 × 4  │      │ 1920    │    │
  │  └──────┘        │  #144  │        │ WebGL·3D   │      └───┬────┘      │ 30 fps  │    │
  │     ▲            └────────┘        └────────────┘          │           └────┬────┘    │
  │     │                                    ▲                 │ looks off?     │         │
  │     │                                    └─────────────────┘ agent fixes    │         │
  │     │                                                                       ▼         │
  │     │      music · 30+ sound effects · voice ──► mixed to −14 LUFS ──► your drafts    │
  │     └──────────────────────────── your note updates the recipe ◄──────────────┘       │
  └───────────────────────────────────────────────────────────────────────────────────────┘
```

---

## Where a person steers

The machine makes. A person chooses. Every place you steer is a gate, and each gate sits where a change is still cheap.

```
        CHEAP ◄──────────────────────── cost of a change ─────────────────────────► EXPENSIVE

   ┌──────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
   │     CARD     │     │   GATE ONE   │     │   GATE TWO   │     │  GATE THREE  │
   │              │ ──► │              │ ──► │              │ ──► │              │
   │ who · what   │     │ read the     │     │ glance at    │     │ a person     │
   │ why · format │     │ script in    │     │ 16 stills +  │     │ presses      │
   │ references   │     │ its slots    │     │ font report  │     │ publish      │
   └──────────────┘     └──────────────┘     └──────────────┘     └──────────────┘
         0 s               ~5 s to fix           ~11 s to fix        agents never post
                                                                                 
   said the same note twice? ──► it goes into the recipe ──► the next scene starts fixed
```

---

## The factory math

```
   one card a day   ×   10 styles   ×   30 days

   by hand    ███                                                         30
   factory    ██████████████████████████████████████████████████████████  300
                 └──────────────────── you choose which ones ship ─────────┘
```

---

## What using it looks like

<table>
<tr><td width="50%"><img src="docs/img/readme/ss_rf-install.png" alt="Install"><br><b>Install.</b> Three commands, then a system check that names the fix for anything missing.</td>
<td width="50%"><img src="docs/img/readme/ss_rf-claude.png" alt="Claude"><br><b>Run it from Claude.</b> Connect the MCP server and the whole line becomes a chat.</td></tr>
<tr><td><img src="docs/img/readme/ss_rf-preview.png" alt="Preview"><br><b>Check sixteen stills.</b> Fonts, safe area and the hook, before any full render.</td>
<td><img src="docs/img/readme/ss_rf-drafts.png" alt="Drafts"><br><b>Stop at drafts.</b> Reels land in a synced folder. A person presses publish.</td></tr>
<tr><td><img src="docs/img/readme/ss_rf-recipe.png" alt="Recipe"><br><b>Close the loop.</b> A note said twice becomes a rule in the recipe.</td>
<td><img src="docs/img/readme/ss_rf-repo.png" alt="Clone"><br><b>Make it yours.</b> Fork it, then teach the recipes your taste.</td></tr>
</table>

---

## What it does

|  |  |
|---|---|
| 🎬 **143 styles** | Cosmic shaders, low-poly 3D, paper cut-outs, 8-bit pixel art, risograph, terminal UIs, kintsugi, LiDAR point clouds. Each style is a text file: palette, fonts, layout, beat-by-beat timing. Never a video. |
| ✍️ **The agent writes the scene** | Claude writes a fresh scene for every piece of content. Then it looks at its own preview frames and fixes what it sees. A **Rewrite script** button fits your text into the style's slots. |
| 🔊 **Sound is built in** | 6 music moods and 30+ sound effects, all synthesised in code and synced to the motion. Voices from Kokoro, running locally, with edge-tts as a fallback. Mixed to −14 LUFS. Swap music or voice without re-rendering the picture. |
| 🧩 **Many styles at once** | Turn on **Pick multiple**, choose up to 12 styles and type your content once. You get one reel per style. Also `POST /api/jobs/batch`, `--template 009,045` and MCP `templateIds`. |
| 🤖 **Built for agents** | MCP server, CLI and REST. Claude, Codex or any agent can create a reel, submit a scene, preview, render, schedule, and drop the MP4 into a Google Drive folder. |
| ⏱️ **3 seconds to 10 minutes** | Type `90` or `1:30`. Long reels get split into scenes. Every frame is a pure function of `t`, which keeps renders exact. |
| 🔤 **Type that holds up** | 25 font families. Missing glyphs, text spilling out of frame and tiny type all get flagged before the render starts. |
| ✂️ **Edit your own footage** (beta) | Drop in a talking-head clip and pick an edit style. It transcribes with Whisper, lets Claude cut pauses and retakes, then adds word-timed captions, punch-in zooms, a 9:16 reframe that follows your face, music ducked under your voice and sound effects. Revise in plain words, like "cut the first 3 seconds". |
| 🪚 **Edits as text** (boring-tools inside) | Raw takes become `cuts.tsv`, then a frame-snapped `timeline.tsv`. Change a line, re-run, see the diff. Retakes grouped, faces tracked, eyelines matched, captions burned in one pass, brand cards timed off cut labels. Then `verify` and `check-sync` prove it: frame counts, a/v drift, lip sync per cut. |
| 📏 **A bar for every reel** | `eval` grades story, pacing, brand, craft and proof, 1 to 5. A 3 ships. The machine measures size, length, audio and loudness. A note given twice for the same style becomes a rule in that style's recipe, so the next reel starts with it fixed. |

---

## How one reel gets made

```
                                   ┌──────────────────────────────┐
   "Most people quit their         │        templates/guidance    │
    gym in week 3. The fix         │        └── 019.md            │
    is a smaller first rep."       │  brick-wall gym neon recipe  │
             │                     │  §1 one line   §7 motion     │
             │                     │  §3 slots      §8 code tips  │
             ▼                     │  §6 timeline   §12 self-check│
   ┌───────────────────┐           └──────────────┬───────────────┘
   │  generator/       │◄─────────────────────────┘
   │  prompt.mjs       │   + engine/AUTHORING.md  (scene rules)
   │  builds PROMPT.md │   + your length, ratio, music, voice
   └─────────┬─────────┘
             │
             ▼
   ┌───────────────────┐   who writes the scene?  first one that answers
   │  scene writer     │   ┌─────────────────────────────────────────────┐
   │                   │──►│ 1 api      Anthropic key in the app/.env    │
   │  jobs/<id>/scene/ │   │ 2 claude   local Claude Code, signed in      │
   │  └── index.html   │   │ 3 agent    any agent over MCP / REST        │
   │  └── audio.json   │   └─────────────────────────────────────────────┘
   └─────────┬─────────┘
             │
             ▼
   ┌───────────────────┐        ┌──────────────────────────────────────┐
   │  engine/          │        │ 0.0s  0.5s  1.0s  1.5s               │
   │  preview.mjs      │───────►│ 2.0s  2.5s  3.0s  3.5s   preview.jpg │
   │  + fontcheck.mjs  │        │ 4.0s  4.5s  5.0s  5.5s   16 frames   │
   └─────────┬─────────┘        │ 6.0s  6.5s  7.0s  7.5s               │
             │                  └──────────────────┬───────────────────┘
             │      §12 self-check fails? ◄────────┘  agent edits index.html
             ▼
   ┌───────────────────┐   headless Chrome seeks t = 0, 1/30, 2/30 …
   │  engine/          │   ─────────────────────────────────────────►
   │  render.mjs       │   │▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│▌│  240 frames
   │  (HyperFrames)    │   ─────────────────────────────────────────►
   └─────────┬─────────┘   H.264 · 1080×1920 · 30 fps
             │
             ▼
   ┌───────────────────┐   music ▁▂▃▂▁▂▃▅▃▂  (ducks under the voice)
   │  engine/audio/    │   sfx     ·  pop  ·   whoosh   ·  ding
   │  mix.mjs          │   voice   ▔▔▔▔▔▔▔   ▔▔▔▔▔▔▔▔▔
   └─────────┬─────────┘   loudness ─────────── −14 LUFS ───────────
             │
             ▼
        jobs/<id>/out.mp4  ──►  OUTPUT_DIR  (a Google Drive folder works)
```

---

## The scene contract

Every scene is one self-contained HTML page. It promises one thing: give me a time `t`, and I will paint that exact frame.

```
   ┌──────────────────────────── index.html ────────────────────────────┐
   │                                                                    │
   │   VideoScene.define({                                              │
   │     duration: 8, fps: 30, width: 1080, height: 1920,               │
   │     setup()    { build the DOM / SVG / canvas once }               │
   │     render(t)  { set EVERYTHING from t alone }   ◄── pure function │
   │   })                                                               │
   │                                                                    │
   │   allowed                        never                             │
   │   ───────                        ─────                             │
   │   SVG · Canvas · WebGL           Math.random()  → use rng(seed)    │
   │   Three.js · shaders             Date.now()     → use t            │
   │   GSAP timeline, paused          CSS animation  → can't be seeked  │
   │   VideoScene.rng(seed)           setTimeout     → can't be seeked  │
   │   VideoScene.prog/ease/lerp      any network    → render refused   │
   └────────────────────────────────────────────────────────────────────┘

          the renderer jumps around in time, out of order, in parallel tabs
          t:  3.5 ──► 0.0 ──► 7.9 ──► 1.2 ──► 3.5
                                                └── must match the first 3.5 exactly
```

---

## The 9:16 frame and its safe zones

```
   1080 px
  ┌──────────────────────────────┐ ─┐
  │ ░░░░░ app header zone ░░░░░░ │  │ 0–8%      channel name, camera icon
  ├──────────────────────────────┤ ─┤
  │                              │  │
  │   ┌──────────────────────┐   │  │
  │   │   TITLE · BIG NUMBER │   │  │ 8–82%     everything that matters
  │   │   HOOK · CTA         │   │  │           lives in this box
  │   └──────────────────────┘   │  │
  │ 54px                    ┌───┐│  │
  │ margin                  │ ♥ ││  │ right 15%, lower half:
  │                         │ 💬 ││  │ like / share buttons
  ├─────────────────────────┴───┴┤ ─┤
  │ ░░░ caption + username ░░░░░ │  │ 82–100%   app caption block
  └──────────────────────────────┘ ─┘ 1920 px
```

---

## The style library

Every style is a written recipe of about ten thousand characters. The agent writes a brand-new scene from it every time, which keeps the look and changes the film.

<p align="center"><img src="docs/img/readme/gal-posters.png" alt="Posters, cartoons and live data" width="100%"></p>
<p align="center"><img src="docs/img/readme/gal-crafts.png" alt="Old crafts, moving again" width="100%"></p>
<p align="center"><img src="docs/img/readme/gal-3d.png" alt="Glass, metal, light and toys" width="100%"></p>

```
   ┌─────────────────────────── 143 recipes ───────────────────────────┐
   │                                                                   │
   │   ads                       ████████████████████████████████ 64   │
   │   faceless explainers       ███████████████████              38   │
   │   many materials at once    ████████████                     24   │
   │   old crafts, live data     ████████▌                        17   │
   │                                                                   │
   │   built with   page layout · vector · canvas · shaders · 3D       │
   └───────────────────────────────────────────────────────────────────┘

   templates/guidance/017.md                        one recipe, twelve parts
   ┌───────────────────────────────────────────────────────────────────┐
   │ §1  one line           │ §7  motion rules                         │
   │ §2  what fits          │ §8  how to build it in code              │
   │ §3  slots + limits     │ §9  which sound on which beat            │
   │ §4  colours + fonts    │ §10 how it stretches past 8 s            │
   │ §5  layout, % of frame │ §11 don't  ◄── your repeated notes       │
   │ §6  second by second   │ §12 self-check  ◄── your taste, as tests │
   └───────────────────────────────────────────────────────────────────┘
```

The full list, with every name and category, lives in [docs/STYLES.md](docs/STYLES.md).

---

## Install

### macOS, Linux, or Windows by hand

You need **Node 22+**, **ffmpeg** and **Google Chrome**.

```bash
git clone https://github.com/saitec/reelfactory.git
cd reelfactory
npm install      # copies three/gsap and 25 font families
npm start        # opens http://127.0.0.1:4400
```

`npm start` checks GitHub for a newer version first and offers to update. The UI also shows a banner when an update lands. Skip with `REELFACTORY_SKIP_UPDATE=1`, auto-accept with `REELFACTORY_AUTO_UPDATE=1`.

Pick a style, type your content, choose length, music and voice, then hit **Create video**.

### Windows: one file, double-click

1. Download [`ReelFactory-Setup.cmd`](https://raw.githubusercontent.com/saitec/reelfactory/main/install/windows/ReelFactory-Setup.cmd) and double-click it.
2. It installs whatever is missing through `winget`: **Node 22+**, **ffmpeg**, **Google Chrome**, **Git**. Then it fetches the app into `%LOCALAPPDATA%\ReelFactory\app`, runs `npm install`, adds a shortcut, and opens it.
3. On first launch the **System check** screen opens. Paste an Anthropic key or sign in to Claude Code, then click **Make your first video**.

### Which AI writes the scenes?

```
   ┌───────────┐  no   ┌────────────┐  no   ┌──────────────────────────────┐
   │ API key?  │──────►│ Claude     │──────►│ wait for an agent            │
   │ app/.env  │       │ Code       │       │ over MCP or REST, then render│
   └─────┬─────┘       │ signed in? │       └──────────────────────────────┘
         │ yes         └─────┬──────┘
         ▼                   │ yes
      mode: api              ▼
                         mode: claude
```

The key lives in `~/.reelfactory/credentials.json`, readable only by your account. It never lands in the repo or the logs beyond its last 4 characters.

**Voice-over** is optional. Music and sound effects need nothing extra.

```bash
pip install kokoro soundfile   # voices, runs locally
pip install edge-tts           # online fallback
```

---

## Your footage, edited as text

ReelFactory now carries [boring-tools](https://github.com/brookejlacey/boring-tools) by Brooke Lacey in [`cut/`](cut), tracked through our fork at [saitec/boring-tools](https://github.com/saitec/boring-tools). It edits talking-head footage the way an agent edits code. The edit is a file. Every step reads one and writes the next.

```
 raw takes ─► vad-spans ─► speech-spans ─► take-cutlist ─► cuts.tsv
                                                              │
 face-track ─► eyeline ─► subject-bounds ─► assemble-cuts ◄───┘ ─► timeline.tsv + cut.mp4
                                                              │
 broll-screens ─► wall-graphics ─► caption-burn ─► verify ─► check-sync ─► draft
```

```bash
node cli.mjs cut doctor          # what's ready, what's missing, the fix for each
node cli.mjs cut setup           # once: venv, pinned deps, pinned models (~490 MB)
node cli.mjs cut tools           # every step you can run
node cli.mjs cut run vad-spans raw.mp4
node cli.mjs cut verify out/*.mp4
```

It's Mac-first, because Apple's media engine is fast and free. Off a Mac, pass `--x264` to `assemble-cuts` and `caption-burn`. The playbook is [`skills/footage-cut`](skills/footage-cut/SKILL.md). What changed from upstream is in [`cut/VENDORED.md`](cut/VENDORED.md).

## The bar, and how the factory learns

A factory without a bar makes average stuff faster. So every reel gets graded before it goes to a person.

```bash
node cli.mjs eval <jobId>                                   # measure + a blank sheet to score
node cli.mjs eval out.mp4 --story 4 --pacing 3 --brand 4 --proof 5 --pacing-note "hold the hook longer"
node cli.mjs note 062 "Don't open on the logo."             # log a review note against a style
node cli.mjs note 062 --promote                             # seen twice? it's a rule in 062.md now
```

```
 render ─► eval ─► ships? ── yes ─► draft ─► person
              │
              no ─► one note ─► seen twice ─► rule in the recipe ─► next reel starts fixed
```

The rubric lives in [`evals/rubric.md`](evals/rubric.md). The why, with credit to Riley Brown, Hiten Shah and Kyle Salazar, is in [`docs/CONTENT-FACTORY.md`](docs/CONTENT-FACTORY.md).

---

## Connect your agent

```jsonc
// claude_desktop_config.json, .mcp.json, or any MCP client config
{
  "mcpServers": {
    "reelfactory": { "command": "node", "args": ["/path/to/reelfactory/mcp/server.mjs"] }
  }
}
```

```
   your agent                         reelfactory MCP                     disk
   ──────────                         ───────────────                     ────
   list_templates  ─────────────────► 143 styles + slots
   rewrite_script  ─────────────────► your text fitted to the style
   create_video    ─────────────────► job queued ───────────────────────► jobs/<id>/
   submit_scene    ─────────────────► index.html + audio.json saved
   preview_job     ─────────────────► 16-frame grid ◄── agent looks, fixes
   render_job      ─────────────────► out.mp4 ─────────────────────────► OUTPUT_DIR
   set_audio       ─────────────────► new music / voice, no re-render
   get_job · list_jobs · list_voices · list_packs · inspect_pack
   edit_video · revise_edit · get_edit       (your own footage)
   cut_doctor · cut_tool                     (footage as text, boring-tools)
   eval_reel · log_note                      (the bar, and notes into rules)
```

Then just talk to it: *"Every morning at 7, take the top story, make a 30-second reel in style 009 and put it in my Drive."*

```bash
node cli.mjs make --template 009 --content script.txt --duration 30 --at 2026-12-03T07:00
node cli.mjs make --template 009,045,094 --content script.txt          # one reel per style
node cli.mjs make --template 009 --content script.txt --ratio 16:9     # 9:16 · 16:9 · 4:3 · 3:4
```

---

## Skills for Claude

The [`skills/`](skills) folder holds drop-in skill files. Copy any folder into `~/.claude/skills/` and Claude learns the move.

```
   skills/
   ├── reel-factory/          make a reel end to end: card → style → scene → render
   ├── scene-author/          write a scene that follows the contract, first try
   ├── style-recipe/          turn a reference into a new 12-section style recipe
   ├── factory-loop/          run a card through every gate and stop at drafts
   ├── footage-cut/           edit raw takes as text with boring-tools, verified
   └── edit-evals/            grade every reel, turn repeated notes into rules
```

---

## Map of the repo

```
   reelfactory/
   ├── cli.mjs                  make · rewrite · render · audio · edit · cut · eval · note · list
   ├── server/                  web app on :4400, REST API, system check, logs
   ├── mcp/server.mjs           MCP tools for agents
   ├── generator/               prompt builder, scene writers (api · claude · agent), job queue
   ├── engine/                  scene runtime, preview grid, font check, renderer, audio mixer
   │   └── AUTHORING.md         the rules every scene follows
   ├── templates/
   │   ├── catalog.json         143 styles: name, category, technique, difficulty
   │   ├── guidance/NNN.md      one 12-section recipe per style
   │   ├── thumbs/NNN.webp      one still per style
   │   └── GUIDANCE-SPEC.md     how to write a new recipe
   ├── edit/                    edit-your-footage pipeline (beta)
   ├── cut/                     footage as text: cut.mjs bridge + boring-tools (MIT, vendored)
   ├── evals/                   the bar: rubric, eval_reel, the note ledger
   ├── packs/                   share and install style packs
   ├── skills/                  Claude skill files
   └── docs/                    FACTORY · ARCHITECTURE · STYLES · DETAILS · AGENT-GUIDE
```

---

## Docs

| | |
|---|---|
| [docs/FACTORY.md](docs/FACTORY.md) | The content factory, gate by gate, drawn in ASCII |
| [docs/CONTENT-FACTORY.md](docs/CONTENT-FACTORY.md) | Why edits are text, why every reel gets graded, how notes become rules, why references beat paragraphs |
| [evals/rubric.md](evals/rubric.md) | The bar: story, pacing, brand, craft, proof |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Every module, the job lifecycle, the render loop and the audio mix |
| [docs/STYLES.md](docs/STYLES.md) | All 143 styles with their category and technique |
| [docs/DETAILS.md](docs/DETAILS.md) | `.env` options, the full CLI/REST/MCP reference, folder layout, adding a style |
| [docs/AGENT-GUIDE.md](docs/AGENT-GUIDE.md) | Connecting Claude and Codex, scheduling, Google Drive export |
| [engine/AUTHORING.md](engine/AUTHORING.md) | Scene rules for the agent, or for you |
| [templates/GUIDANCE-SPEC.md](templates/GUIDANCE-SPEC.md) | The 12-section format for describing a style |

---

## License

[MIT](LICENSE). Rendering by [HyperFrames](https://www.npmjs.com/package/hyperframes) (Apache-2.0). Fonts under OFL. Voices by [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0). Third-party licenses live in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="center"><sub><a href="https://5aitec.com">5aitec.com</a></sub></p>
