# I'm writing a guide to a video sample

Each sample in `templates/catalog.json` there is a file `templates/guidance/<id>.md`.
The reader of this file is **Who set the scene?**: it takes the new user content plus file guidance, and then it writes a new scene code to make a video that's in the same style as the sample. It did NOT view the original video, so guidance should be sufficient to reconstruct without looking at the model.

## Sources to write
- Your own video reference (self-shot, self-created, or video you have permission to use), split frame by `python tools/fetch_refs.py` (see README, section "Add new template") `templates/ref/` it's just on your computer, not in the repo.
- `templates/ref/<id>/sheet.jpg`: grid 4x4, 16 frames, 0.5 seconds apart, reading left→right, up→down (frame 1 = 0.0s, frame 16 = 7.5s).
- `templates/ref/<id>/frames/f_01..16.jpg`: each frame is larger, opening when you need to see details (minuscule, melody, transition).
- `templates/catalog.json`: style name, group (faceless · ads · multi-style).
- No audio: the sound part derived from image + description, marked "suggestion".

## The law is written
1. Release the visible, by measurement: color of hex code estimate, position of record in % frame 1080 x 1920, time of record in seconds.
2. Separated **style** (content) from **sample content** (replaced) DO NOT copy the brand name, bar/channel/handle name, character name, slogan, price or specifications of the video referencing the guidance, including in the example column: The AI that creates the scene will copy the example directly into video. For example, the cell uses a hold (`<cafe name>`, `@tenkenh`) or the example of self-imposed Vietnamese neutrality.
3. Each rule must be checked on the frame ("title 2 lines, line 2 has a yellow cluster"), not written in "beautiful, modern" style.
4. Do not make up details that are not in the frame.
5. 80 to 160 lines long.
6. Techniques must be run with engine: only Three.js core (no addon `examples/jsm`), font in AUTHORING §4, performance budget AUTHOring §10.8.

## Structure required (keep item name correct, order correct)

```
---
id: "009"
title: Double-interest chart increasing # name in catalog.json
category: faceless            # faceless | ads | multi-style
genre: personal finance
technique: [svg, dom]         # svg | dom | canvas2d | webgl-shader | three
difficulty: 2 # 1 easy (2D flat) ... 5 hard (3D + shader + character acting)
aspect: "9:16"
duration_s: 8
narration: false # original sample has no reading (assessed as described)
---

## 1. One word
What's this video about, what channel/industry, what stops the viewer.

## 2. What's the content?
3-5 tiles: the type of content that is included in this template is acceptable; 1-2 tiles: type not acceptable.

## 3. The contents
The first line of the entry is always: "Examples are for understanding cell formatting only; do not copy examples into video"
Table: name of parenthesis | you have to? | limits (number of characters, number of lines, data type) | for example, the neutral (not taking the word from the video reference).
This is what the AI has to extract from user content before it builds.

## Four, the shape
The color bar (hex + role), the font (the most recent Google font), the material/texture,
the lines, the light, the grain, the depth.

## Five, you know
Areas on the 1080 x 1920 frame in % (top-down), where what lies, safe margin.

## 6. The timeline
Rhythm chart: seconds | what's going on? | which element is in/out? | easing, length.
Cover all 0-8s, and mark the hook (0-1s), climax, and final frame.

## 7. The laws of motion
General rhythm (after a new element), characteristic easing, continuous background movement,
the camera, the shift.

## 8. How to code
Give specific technical suggestions for the correct material: what SVG component, what canvas/shader/three component,
the trick is to create texture by procedure (not using external images), formula if you have one.

## 9. Sound (suggested)
What kind of background music, what pitch, whether there are lyrics and how the voice is.

##10. When content is longer than eight seconds
How to replicate into multiple scenes: which scenes repeat, what holds through, how to transition.

Don't do that
3-6 errors will make the video deviate from the sample style.

## 12. Self-control
Five to eight yes/no questions to compare the frames you just built with the samples.
```

The reference has been written: `templates/guidance/009.md`.
