# AUTHORING, the law of writing a video

Read it all before you write `index.html` the engine opens the page, searches for each t-minute, captures a frame, pairs MP4 H.264 1080 x 1920 30fps.

## 1. Directory structure
```
<job>/scene/
  index.html ← you wrote (1 file, CSS + JS inline)
  lib/ ← engine copies itself every time preview/render, DOES NOT edit, does not create
    runtime/scene.js     (VideoScene: define, rng, ease, prog, lerp, clamp, fmtNum)
    the following is a list of the most commonly used hyperframes
    vendor/three.module.js (+ three.core.js), Three.js, loaded with ES module
    fonts/fonts.css (five font families with enough Vietnamese characters)
```
You are allowed to add your own files next to index.html (SVG image self-drawn, JSON data) `http(s)://`, CDN, Google Fonts, `fetch` the engine will refuse to render.

## 2. The required framework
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
<div id="root" data-composition-id="main" data-start="0" data-duration="8" data-fps="30" data-width="1080" data-height="1920">
  <!-- DOM / SVG / <canvas> of the scene
</div>
<script>
  VideoScene.define({
    duration: 8, fps: 30, width: 1080, height: 1920, // MUST match the data-* of the #root
    setup() { /* optional: set up DOM/image once, SET UP (not to wait) */ },
    render(t) { /* draw the entire frame at t seconds */ },
  });
</script>
</body>
</html>
```
- FPS/speed at two locations: `data-*` it's up `#root` (engine reads still) and `VideoScene.define` (Running) The two places must be the same.
- It uses Three.js: `<script type="module"> import * as THREE from './lib/vendor/three.module.js'; ... VideoScene.define({...}) </script>`. `define` calls from the module are still good.

## 3. The law of time
- **Every frame is a net function of t.** `render(t)` it has to reset everything it touches (style, text, transform, canvas) based on t alone. Search engine jumps backwards, parallels many tabs.
- It's not allowed `Math.random()` (used `const r = VideoScene.rng(42)`, create a random array once outside the rendering), `Date.now()`, `performance.now()`, `setTimeout/setInterval` to create a movement `requestAnimationFrame` it's running itself, CSS `animation`/`transition` (Not to be sought), `<video>` it's self-inflicted.
- Flow charge effect (flight particle, blur): recalculated from t (position = p0 + v/t), not summed across the frame.
- `VideoScene.rng(seed)` take an integer, give it back **a function** `r()`Every time you call, `r()` call in setup (or outside rendering) to generate fixed data:
  ```js
  const r = VideoScene.rng(1234);
  const stars = Array.from({ length: 200 }, () => ({ x: r() * 1080, y: r() * 1920, s: 1 + r() * 3, ph: r() * Math.PI * 2 }));
  // in render(t): blink is a function of t, no longer called r()
  // const a = 0.5 + 0.5 * Math.sin(t * 3 + star.ph);
  ```
  Don't call `r()` in render(t): the output will depend on the order of seek.
- The utility: `VideoScene.prog(t, start, dur)` → 0..1; `VideoScene.ease.outCubic/inOutCubic/outBack/outExpo/linear`; `VideoScene.lerp(a,b,k)`; `VideoScene.fmtNum(n, '.')` → `1.234.567`.
- GSAP: use your own timeline, but yes `paused: true` and in `render(t)` I'm calling `myTl.seek(t)`The simplest: autocompute in the rendering.
- Canvas: `clearRect` this is the top of each render `new THREE.WebGLRenderer({ canvas, antialias:true, preserveDrawingBuffer:true })`, call `renderer.render(scene, camera)` trong render(t).
- Shader: transmitted `uTime = t` it's a uniform, not a watch.

