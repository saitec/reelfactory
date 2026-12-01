---
name: scene-author
description: Write a ReelFactory scene (scene/index.html + scene/audio.json) that renders right the first time. Use when a ReelFactory job is waiting for an agent, or when asked to hand-code a reel scene.
---

# Scene Author

A scene is one HTML page that paints any frame from a time `t`. The renderer seeks out of order, backwards and in parallel tabs. If a frame depends on the frame before it, the reel breaks.

```
   render(t)  ──►  the same pixels for the same t, every time, in any order
```

## Read first

1. `jobs/<id>/PROMPT.md`: the brief, the style recipe and the rules.
2. The style recipe `templates/guidance/NNN.md`, all 12 sections.
3. `engine/AUTHORING.md` for the full contract.

## The skeleton

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<link rel="stylesheet" href="./lib/fonts/fonts.css" />
<script src="./lib/vendor/gsap.min.js"></script>
<script src="./lib/runtime/scene.js"></script>
<style>
  html, body { margin:0; width:1080px; height:1920px; overflow:hidden; background:#000; }
  #root { position:relative; width:1080px; height:1920px; overflow:hidden; }
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="8"
     data-fps="30" data-width="1080" data-height="1920"></div>
<script>
  const r = VideoScene.rng(7);            // seeded, called OUTSIDE render
  const dots = Array.from({ length: 120 }, () => ({ x: r() * 1080, y: r() * 1920 }));
  VideoScene.define({
    duration: 8, fps: 30, width: 1080, height: 1920,   // must match data-* above
    setup() { /* build DOM once, synchronously */ },
    render(t) {
      const k = VideoScene.prog(t, 0.2, 0.6);          // 0 → 1 between 0.2 s and 0.8 s
      // set EVERY property you touch, from t alone
    },
  });
</script>
</body>
</html>
```

## Rules that matter most

| Do | Never |
|---|---|
| `VideoScene.rng(seed)` once, outside `render` | `Math.random()` |
| `x = x0 + v * t` | `x += v` per frame |
| `VideoScene.prog / ease / lerp / clamp` | CSS `animation` or `transition` |
| paused GSAP timeline, `tl.seek(t)` in `render` | `setTimeout`, `setInterval`, `requestAnimationFrame` loops |
| `uTime = t` for shaders | `Date.now()`, `performance.now()` |
| fonts from `lib/fonts/fonts.css` | any `http(s)://`, CDN or `fetch` |
| `canvas.width = 1080` in real pixels | sizing canvas by CSS only |
| `renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true })` | auto-playing `<video>` |

## Layout

Main text, numbers and the CTA live between 8% and 82% of the height. Side margins at least 54 px. Keep key numbers out of the right 15% in the lower half.

## Sound

Write `scene/audio.json` next to `index.html`. Put each sfx on a real motion beat from your `render(t)` constants. Use 6 to 15 sfx for 8 seconds. A `riser` starts 1.5 s before the hit. Voice only when the recipe says `narration: true` or the person asks.

```json
{
  "music": { "style": "upbeat", "gain": -8 },
  "sfx": [ { "t": 0.4, "name": "pop" }, { "t": 5.2, "name": "ding", "gain": -5 } ],
  "voice": { "speaker": "af_heart", "lines": [ { "t": 0.4, "text": "Most gyms lose you in week three." } ] }
}
```

## Check yourself

```bash
node ../../engine/preview.mjs scene -o preview.jpg             # 16-frame grid
node ../../engine/preview.mjs scene --frame 3.5 -o frame.jpg   # one frame at full size
```

Any `FONT_…` line is a bug. Then answer the recipe's §12 questions one by one.
