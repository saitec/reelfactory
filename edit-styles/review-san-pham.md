---json
{
  "id": "review-san-pham",
  "name": "Review of the product",
  "nameEn": "Product review",
  "summary": "Closing the box, reviews: price stamps, specifications, concluding",
  "summaryEn": "Unboxing and review: price tag, spec table, verdict",
  "version": 1,
  "order": 7,
  "pause": 0.32,
  "cutFillers": true,
  "captions": { "style": "review-san-pham", "maxWords": 3, "position": "lower", "font": "Oswald", "highlightsPerMinute": 8, "numbers": true },
  "look": { "font": "'Oswald'", "weight": 700, "size": 88, "upper": true, "color": "#FFFFFF", "hi": "#A78BFA", "karaoke": false, "cy": 0.77, "enter": "pop-soft" },
  "zoom": { "kind": "push", "scale": 1.08, "dur": 1.4, "minGap": 4, "perMinute": [5, 10] },
  "sfx": { "onZoom": null, "max": 30, "gainDb": -12 },
  "music": { "gainDb": -24, "duckDb": 10, "fadeOut": 1.5, "default": "playful" },
  "graphics": {
    "accent": "#A78BFA", "perMinute": [5, 12], "zoom": 1.05, "types": ["price_tag", "spec_table", "compare", "counter", "sticker", "checklist"],
    "sfxBig": "swoosh", "sfxSmall": "pop", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -11
  }
}
---
# Product reviews

To break the box, to rate things (phones, headphones, cosmetics, household items). Viewers need to know three things: how much, what's there, should I buy it? It opens with a price or an inquisitive comment, the middle is a plus/minus, and the end is a buy or no conclusion.

## Cut it off
- No greetings, no repeats, when the box is being moved, no more than a second.
- Keep every price, parameter, plus or minus, compare to other machines.
- No omission of the last sentence, no omission.

## Subtitles
- Two or three letters at a time, narrow flowery (Oswald 700) 1/4 of the way down the frame, slightly bouncing in.
- Number and unit ("7 million", "5000 mAh") self-painted purple #A78BFA.

## Zoom
- Push lightly 1.08 x for 1.4 seconds when the speaker is lifting the product up or saying a large plus/minus. 5-10 times per minute, with an interval of ≥ 4 seconds.

## Painting
- The price: `price_tag` it's time to say the price `label` The guy says old price and new price `old`.
- Specifications (battery, RAM, screen and weight): `spec_table`, the current line after the word, up to six lines.
- Compared to competitors by a number of criteria: `compare`, `winner` it's like a compliment.
- The plus/minus list is continuous: `checklist` (`ok: true` plus, you know, `ok: false` I'm not sure.
- End of clip one `sticker` in conclusion, in his concluding remarks:
  - "DO NOT BUY" when the speaker clearly recommends it,
  - "FLAG" when someone compliments but has a big negative or disparaging,
  - "Buy it" when someone says don't buy it.
  - Speakers who don't conclude do NOT stick stickers, write reasons in notes.
Say "more than 7 million" and the label says 7 million, not 7.2.

## The sound
- Self-tagging code: "swoosh" when the sign is in, "stamp" when the price stamp and sticker are pressed, "tick" every line of the checklist.
- You add no more than two pops when you open the box or unpack.

## The music
- "playful" (marimba) −24 dB, low when speaking.

## Control yourself
- There's a price_tag if you say the price.
- The last sticker matches the speaker's conclusion.
- The graphic does not overwhelm the product you are holding in your hand.
