---
name: style-recipe
description: Turn a reference (your own footage, a frame grab, or a written look) into a new ReelFactory style recipe in the 12-section format. Use when someone wants a new reel style added to the library.
---

# Style Recipe

A style is text, never a video. The agent that writes scenes only reads this file. If the recipe is vague, every reel drifts toward an average look. If it is exact, the style holds.

```
   reference ─► 16 frames ─► measure ─► write 12 sections ─► test job ─► compare grids ─► fix recipe
```

## Use only what you have the right to use

Your own footage, your own edits, or work you have permission for. Borrow structure: pacing, beats, shot types, a mood. Never copy someone's frames, characters, logos, voice or face.

## 1. Gather

```bash
# list your private reference in templates/private/refs.json (never committed)
python tools/fetch_refs.py 145                  # → templates/ref/145/frames/f_01..16.jpg + sheet.jpg
```

## 2. Measure, don't describe

Write numbers. Hex codes for every colour. Font family names from `engine/AUTHORING.md` §4 only. Positions as a percent of the frame. Timings in seconds. Easing names.

## 3. Write the 12 sections

```
   ---
   id: "145"
   title: Short English name
   category: faceless | ads | multi-style
   genre: what it is used for
   technique: [svg, dom, canvas, webgl-shader, threejs]
   difficulty: 1-5
   aspect: "9:16"
   duration_s: 8
   narration: true | false
   ---
   ## 1. One line           the idea, and why someone stops scrolling
   ## 2. Fits what content  and what it never fits
   ## 3. Content slots      | slot | required | limit | neutral example |
   ## 4. Visual style       palette, fonts, materials, texture
   ## 5. Layout             % positions
   ## 6. Timeline           second by second
   ## 7. Motion rules       easing, speed, what holds still
   ## 8. Build it in code   which technique and how
   ## 9. Sound              music mood, sfx on which beats
   ## 10. Longer than 8 s   how it stretches
   ## 11. Don't             the mistakes the agent will make
   ## 12. Self-check        yes/no questions for the 16-frame grid
```

Slot examples stay neutral, like `<BRAND> DENTAL`. Never put a real brand in the example.

## 4. Register and test

```bash
node scripts/scan-guidance-fonts.mjs            # fonts all allowed?
node scripts/sync-catalog.mjs                   # adds it to templates/catalog.json
node cli.mjs make --template 145 --content "a neutral test line" --mode manual
```

Write the scene with **scene-author**, preview, and put `preview.jpg` beside `templates/ref/145/sheet.jpg`. Every gap you see becomes a sentence in §7, §11 or §12.

```bash
node scripts/make-thumbs.mjs 145 <jobId>        # templates/thumbs/145.webp for the grid
```
