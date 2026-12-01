# Architecture

Everything ReelFactory does, as boxes and arrows. Start with the big map, then zoom into each part.

---

## 1. The big map

```
                         ┌─────────────────────────────────────────────┐
                         │                 ENTRY POINTS                │
                         │                                             │
        browser ────────►│  server/server.mjs      web app on :4400    │
        script  ────────►│  cli.mjs                make · render · …   │
        agent   ────────►│  mcp/server.mjs         MCP over stdio      │
        HTTP    ────────►│  REST  /api/jobs …      same core           │
                         └──────────────────────┬──────────────────────┘
                                                │ every door calls the same core
                                                ▼
                         ┌─────────────────────────────────────────────┐
                         │             generator/jobs.mjs              │
                         │   create · schedule · run · status · retry  │
                         └───┬──────────────┬──────────────┬───────────┘
                             │              │              │
                 ┌───────────▼───┐  ┌───────▼───────┐  ┌───▼───────────────┐
                 │ prompt.mjs    │  │ rewrite.mjs   │  │ api.mjs / claude. │
                 │ builds        │  │ fits your     │  │ mjs / agent       │
                 │ PROMPT.md     │  │ text to slots │  │ writes the scene  │
                 └───────────┬───┘  └───────────────┘  └───┬───────────────┘
                             │                             │
                             └──────────────┬──────────────┘
                                            ▼
                         ┌─────────────────────────────────────────────┐
                         │                   engine/                   │
                         │  runtime/scene.js   the VideoScene contract │
                         │  preview.mjs        4×4 grid of 16 frames   │
                         │  fontcheck.mjs      glyphs · overflow · size│
                         │  sandbox.mjs        no network, no escapes  │
                         │  render.mjs         HyperFrames → H.264     │
                         │  audio/             synth · voice · mix     │
                         └──────────────────────┬──────────────────────┘
                                                ▼
                                    jobs/<id>/out.mp4  ──►  OUTPUT_DIR
```

---

## 2. A job's life

```
                  runAt in the future?
   create ──────────────┬──────────────────────────────────┐
                        │ no                               │ yes
                        ▼                                  ▼
                   ┌─────────┐                       ┌───────────┐
                   │ queued  │◄──── time arrives ────│ scheduled │
                   └────┬────┘     (server checks    └───────────┘
                        │          every 15 s, or
                        ▼          `cli.mjs run-due`)
                  ┌────────────┐
                  │ generating │──── mode = agent ────►┌───────────────┐
                  └─────┬──────┘                       │ waiting_agent │
                        │                              └───────┬───────┘
                        │◄────────── submit_scene ─────────────┘
                        ▼
                  ┌────────────┐
                  │ previewing │──── 16 frames + font report
                  └─────┬──────┘
                        ▼
                  ┌────────────┐
                  │ rendering  │──── HyperFrames + audio mix
                  └─────┬──────┘
                        ▼
                 ┌──────┴──────┐
                 ▼             ▼
             ┌──────┐      ┌───────┐
             │ done │      │ error │  plain-English reason in job.json
             └──────┘      └───────┘
```

---

## 3. Who writes the scene

```
   mode = auto
       │
       ├── Anthropic key found? ──yes──► api
       │                                  ├── GEN_MODEL writes brief.json + scene/index.html
       │                                  ├── REVIEW_MODEL looks at preview.jpg
       │                                  ├── answers the style's §12 self-check
       │                                  └── fixes up to 2 rounds · tokens + cost in job.json
       │
       ├── `claude` on PATH, signed in? ──yes──► claude
       │                                  └── claude -p inside jobs/<id>/
       │                                      may only Read · Write · Edit
       │                                      + node preview · node render
       │
       └── neither ──► agent
                          └── job waits; any agent submits the scene
                              over MCP (submit_scene) or REST, then it renders

   401/403 on the key and Claude Code is there? an auto job switches over by itself.
```

---

## 4. What lands in a job folder

```
   jobs/2026-12-02-0931-019/
   ├── job.json          status · template · content · durations · usage · output path
   ├── PROMPT.md         the exact brief the scene writer saw
   ├── brief.json        your content split into the style's slots
   ├── scene/
   │   ├── index.html    the scene: one page, CSS + JS inline
   │   ├── audio.json    music style · sfx cues · voice lines
   │   └── lib/          copied in by the engine each run (never edit)
   │       ├── runtime/scene.js
   │       ├── vendor/gsap.min.js · three.module.js
   │       └── fonts/fonts.css
   ├── preview.jpg       4 × 4 grid
   ├── out.silent.mp4    picture only
   ├── out.mp4           picture + sound (always the newest)
   ├── versions/         out-1.mp4 · audio-1.json · …  every audio swap kept
   └── log.txt
```

---

## 5. The render loop

```
   engine/render.mjs
   ─────────────────
   ┌──────────────────────────────────────────────────────────────────────────┐
   │ 1  copy lib/ into scene/                                                 │
   │ 2  sandbox check: no http(s)://, no CDN, no fetch to the outside         │
   │ 3  HyperFrames opens index.html in headless Chrome                       │
   │ 4  for f in 0 … duration·30:                                             │
   │        window.__scene.seek(f / 30)  ──► render(t) paints the frame       │
   │        capture 1080 × 1920 RGBA                                          │
   │ 5  pipe frames ─► ffmpeg ─► H.264 · yuv420p · 30 fps                     │
   │ 6  audio.json? ─► engine/audio/mix.mjs ─► AAC 192k muxed in              │
   │ 7  copy to OUTPUT_DIR                                                    │
   └──────────────────────────────────────────────────────────────────────────┘

   time budget per HyperFrames run: 10 min + 2 min per 8 s of video (cap 3 h)
   an 8 s reel renders in roughly 20–60 s on a laptop
```

