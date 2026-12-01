---json
{
  "id": "quan-diem-gat",
  "name": "point of sharpness",
  "nameEn": "Hot take",
  "Summary: The sharpest stick pulls up the head, punches, zooms in strongly",
  "summaryEn": "Spiciest line pulled to the front, slam captions, hard zooms",
  "version": 1,
  "order": 10,
  "pause": 0.22,
  "cutFillers": true,
  "hook": { "pullToFront": true, "maxSec": 4, "repeatInPlace": true, "sfx": "boom", "flash": true },
  "captions": { "style": "quan-diem-gat", "maxWords": 2, "position": "middle", "font": "Alfa Slab One", "highlightsPerMinute": 14 },
  "look": { "font": "'Alfa Slab One'", "weight": 400, "size": 104, "upper": true, "color": "#FFFFFF", "hi": "#FF1F1F", "karaoke": true, "cy": 0.50, "enter": "slam" },
  "zoom": { "kind": "punch", "scale": 1.35, "dur": 0.7, "minGap": 2, "perMinute": [15, 25] },
  "sfx": { "onZoom": "punch", "max": 30, "gainDb": -8 },
  "music": { "gainDb": -22, "duckDb": 10, "fadeOut": 0.8, "default": "epic" },
  "graphics": {
    "accent": "#FF1F1F", "perMinute": [1, 3], "zoom": null, "types": ["sticker"],
    "sfxBig": null, "sfxSmall": null, "sfxStamp": "impact", "sfxTick": null, "sfxGainDb": -9
  }
}
---
# A tough point of view

For hot take, debate ("saving is useless if"...", "don't listen to home buying advice"). The most controversial statement should be heard first, then the argument. When selecting a passage: hook is the most harsh commentary (≤ 4 seconds), body is 2-3 reasons, end is the keyword challenging the viewer.

## Cut it off
- Cut very tightly: leave out greetings, greetings ("just from a personal point of view"... if long), replies, from the buffer.
- The code silence is too short, the beat is so fast, it doesn't let you breathe.
- No negation, condition ("if", "unless") because omitting would be a misinterpretation and a false statement.
- Find the hook: the sharpest, shortest, stand alone and understand `HOOK: [i]–[j]` When the engine has `hook.pullToFront`, the code pulls this phrase to the clip head, inserts a white flash + "boom", and then plays the clip from the top (it's still in place). Before the engine can do it: I'm going to leave every sentence before the hook without intention, so that the hook falls into the first two seconds as much as possible.

## Subtitles
- One or two letters at a time, alpha slab one, right in the middle.
- The letters are saying red #FF1F1F.
- Red underscores (about one word every four seconds): judgment ("wrong", "useless", "cheating"), numbers, negative.

## Zoom
- Punch 1.35 times (0.7 seconds) at the heaviest letter per line. 15-25 times a minute, ≥ 2 seconds apart.
- The hook always has a zoom on the hardest word.

## Painting
- 1–2 `sticker` short letters ≤ 16 characters in hooks and key phrases, taken from the speaker's own words ("SAI BÉT", "DO NOT BUY").

## The sound
- Code automatically applies "punch" to each zoom, "impact" when the sticker is pressed.
- You add "boom" to the end of a hook and up to one "braam" to the key.

## The music
- "epic" (drums) - 22 dB, low when speaking.

## Control yourself
- The notes have lines `HOOK:` it's just a whole sentence, ≤ 4 seconds.
- The restraint is not cut off by the change of meaning.
- No individual or group-specific attacks.
