# Example scenes

Three scenes written by hand against the scene contract, one per style. Render any of them:

```bash
node engine/preview.mjs examples/017-comic-superhero/scene -o preview.jpg   # 16-frame grid
node engine/render.mjs  examples/017-comic-superhero/scene -o out.mp4       # full reel with sound
```

| | style | what it shows |
|---|---|---|
| <img src="017-comic-superhero/preview.gif" width="160"> | 017 Comic book superhero | a hero beats up the slop; SVG characters, shockwave ring, stamped onomatopoeia |
| <img src="009-terminal-board/preview.gif" width="160"> | 009 Green terminal board | one card a day becomes 300 reels a month; data-driven chart, tally strip, ticker |
| <img src="062-risograph-poster/preview.gif" width="160"> | 062 Three-colour risograph poster | halftone ink layers with misregistration, a record drops and reels fly out |

```
   examples/<name>/
   ├── scene/index.html   the scene: VideoScene.define({ duration, fps, render(t) })
   ├── scene/audio.json   music mood + sound effects on motion beats
   ├── preview.jpg        the 4 × 4 grid the engine shot before rendering
   └── preview.gif        the finished reel, small
```