## 4. Font (full Vietnamese characters, OFL)
CH uses 25 font families below (all of which have a subset `vietnamese` really, it's in there `./lib/fonts/fonts.css`). Engine **refused to render** warning of an out-of-list font (error `Font off the list: "<name>"`), and when preview/render will print a warning `FONT_FALLBACK` / `FONT_OUTSIDE` / `FONT_WEIGHT` / `FONT_DIGITS` / `FONT_SMALL` / `FONT_DONG` if the text is in a system font, missing glyphs, boldface errors, or numbers written in script/handwriting`sans-serif`, `serif`, `monospace`) at the end, but fallback is not the main font.

| Types | font-family | weight available | used for |
|---|---|---|---|
| sans is narrow | `'Barlow Condensed'` | 500 600 700 800 | printed flower headings, narrow metrics |
| sans is narrow | `'Oswald'` | 400 500 600 700 | the Oswald/Bebas type |
| narrow poster | `'Anton'` | 400 (it's too thick, not 700/800) | poster, headline |
| sans | `'Be Vietnam Pro'` | 400 500 600 700 800 | body, subtitles |
| without geometry | `'Montserrat'` | 400–900 | it's got a bold geometric shape, black block |
| sans UI | `'Manrope'` | 400–800 | the interface of the app, Inter/DM Sans/Outfit |
| grotesk | `'Space Grotesk'` | 400 500 700 | technology, engineering |
| round | `'Nunito'` | 400 600 700 800 900 | friendly, educated |
| round | `'Baloo 2'` | 500 600 700 800 | cartoons, children, stickers |
| serif contrast | `'Playfair Display'` | 400 600 700 900, italic 400 700 | it's fancy, the sheriff's title |
| serif read | `'Lora'` | 400 600 700, italic 400 700 | quotes, excerpts |
| the classic serif | `'Cormorant Garamond'` | 400 500 600 700, italic 400 600 | CH unmarked/numbered decoration, incorrect Vietnamese hat mark (see §10.5); Vietnamese used `'Playfair Display'` |
| slab | `'Alfa Slab One'` | 400 | poster slab, far west |
| block display | `'Bungee'` | 400 | the signs, the retro, the neon |
| comic books | `'Bangers'` | 400 | the comic, the meme, "Boom!" |
| handwriting is easy to read | `'Patrick Hand'` | 400 | notes, whiteboards |
| writing in circles | `'Mali'` | 400 500 600 700 | the notebook, the diary |
| script | `'Dancing Script'` | 400 700 | signature (NOT numbered) |
| the script is bold | `'Lobster'` | 400 | logo, retro title (NOT for number) |
| the round script | `'Pacifico'` | 400 | fun, summer |
| mono | `'JetBrains Mono'` | 400 500 700 | count, terminal (without ▲▼★: drawn with SVG/CSS) |
| mono engineering | `'IBM Plex Mono'` | 400 500 600 | records, machines |
| mono retro | `'Space Mono'` | 400 700 | the typewriter, the retro |
| pixel | `'VT323'` | 400 | pixel, CRT, old games |
| gothic | `'Grenze Gotisch'` | 400 500 600 700 800 | blackletter, medieval manuscript, metal |

It was cancelled because **there is no subset of Vietnamese** (Download, engine fails): Bebas Neue, Fredoka, Poppins, DM Serif Display, DM Sans, Outfit, Rubik, Abril Fatface, Cinzel, Bodoni Moda, Archivo Black, Caveat, Kalam, Permanent Marker, Press Start 2P, Silkscreen, Pixelify Sans, Special Elite, Chewy, Monoton, Righteous, Titan One, Luckiest Guy, Bowlby One, Share Tech Mono, Varela Round. Inter, Roboto Mono, Itim, Noto Serif have Vietnamese but not included (already have the same typeface).

### Guidance calls X → uses Y
Scan the whole thing `templates/guidance/*.md` (Orders `node scripts/scan-guidance-fonts.mjs`The number in parentheses is the reference sample.
| Guidance ghi | Use |
|---|---|
| Nunito (21), Varela Round | `'Nunito'` same weight |
| Baloo 2 (15), Fredoka (13), Chewy, Titan One, Luckiest Guy, Bowlby One | `'Baloo 2'` (Fredoka 500–600 → 600; Chewy/Titan/Luckiest/Bowlby → 800) |
| Playfair Display (16), DM Serif Display (11), Abril Fatface, Bodoni Moda | `'Playfair Display'` (DM Serif → 700; Abril/Bodoni → 900) |
| Montserrat (11), Archivo Black, Josefin Sans, Futura | `'Montserrat'` (Archivo Black → 900; Josefin/Futura → 500–600) |
| Poppins (8) | `'Montserrat'` the same weight |
| Inter (9), Manrope (5), DM Sans (4), Outfit (4) | `'Manrope'` same weight `'Be Vietnam Pro'`) |
| Be Vietnam Pro | `'Be Vietnam Pro'` |
| Space Grotesk | `'Space Grotesk'` |
| JetBrains Mono (8) | `'JetBrains Mono'` |
| IBM Plex Mono (6), Courier/Courier New (3), Share Tech Mono | `'IBM Plex Mono'` (typewriter courier → `'Space Mono'`) |
| Space Mono (3), Special Elite | `'Space Mono'` |
| Oswald (8), Bebas Neue (5) | `'Oswald'` (Bebas → 600–700, in hoa, letter-spacing 0.02em) |
| Anton (5) | `'Anton'` 400 |
| Barlow Condensed, Roboto/Saira Condensed, League Gothic, Teko | `'Barlow Condensed'` |
| Cormorant Garamond (7), Cormorant (3), EB Garamond (2), Cinzel (3), Fraunces, Recoleta, Cooper | `'Playfair Display'` (Cormorant/Garamond 300–500 → 400; 600+ → 700; italic → italic 400/700; Cinzel → 700 in hoa, letter-spacing 0.08em; Fraunces/Recoleta/Cooper → 700–900). Do not use Cormorant for Vietnamese (§10.5) |
| Jost | `'Montserrat'` 500 |
| Shrikhand, Bungee Shade | `'Bungee'` or `'Lobster'` (decorated tiles, not numbers) |
| Rye, Ultra, Courier Prime | Rye/Ultra → `'Alfa Slab One'`; Courier Prime → `'Space Mono'` |
| Notes Serif JP, Shippori, Chinese characters | There is NO CJK font: written in Vietnamese (vertically) `writing-mode: vertical-rl; text-orientation: upright`), East Asian stamps/letters drawn in SVG |
| DSEG7 / LED with seven segments | draw seven bars yourself in SVG/canvas |
| Lora (5), Noto Serif, Merriweather, Georgia | `'Lora'` |
| Alfa Slab One (3), Rockwell | `'Alfa Slab One'` |
| Bungee (4), Monoton, Righteous | `'Bungee'` |
| Bangers | `'Bangers'` |
| Patrick Hand (3), Caveat (3), Kalam (2), Permanent Marker | `'Patrick Hand'` (Permanent Marker → `'Patrick Hand'` + `font-weight:400`, large size) |
| Mali / Itim / round handwriting | `'Mali'` |
| Dancing Script | `'Dancing Script'` |
| Pacifico | `'Pacifico'` |
| Lobster | `'Lobster'` |
| VT323 (3), Press Start 2P (3), Silkscreen (3), Pixelify Sans | `'VT323'` (Press Start/Silkscreen: font size x 1.6 because the VT323 is smaller) |
| Rubik (4) | `'Nunito'` 700–800 |
| Helvetica, Arial, Roboto, Open Sans, Lato | `'Be Vietnam Pro'` |
| Impact | `'Anton'` |
| gothic, Blackletter, Fraktur, UnifrakturMaguntia/Cook, Pirata One, MedievalSharp, New Rocker, Old English | `'Grenze Gotisch'` The Gothic fonts do not have Vietnamese. |

### Wait for the font before drawing on canvas / WebGL
CSS fonts only load when there is a DOM element using them. `VideoScene.define` it waits for the font of the DOM element, but the typeface is drawn by `ctx.fillText` or texture Three.js, you have to wait manually:
```js
// define calls B at the beginning of the script (no await preceding it); wait for font IN setup async
VideoScene.define({
  duration: 8, fps: 30, width: 1080, height: 1920,
  async setup() {
    await VideoScene.fontsReady(["800 120px 'Barlow Condensed'", "700 64px 'Baloo 2'"]);
    // now ctx.font = "800 120px 'Barlow Condensed'"; ctx .fillText (('FILL', ...) is the correct font, enough characters
  },
  render(t) { /* ... */ },
});
```
Don't write `await VideoScene.fontsReady(...)` I'll call you later `define`: the StaticGuard viewfinder at the time of loading, `define` if you're late, the scene is invalid. `setup` if you return Promise, the runtime will wait for it to finish drawing a frame.
`VideoScene.fontsReady()` texture.js: draw a canvas after waiting, then `new THREE.CanvasTexture(canvas)`; change the letter to t, then redraw and place `texture.needsUpdate = true`.

## 5. Vietnamese words
- Full characters, correct spelling. Upper/lower markings (, ,  ??, ) are not cut or crossed: the title is multi-line printed `line-height ≥ 1.08` (the heavy symbol of /Ω on the top line falls right at the beginning of the lower line if the line is too close), leaving 0.15cm above the top line. `overflow:hidden` on the block of letters or cut off the mark.
- Vietnamese is ~20-30% longer than English: character limit in the press guide for Vietnamese; no unnecessary shortening of sentences, no font compressing below 32px.
- The money: `Three million`, `3 million` or `The Vietnamese` "Do not use symbols" `₫` (Many misspelled fonts, warning engine `FONT_DONG`); large rational circles (`2.07 billion`The thousandth is a period, the decimal point is a comma.
- The data must be TRUE according to the formula and written as a hypothesis; the sum of its parts must add up.
- **Minimum font size of 28px** over 1080 frames (font ≥ 40px), even when scaled small; engine warning `FONT_SMALL`.
- **Numbers without script/handwriting** (Dancing Script, Lobster, Pacifico, Patrick Hand, Mali): date, price, score, clock → use sans/condensed/mono. Script is for the signature, name, short sentence decoration
- **Border**: `-webkit-text-stroke` draw a border in the letter TONG `paint-order: stroke fill` and set the thickness to double the edge you want to see:
  ```css
  .vien { color:#fff; -webkit-text-stroke: 12px #000; paint-order: stroke fill; } /* see the outside of ~6px */
  ```
  Or use `text-shadow` multiple layers (circular, safe for markings): `text-shadow: 0 0 0 #000, 3px 0 #000, -3px 0 #000, 0 3px #000, 0 -3px #000, 2px 2px #000, -2px 2px #000, 2px -2px #000, -2px -2px #000;`. Canvas: `ctx.lineJoin='round'; ctx.strokeText(...)` It's all right `ctx.fillText(...)` sau.
- External characters (▲ ▼ ★ ✓ → ♥) many fonts not available: draw with SVG/CSS, do not type characters (engine reporting) `FONT_FALLBACK ... missing the glyphs`).

## 6. Frame 9:16 and safe zone
- Frame 1080 x 1920. Left/right margin ≥ 54px (5%).
- Above 0-8% (0-150px) and below 82-100% (from ~1580px) is the app area (TikTok/Reels/Shorts) which can be covered by channel name, caption, button. Keywords (headline, keyword, CTA) are in the 8%-82% range. The pattern guidance places something at the edge (running tape, channel label) to follow the guidance, but don't let the required information just lie there.
- Right column 85-100% horizontal in the bottom half covered by like/share button: avoid putting important numbers there.

## 7. The process
1. Read the template guidance: §3 Content box → remove box from user content, record `brief.json`.
2. Write `scene/index.html` according to section 4 - Section 8 of the guidance.
3. `node ../../engine/preview.mjs scene -o preview.jpg` (from job directory) → grid 4 x 4 16 frames evenly spaced (8s → 0.0 · 0.5 · ... · 7.5s), same shape `ref-sheet.jpg` of the sample.
   You want to check the wording in a full-size frame: `node ../../engine/preview.mjs scene --frame 3.5 -o khung.jpg` The line `FONT_…` in the output is a font error to be corrected.
4. Opened `preview.jpg` + `ref-sheet.jpg`, answer each yes/no question in section 12 "Self-check" of the guidance.
5. Render: `node ../../engine/render.mjs scene -o out.mp4` The system runs automatically after you're done.

## 8. Wrong or right
- Empty 0.0s frame: the first element must appear at t=0 (hook), do not let everything fade-in from zero.
- Forgetting to reset style in else → branch when seek back element is still in the old state.
- Set the motion using CSS transition/animation → render to stand still or shake.
- Unloaded fonts: always use their correct names in the table §4. Do not measure offsetWidth in setup and keep it: fonts can be loaded later; re-measure in rendering.
- `render` was called before setup → error `null.setAttribute`: build any element in the setup or available in HTML.
- Canvas blur: set the property `width/height` = the actual px size (1080 x 1920 or area size), not just CSS.
- SVG `stroke-dashoffset` need path length: take `path.getTotalLength()` in the setup, no guesses.
- `text-shadow`/`filter: blur` large on many slow rendering elements: keep ≤ 20 glowing elements.
- Write it down `NaN`/`undefined` out of the screen when t is out of range: always keep the progression equal `prog()`.

## 9. Sound (`scene/audio.json`)
The video doesn't have this file **no sound**Put it in `audio.json` the side `index.html`; the music + sound synthesis engine (DSP pure JS, no download files), reads words in VieNeu or Kokoro, reserves edge-tts, mixes, standardizes −14 LUFS, combines AAC 192k into MP4 when rendering. It's rendered `node cli.mjs audio <jobId>` (not rendered)
```json
{
  "music": { "style": "upbeat", "gain": -8 },
  "sfx": [
    { "t": 0.4, "name": "pop", "gain": -9 },
    { "t": 5.2, "name": "ding", "gain": -6 }
  ],
  "voice": null
}
```
- `t` = seconds, **the mold is moving through `render(t)`** (from the constant) `prog(t, start, …)` the scenes are not spliced in a sensory manner.
- **6-15 sfx for eight seconds.** Each major milestone is one hour; no two prominent hours are set < 0.15s apart. Repeat (tick, pop) to gain lower key signals.
- `gain` (dB, optional): sfx default −6 (minuscule background sound −12...−14, keynote voice −4...−6); music 0 = equal to reading voice, default −6 when no words are present, −12 when there are words (music also lowers itself further when voices are present).
- `riser` 1.5s long and extended to end: set `t` So we have a point of interest. `boom`/`impact`/`braam` they have long tails: two or three times per video.
- `seed` (optional) in `music` change the pitch; at each sfx change the noise variation.

**The sound** (`name`): `whoosh` (wind swaying, left→right) / `swoosh` (swiftly, light) `swipe` (screen flips) `pop` (chat bubble pops) `bubble` (bloop goes up) `water-drop` · `click` (click) `tick` (clock/counting) `typing` (keystrokes seven, 0.75s) `ding` (Inner whistle) `chime` (ringing three notes) `coin` · `notification` · `success` (chord rises) `error` · `riser` (up to 1.5s) / `impact` (film whirring) `boom` (long, lowered voice) `thud` (falling heavy) `punch` · `stamp` (closing) `glitch` · `sparkle` (glitters) `paper` · `page-flip` · `heartbeat` · `camera-shutter` · `zap` · `braam` (trailer whistling) `hiss` (sighs) `beep`Let's hear it `engine/audio/samples/sfx-all.wav` (the hourly mark in `sfx-all.txt`).

**Background music** (`music.style`), select according to §9 "Sound" of the guidance:
| style | it's good |
|---|---|
| `chill` | lofi/piano warm, slow: ordinary things, messages, light emotions |
| `upbeat` | pops up in four equal parts: numbers, tips, products, synthesizers |
| `tense` | drone tension + heart rate: mystery, warning, countdown, true crime |
| `playful` | the marimba is a tank: cartoon, children, comedy, stickers |
| `epic` | the string ensemble + the drums: trailer, launch, win |
| `retro-8bit` | 8-bit games: pixel, CRT, old games |
Guidance says "no music" and you're out `music` (so that `null`).

**What to Read** (`voice`): CH writes when frontmatter guidance is `narration: true` (or user requested); the remainder `"voice": null`.
```json
"voice": { "speaker": "List", "lines": [ { "t": 0.4, "text": "Mid-month, money is flying. " }, { "t:" 6.0, "text":
```
- Each line is a short sentence, the reading begins correctly `t`- Approximately 4.5 syllables per second: `t` of the back and front video.
- Write names and numbers normally (`5aitec`, `5 million`); to change how a line is spoken without changing the screen text, add `"say": "..."`.
- `speaker` vietnamese (VieNeu): male `The Island` (default), `I'm going to go` (speaking slowly) `The Eternal Spring`, `State of the Union`; female `The Cup`, `The Legendary Jewel`, `The Page`, `Mai Anh` (news) `"engine": "edge"` to use edge-tts.
- **English content** (without Vietnamese characters): write the words in English (~2.7 words/second), `speaker` english (Kokoro): female `af_heart` (US, by default), `af_bella` (US), `bf_emma` (UK); nam `am_michael` (US, low) `am_fenrir` (U.S., health), `bm_george` (UK, telling a story) Let it go `speaker` the engine chooses the language of words `%`, `$`, year of normal writing (`$4.99`, `12%`, `2024`The engine reads itself in English `pip install kokoro soundfile`; missing or faulty edge-tts automatically translate English.

## 10. Lessons from 104 test scenes
Extract from the build a complete template library (each template 1 scene 8 seconds, rendered on machine without GPU leaving).

### 10.1 Three.js color is dark/silver
- Texture drawn from canvas: `tex.colorSpace = THREE.SRGBColorSpace` ngay sau `new THREE.CanvasTexture(canvas)`The lack of this line is pale and silver.
- `ShaderMaterial` self-writing: end fragment shader added `#include <colorspace_fragment>` (after the attribute line) `gl_FragColor`The tone mapping is used to add a new color to the image `#include <tonemapping_fragment>` before it.
- `RawShaderMaterial` without these chunks: self-exchange `pow(c, vec3(1.0/2.2))` or use `ShaderMaterial`.

### 10.2 Bloom is cheap (instead of UnrealBloomPass)
`engine/vendor` there's only a Three.js core (`three.module.js` + `three.core.js`), NO `examples/jsm` The first two are the unreal bloompass, bokehpass, effectcomposer, reflector, roomenvironment, roundedbox geometry, textgeometry, line2, mergegeometries and contactshadows. Don't import them. Bloom does this:
- **Three.js**It's been a while `WebGLRenderTarget` is one-quarter the size of a frame. Each frame: obscuring non-luminous (or dark) material, rendering the scene to that target; the rendering of the main scene; and then draw a flat surface that covers the target texture`LinearFilter`, zoom = self-similar, `blending: THREE.AdditiveBlending`, `depthTest:false`If you want a wider circle, add one-eighth target and add the two.
- **Canvas 2D**Draw the lighting on a small canvas, and then `ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(nho, 0, 0, 1080, 1920)` Neon circle of the line: draw a three-line overlay, widening (x1, x3, x6) and fading (alpha 1/0.25/0.08), not used `shadowBlur` hay `filter: blur()` every frame.
- Sprite circle: a texture gradient circle drawn once in the setup, placed behind each lamp with `AdditiveBlending`.

### 10.3 DOF by depth (instead of BokehPass)
- Divide the scene into two to three layers (far/middle/close), rendering the far layer at a half or quarter resolution and then enlarging it, rendering the focus layer with enough overlapping resolution.
- Single object (flow, dust grain, front dimming): pre-painted the blur into texture in setup (canvas) `filter='blur(12px)'` call once), each frame selects only the text in depth.
- 2D/DOM: remote layer is set `filter: blur()` it's either static or pre-painted on a small canvas.

### 10.4 Reflecting the floor with a reflector
- Three.js: `const refl = vat.clone(); refl.scale.y = -1; refl.position.y = 2*sanY - vat.position.y;` (updating each frame to the real thing), placed under a floor in the sales area (`MeshBasicMaterial` the colour of the floor, `transparent:true, opacity:0.7–0.85`The material is then inverted to a flat surface `side: THREE.DoubleSide` (French line reversal)
- Canvas: `ctx.save(); ctx.translate(0, 2*sanY); ctx.scale(1, -1); veVat(); ctx.restore();` and then we cover the floor color gradient from alpha 0.4 → 1.

### 10.5 Font
- **Cormorant Garamond is misplaced**: the hat sign of e/o/â (and the hyphen, , ...) is tilted upwards `'Playfair Display'` Playfair uses the old-fashioned number: set numbers `font-variant-numeric: lining-nums`.
- Playfair Display does not have 900 italics: use 700 italics `'Baloo 2'` 800 or `transform: skewX(-10deg)`.
- VT323 is the only pixel font: `text-shadow: 2px 0 currentColor, 0 2px currentColor, 2px 2px currentColor`.
- Patrick Hand is the only typeface: thickened by borders `paint-order: stroke fill` same color as the letters.
- Flower printer with multiple lines (A, B, C, D): `line-height ≥ 1.05` with a narrow font, `≥ 1.12` with the sheriff.
- No CJK font, no slab fonts other than Alfa Slab One, no glyph ▲▼★✓→¡ in most fonts: drawn with SVG.

### 10.6 Self-generated
- `VideoScene.define({...})` call sync at the end of the script, no `await` everything that needs to be done is put in `async setup()` (xem §4).
- Draw WebGL and then reuse it as an image for 2D/DOM canvas: renderer enabled `preserveDrawingBuffer:true` and `ctx.drawImage(glCanvas, …)` don't use it `toDataURL()` I did `background-image` (asynchronous, or taking a blank shot).
- The "flow trace" effect (overwriting the small alpha background through multiple frames) violates rule §3: recalculate traces from orbital history, draw N positions previously `p(t - k·dt)` with alpha decreasing.

### 10.7 Shader multi-material · multi-scene
- Each pixel is just a function of the material being present: branched by uniform (`if (uScene < 0.5) {...} else {...}`When the transition is only taking two substances in the transition band, it doesn't call all eight functions `mix`.
- Texture source (canvas drawing text/image put into shader) to 1⁄2 resolution and just upload again (`needsUpdate = true`) when the content changes, not every frame.
- Full-frame infection: read one texture 256 x 256 preconfigured interference instead of multiple layers `sin`/fbm counting in place.

### 10.8 Budget performance
The rendering machine is the CPU **less than one second at 1080 x 1920**The following are the things that made the scene exceed its limit during the test:
| Don't | Do it again |
|---|---|
| `feTurbulence` / `feDisplacementMap` change the parameter according to t | set up 3-4 static boiling/turnover in the setup, each frame selecting one (8-12 times per second) or vibration intensity |
| `<pattern>` SVG rotates/moves along t, dotted tram with SVG pattern | canvas `createPattern` draw once, rotate equally `ctx.rotate` |
| `mix-blend-mode`, `filter`, `backdrop-filter` on the full frame layer | pre-paint texture/ageing layer on canvas once; mix colors with normal gradient or in shader |
| `filter: blur()`, `shadowBlur`, `text-shadow` the change in t | pre-painted fade (§10.3), overlapping circles (§10.2), ≤ 20 elements with glow |
| Shadow map 2048 + `PCFSoftShadowMap`, `PointLight` shade each lamp | shadow map 1024 + `PCFShadowMap`, up to one incandescent light; grounding light = dark gradient disc under the object; small lights are lit at vertex color/`MeshBasicMaterial` |
| Dozens of layers of shell (wool, wool) x many objects | ≤ 18 shell layers for the whole scene |
| Thousands of canvases painted on each frame | draw the finished part onto a cached canvas once (cached by pattern), each frame only drawing the growing part; or one WebGL drawing command (`InstancedMesh`/`Points`) |
| Upload two canvases 1080 x 1920 into texture per frame | texture 1⁄2 degree resolution, upload only when changing |
Quick point: `node ../../engine/preview.mjs scene --frame 4 -o k.jpg` A frame that takes more than a few seconds is going to render too long.

### 10.9 Replacing other Three.js addons
| Old guidance calling | Made with the Three.js core |
|---|---|
| RoomEnvironment / PMREM from HDR | `scene.environment = pmrem.fromScene(phongTuDung).texture` with `const pmrem = new THREE.PMREMGenerator(renderer)` and `phongTuDung` That's one box `BoxGeometry` the inner face (`side: BackSide`+ 2 or 3 `MeshBasicMaterial` light up the softbox; build it once in setup `HemisphereLight` + 1 `DirectionalLight` |
| RoundedBoxGeometry / CapsuleGeometry addon | `THREE.CapsuleGeometry` available in the kernel; corner box = `ExtrudeGeometry` from `Shape` the rectangle is angular (`bevelEnabled:true, bevelSize` small) |
| TextGeometry / FontLoader | 3D writing: drawing on canvas → `CanvasTexture` it's up `PlaneGeometry`, laying 6-10 planes layer backwards in darker colors to produce a thicker paste; or DOM text overlapping on WebGL canvas |
| Line2 / line thickness | the band `PlaneGeometry`/`TubeGeometry` you can draw curves, or you can draw on a 2D canvas and then texture |
| mergeGeometries | `InstancedMesh` for repeating objects; different objects for multiple meshes |
| ContactShadows | dishes `CircleGeometry` + texture gradient dark circle, placed close to the floor under the object, stretching with the height of the object |

### 10.10 Shader GLSL is quietly broken
- Do not name GLSL variables/verbs that overlap with the keywords or reserved words of GLSL ES 3.0 (Three.js compiler shader in WebGL2): `patch`, `sample`, `input`, `output`, `filter`, `active`, `common`, `partition`, `smooth`, `flat`, `centroid`, `buffer`, `shared`, `resource`, `texture` (It is) the jaw `half`, `fixed`, `superp`, `namespace`, `using`. Shader doesn't compile, Three.js just prints the bug out to the console, preview still runs but it disappears or blacks out, effects go away without anyone noticing.
- Name with a prefix`vPatch`, `uSample`, `colIn`Preview/fontcheck in line `The following is a list of the most commonly used shader_error...` when I get a compilation error: see this line is to be corrected.

### 10.11 False reflection environment (no HDR)
Metal/glass/gloss needs something to reflect, build a small softbox in the setup and bake it into an environment:
```js
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x202024, side: THREE.BackSide })));
for (const [x, y, z, w, h, c] of [[0, 4.9, 0, 6, 2, 0xffffff], [-4.9, 1, 0, 3, 4, 0xffe2c0], [4.9, 0, 1, 2, 5, 0xc0d8ff]]) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
  p.position.set(x, y, z); p.lookAt(0, 0, 0); envScene.add(p); // the flat panel is lit = softbox
}
scene.environment = pmrem.fromScene(envScene, 0.02).texture; // one time, not to repeat each frame
```
Change the color/position of the softbox to change the "shield" reflected on the object; the actual background of the scene remains `scene.background` I'm on my own.
