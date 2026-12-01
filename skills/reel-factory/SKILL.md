---
name: reel-factory
description: Make a 9:16 reel from a line of text with ReelFactory. Use when someone asks for a reel, short, faceless explainer or ad "in style NNN", or wants one piece of content rendered in several styles.
---

# Reel Factory

You turn a short brief into a finished MP4 using the ReelFactory MCP server (or its CLI). The engine renders code, never pixels from a video model. Your job is picking the style, fitting the text, writing a clean scene and checking it before the render.

```
  brief ─► pick style ─► rewrite_script ─► create_video ─► scene ─► preview_job ─► render_job ─► out.mp4
              │                 │                              │          │
              │                 └─ show the script, get a yes  │          └─ look at all 16 frames
              └─ list_templates, read the recipe               └─ follow engine/AUTHORING.md
```

## 1. Read the brief

Pull out who it is for, the one thing it should make them feel or do, the length (default 8 s) and the ratio (default 9:16). If the brief has numbers, names or a CTA, keep them word for word.

## 2. Pick the style

- Call `list_templates`. Match on `category` (faceless, ads, multi-style) and `genre`.
- Call `get_template` on your top two. Read §2 "Fits what content". If the brief sits in "never fits", drop that style.
- Offer up to three styles with a one-line reason each. Let the person choose. If they said "surprise me", pick the one whose §1 line fits best.

## 3. Fit the text

Call `rewrite_script` with the style id, the content and the duration. Show the result. A person approves the script before any scene gets written. Text is the cheapest rung.

## 4. Make the job

`create_video` with `templateId` (or `templateIds` for several styles), `content`, `durationS`, `aspect`, and `audio` (`music`, `voice`, `sfx`). Use `runAt` for a scheduled reel.

- mode `auto` lets the app write the scene itself if it has a key or Claude Code.
- mode `agent` (manual) waits for you. Then write the scene yourself with the **scene-author** skill and send it with `submit_scene`.

## 5. Check before the render

Call `preview_job`. Open the 4×4 grid. Answer every §12 self-check question of the style as yes or no. Look for:

- an empty first frame (the hook must show at t = 0)
- text outside the 8–82% band or under the right-hand buttons
- `FONT_…` lines in the report, `NaN`, `undefined`
- anything frozen between frames that should move

Fix what fails, preview again. Two rounds at most, then show the person the grid and ask.

## 6. Render and hand off

`render_job`. When it finishes, give the person the path to `out.mp4` and the grid. If they want different music or voice, use `set_audio`. That never re-renders the picture.

## Never

- publish anything. The factory stops at drafts.
- invent facts, prices or quotes that were not in the brief
- fetch from the network inside a scene. The renderer refuses it.
- reuse another job's scene for a new brief. Every reel gets a fresh scene.
