---json
{
  "id": "meo-15s",
  "name": "15 seconds to press",
  "nameEn": "15-second tip",
  "summary": "One tip, ≤ 20 seconds, the word clip head",
  "summaryEn": "One tip only, ≤ 20 s, big hook text up front",
  "version": 1,
  "order": 13,
  "pause": 0.15,
  "cutFillers": true,
  "target": 15,
  "maxSec": 20,
  "hook": { "pullToFront": true, "maxSec": 2, "repeatInPlace": false, "text": { "maxChars": 24, "until": 2.0, "font": "'Bangers'", "size": 150, "cy": 0.22, "color": "#FFFFFF", "hi": "#00FF87" } },
  "captions": { "style": "meo-15s", "maxWords": 2, "position": "middle", "font": "Bangers", "highlightsPerMinute": 15 },
  "look": { "font": "'Bangers'", "weight": 400, "size": 128, "upper": true, "color": "#FFFFFF", "hi": "#00FF87", "karaoke": false, "cy": 0.64, "enter": "pop" },
  "zoom": { "kind": "punch", "scale": 1.25, "dur": 0.5, "minGap": 1.5, "perMinute": [20, 35] },
  "sfx": { "onZoom": "bubble", "max": 16, "gainDb": -10 },
  "music": { "gainDb": -20, "duckDb": 9, "fadeOut": 0.6, "default": "playful" },
  "graphics": {
    "accent": "#00FF87", "perMinute": [2, 8], "zoom": null, "types": ["title_card", "sticker"],
    "sfxBig": "zap", "sfxSmall": null, "sfxStamp": "stamp", "sfxTick": null, "sfxGainDb": -10
  }
}
---
# Quick trick 15 seconds

Give me one tip ("how to block in-app withdrawals", "folding shirts for 3 seconds"). Release 12 to 20 seconds, no more. Hook is the benefit of the tip (≤ 2 seconds), body is the way to do it, end is the result. There's no introduction, there's no follow up.

## Cut it off
- The most cutting of the genre, omitting greetings, quotes, repeats, buffers, follow/like.
- Clip has a lot of tips: just keep the best ones or user-generated ones.
- Each how-to sentence keeps the verb + object, leaving an explanatory sentence if the total is over 20 seconds.
- No numbers, no button names, nothing.
- Hook: the shortest interest sentence `HOOK: [i]–[j]`When the engine is on `hook.pullToFront`Before that: remove all the letters before the hook without meaning.
- Users run with `--target 15` if the text is longer than 20 seconds, leave a comment.

## Subtitles
- One or two words at a time, comic book-style flowery letters (Bangers, 128 px), bottom center, bouncing hard.
- Neon green keyword #00FF87: numbers, the main verb of the tip.
- 0-2 seconds first: large hook (≤ 24 characters) high on the frame (engine will do through `hook.text`).

## Zoom
- 1.25 x short (0.5 seconds) punches at each verb manipulation and number. 20-35 times per minute (i.e. 5-9 punches for a 15 second clip), spaced ≥ 1.5 seconds apart.

## Painting
- Hook 0-2 seconds: temporary use one `title_card` in the first word that is kept, `kicker` "Baby of the 15th", `title` = benefit of the tip ≤ 28 characters, `until` When the engine is running, `hook.text` if you're going to do this, get rid of this card.
- The end result: one `sticker` ≤ 16 characters taken from the word ("SONG!", "FOREIGN OF MONEY").

## The sound
- Code automatically "bubbles" every zoom, "zaps" when the tag is hooked in, "stamps" when the sticker is pressed.
- You added "success" to the last one.

## The music
- "playful" (marimba, 112 BPM) −20 dB, quickly interrupted when the clip is over (fade 0.6 seconds).

## Control yourself
- Total holding time ≤ 20 seconds (previously in second hand marks the first and last words held minus omissions).
- That's a trick. There are ways to make it so the audience can follow.
- The hook is in the first two seconds.
