---json
{
  "id": "top-danh-sach",
  "name": "Top N",
  "nameEn": "Top N list",
  "summary": "\3" way...\", \"5 error...\": tag #1 #2 #3, the final summary,
  "summaryEn": "\"3 ways…\", \"5 mistakes…\": #1 #2 #3 cards, recap at the end",
  "version": 1,
  "order": 6,
  "pause": 0.3,
  "cutFillers": true,
  "captions": { "style": "top-danh-sach", "maxWords": 2, "position": "lower", "font": "Bungee", "highlightsPerMinute": 8 },
  "look": { "font": "'Bungee'", "weight": 400, "size": 78, "upper": true, "color": "#FFFFFF", "hi": "#FF2E93", "karaoke": false, "cy": 0.74, "enter": "slide-left" },
  "zoom": { "kind": "punch", "scale": 1.15, "dur": 0.6, "minGap": 3, "perMinute": [8, 15] },
  "sfx": { "onZoom": "swipe", "max": 24, "gainDb": -11 },
  "music": { "gainDb": -23, "duckDb": 10, "fadeOut": 1.0, "default": "retro-8bit" },
  "graphics": {
    "accent": "#FF2E93", "perMinute": [4, 10], "zoom": 1.08, "types": ["title_card", "checklist", "counter", "sticker"],
    "sfxBig": "whoosh", "sfxSmall": "pop", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -11
  }
}
---
# Top N

Give me a clip that lists three ways, five errors, four apps. The viewer counts items, so the order number must be clearly visible each time. It opens with a subject statement and the number N, in the middle is each item in order, at the end is the summary or most memorable item.

## Cut it off
- Leave the greeting, channel introduction, recap, from the buffer.
- Each item retains: item name + 1-2 explanatory sentences.
- Never leave out the number sequence ("second is", "last resort") because the graphics stick to it.

## Subtitles
- One or two letters at a time, Bungee, bottom frame, slide to the right.
- Keyword #FF2E93: item name, number.

## Zoom
- Punch 1.15 x short (0.6 seconds) in the first letter of each section and in the stronger word in the explanatory part. 8-15 times per minute, spaced ≥ 3 seconds apart.
- Zoom in on the graphics card. The code surrenders to the graphics.

## Painting
- One each `title_card`, `at` = the first word of the speaker ("first", "number one", "way 1"), `until` = the end of a sentence with the item name.
  - `kicker`"#1, #2", #3"... in the order you say it.
  - `title`: item name ≤ 28 characters, spelled out ("No purchase of contribution").
- The item has a memorable number: `counter` small in that very digit, no title_card.
- End of clip one `checklist` summary, each idea being a title of an item (≤ 30 characters), `ok: true`.
  - Did the speaker repeat the items: `word` every thought is a word of reminder.
  - The speaker doesn't repeat: put the checklist on the last sentence, `word` the words of the sentence are evenly spaced, at least 0.4 seconds apart.
- Clip "wrong/shouldn't" and checklist `ok: false` (X)
The number on the card must match the word, and if the speaker counts backwards (#5 → #1) then the card counts backward.

## The sound
- Code automatically "swipe" at each zoom, "whoosh" when title_card is entered, "tick" every checklist idea.
- You add "success" to the last word of a clip if it's positive advice.

## The music
- "retro-8bit" is −23 dB.

## Control yourself
- Enough N title_card tags for N items, no missing, no matching numbers.
- The last checklist is in the same order as the card.
- There are no two big paintings.
