---json
{
  "id": "huong-dan-buoc",
  "name": "step by step instructions",
  "nameEn": "Step-by-step tutorial",
  "summary": "Instructions: Step one-two-three, type in each character, tick slowly",
  "summaryEn": "Tutorial: Step 1/2/3, typewriter captions, ticks as you go",
  "version": 1,
  "order": 8,
  "pause": 0.4,
  "cutFillers": true,
  "captions": { "style": "huong-dan-buoc", "maxWords": 4, "position": "lower", "font": "Space Grotesk", "highlightsPerMinute": 6, "numbers": true },
  "look": { "font": "'Space Grotesk'", "weight": 700, "size": 70, "upper": false, "color": "#FFFFFF", "hi": "#5EA2FF", "karaoke": false, "cy": 0.72, "enter": "typewriter" },
  "zoom": { "kind": "push", "scale": 1.06, "dur": 2.0, "minGap": 7, "perMinute": [2, 5] },
  "sfx": { "onZoom": null, "max": 25, "gainDb": -12 },
  "music": { "gainDb": -26, "duckDb": 12, "fadeOut": 1.5, "default": "chill" },
  "graphics": {
    "accent": "#5EA2FF", "perMinute": [4, 10], "zoom": 1.05, "types": ["title_card", "checklist", "spec_table", "counter"], "stepTracker": true,
    "sfxBig": "click", "sfxSmall": "pop", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -11
  }
}
---
# Step by step guide

Cho tutorial: install an app, cook a meal, open an account, adjust settings. The viewer follows, so he knows where he is and how far. Open with the result to be achieved ("3 steps to"...), middle is step by step in order, end is the result or note.

## Cut it off
- Leave the rest of it, the shooting part, from the buffer.
- Keep every step, even the short one.
- Keep the button names, menu names, numbers (temperature, minute, amount) in plain English.
- Silent intervals while the speaker is operating under 0.4 seconds to keep the viewer in focus.

## Subtitles
- Three or four letters at a time under the frame, normal.
- Now type each letter as if you were typing.
- Blue keystroke #5EA2FF: button/menu name ("Settings", "Save"), number, the word "no" in the warning.

## Zoom
- Light push of 1.06 times when the speaker points to a screen or object at work. 2-5 times per minute, ≥ 7 seconds apart. No punch.

## Painting
- One step at a time `title_card` in the speaker's word for start ("one step", "first", "next", "then"):
  - `kicker`"THE first", "The second"... in the right order,
  - `title`: the task must be ≤ 28 characters, starting with a verb ("Open app, go to Settings").
- He said no steps, you're still numbered in the order they appear.
- Step by step parameters (temperature, time, dose): `counter` or `spec_table` in the letters of that number.
- End of clip one `checklist` the steps you've taken, `ok: true`Each word is up to 30 characters `word` are all at the end of a sentence, at least 0.4 seconds apart.
- When the engine has a stepbar (`stepTracker`), the steps tick gradually in the upper corner throughout the clip; the final checklist remains.

## The sound
- Code automatically clicks when the card enters, ticks every checklist idea.
- You added "success" to the last sentence.

## The music
- "chill" (lofi) −26 dB, low to avoid interfering with the instructions.

## Control yourself
- The number of BACK cards is the number of steps a speaker takes, in the right order, no skipping numbers.
- The name of the button/menu on the tab is spelled as it appears on screen (according to the user's own name).
- The last checklist is the number of steps.