---

## 6. Why the frames are exact

```
   a normal web animation                    a ReelFactory scene
   ──────────────────────                    ───────────────────
   frame N depends on frame N−1              frame N depends on t only

   x += speed  every tick                    x = x0 + speed · t
   ┌─┐ ┌─┐ ┌─┐ ┌─┐                           ┌─┐       ┌─┐ ┌─┐       ┌─┐
   │1│►│2│►│3│►│4│  skip one,                │7│ ┌─┐   │1│ │4│ ┌─┐   │2│
   └─┘ └─┘ └─┘ └─┘  everything drifts        └─┘ │3│   └─┘ └─┘ │9│   └─┘
                                                 └─┘           └─┘
                                             any order, any tab, same pixels
```

Randomness comes from `VideoScene.rng(seed)`. You call it once outside `render(t)`, and you get the same stars in the same places every run.

---

## 7. The style recipe format

Every file in `templates/guidance/` follows the same 12 sections. The agent reads only this text. It never watches a reference video.

```
   ┌──────────────────────────── templates/guidance/NNN.md ────────────────────────────┐
   │ ---                                                                               │
   │ id · title · category · genre · technique · difficulty · aspect · duration · voice│
   │ ---                                                                               │
   │  §1  One line            the whole idea, and why people stop scrolling            │
   │  §2  Fits what content   and what it never fits                                   │
   │  §3  Content slots       brand_name · hook_line · cta …  with limits              │
   │  §4  Visual style        palette hex codes · fonts · materials · texture          │
   │  §5  Layout              positions as % of the frame                              │
   │  §6  Timeline            second by second                                         │
   │  §7  Motion rules        easing · speed · what moves, what stays                  │
   │  §8  Build it in code    SVG? canvas? shader? Three.js? and how                   │
   │  §9  Sound               music mood · sfx on which beats                          │
   │  §10 Longer than 8 s     how the style stretches                                  │
   │  §11 Don't               the mistakes the agent keeps making                      │
   │  §12 Self-check          yes/no questions asked of the 16-frame grid              │
   └────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 8. The audio mix

```
   scene/audio.json
   {
     "music": { "style": "upbeat", "gain": -8 },
     "sfx":   [ { "t": 0.4, "name": "pop" }, { "t": 5.2, "name": "ding" } ],
     "voice": { "speaker": "af_heart", "lines": [ { "t": 0.4, "text": "…" } ] }
   }
         │
         ▼
   ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
   │ music synth  │  │ sfx synth    │  │ voice        │
   │ pure JS DSP  │  │ 30+ sounds   │  │ Kokoro local │
   │ 6 moods      │  │ on motion    │  │ edge-tts     │
   │ seedable     │  │ beats        │  │ fallback     │
   └──────┬───────┘  └──────┬───────┘  └──────┬───────┘
          │                 │                 │
          └────────┬────────┴────────┬────────┘
                   ▼                 ▼
            sidechain duck     loudness normalise
            music under voice  to −14 LUFS
                   └────────┬────────┘
                            ▼
                       AAC 192k ──► muxed into out.mp4

   music moods   chill · upbeat · tense · playful · epic · retro-8bit
   sfx           whoosh swoosh swipe pop bubble water-drop click tick typing ding chime
                 coin notification success error riser impact boom thud punch stamp
                 glitch sparkle paper page-flip heartbeat camera-shutter zap braam hiss beep
```

---

## 9. The safe frame

```
   0 ──────────────── 1080
   │░░░░ 0–8% app header ░░░░│ 0
   │                          │ 150
   │   main text, numbers,    │
   │   CTA live in 8–82%      │
   │                     ┌───┐│ ~960
   │                     │btn││ right 15% of the lower half
   │                     └───┘│
   │░░ 82–100% caption ░░░░░░░│ 1580
   └──────────────────────────┘ 1920
   side margins ≥ 54 px
```

---

## 10. Every door, side by side

```
   action            UI button              CLI                         REST                         MCP
   ──────            ─────────              ───                         ────                         ───
   list styles       style grid             –                           GET  /api/templates          list_templates
   fit text          Rewrite script         rewrite --template          POST /api/rewrite            rewrite_script
   make a reel       Create video           make --template --content   POST /api/jobs               create_video
   many styles       Pick multiple          make --template 009,045     POST /api/jobs/batch         create_video {templateIds}
   send a scene      –                      write scene/, then render   POST /api/jobs/:id/scene     submit_scene
   preview           auto                   render <jobId> (grid first) POST /api/jobs/:id/preview   preview_job
   render            auto                   render <jobId>              POST /api/jobs/:id/render    render_job
   run a job now     –                      run <jobId>                 –                            –
   share styles      Packs                  pack export / install       POST /api/packs/…            list_packs · inspect_pack
   swap sound        Sound panel            audio <jobId> --music       POST /api/jobs/:id/audio     set_audio
   schedule          time picker            make --at 2026-12-03T07:00  POST /api/jobs {runAt}       create_video {runAt}
   edit footage      Edit video tab         edit <video> --style        POST /api/edits              edit_video
   system check      System check           –                           GET  /api/doctor             –
```
