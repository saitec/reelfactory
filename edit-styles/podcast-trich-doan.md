---json
{
  "id": "podcast-trich-doan",
  "name": "This is a podcast episode",
  "nameEn": "Podcast clip",
  "summary": "Cut out a good idea from a long talk, pin the title on top",
  "summaryEn": "One strong idea from a long talk, pinned title",
  "version": 1,
  "order": 4,
  "pause": 0.45,
  "pauseKeep": 0.4,
  "cutFillers": true,
  "target": 50,
  "captions": { "style": "podcast-trich-doan", "maxWords": 3, "position": "middle", "font": "Montserrat", "highlightsPerMinute": 5 },
  "look": { "font": "'Montserrat'", "weight": 800, "size": 96, "upper": false, "color": "#FFFFFF", "hi": "#FF8A3D", "karaoke": false, "cy": 0.56, "enter": "fade" },
  "zoom": { "kind": "push", "scale": 1.04, "dur": 4.0, "minGap": 15, "perMinute": [1, 3] },
  "sfx": { "onZoom": null, "max": 2, "gainDb": -14 },
  "music": { "gainDb": -30, "duckDb": 12, "fadeOut": 2.0, "default": null },
  "graphics": {
    "accent": "#FF8A3D", "perMinute": [1, 2], "zoom": null, "types": ["title_card"], "pinFirst": true,
    "sfxBig": "whoosh", "sfxSmall": null, "sfxStamp": null, "sfxTick": null, "sfxGainDb": -16
  }
}
---
# I'm watching the podcast

Cutting the best, complete idea from a long talk (podcast, interview, live stream) to 40-60 second shorts. Select a paragraph that has a clear statement, reasoning or example, and conclude with a key phrase. The opening paragraph should be a curious or strongly worded statement by the speaker, not open with the interviewer's quote ("What do you think about"...) if it is longer than three seconds.

## Cut it off
The speaker switches to another subject in between, leaving the side branch, returning to the main point.
- Leave the rest of the sentence out, from the stand-alone pad, the "yes, yes" of the listener creeping in.
- Keep the pace: keep silence under 0.45 seconds to complete, don't try to cut it too fast.
- No examples or numbers to prove the point.

## Subtitles
- 2-3 letters at a time, usually bold (Montserrat 800), large 96 px, in the middle of the frame (a little below the surface).
- Now it's a light slide, no bounce. #FF8A3D: keyword of the comment, number.
- Correct the guest name, show name by first name.

## Zoom
Only 1-3 very slow pushes per minute, placed in the key or where the speaker is lowering his voice.
- 15 seconds apart, no zooming in on the lead question.

## Painting
- That's right `title_card` the first word is kept: `kicker` is the name of the programme or speaker (≤ 20 characters, taken from command/proper name), `title` is the main point of the paragraph written in short sentences ≤ 28 characters (vd "Do not buy a house before 30").
- `until` the current code holds up to 14 seconds; when the engine has a title pin (`pinFirst`), the card is fixed on top throughout the clip.
No more graphics, no show name `kicker`.

## The sound
- Code itself with a small "whoosh" when the title tag is inserted, plus no extra, very light "ding" in the key phrase if it's really expensive.

## The music
- No music by default: voice is the main one.

## Control yourself
- It sounds like a whole passage from beginning to end: open, reason, key.
- The title on the card is true, not too loud.
- Zoom ≤ 3 times the clip.
