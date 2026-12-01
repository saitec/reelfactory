---json
{
  "id": "chot-don-livestream",
  "name": "Cut off the livestream sale",
  "nameEn": "Livestream sales cut",
  "summary": "Sale clips: price, discount, call to order",
  "summaryEn": "Sales clip: price, discount, call to order",
  "version": 1,
  "order": 11,
  "pause": 0.25,
  "cutFillers": true,
  "target": 40,
  "captions": { "style": "chot-don-livestream", "maxWords": 3, "position": "middle", "font": "Baloo 2", "highlightsPerMinute": 12, "numbers": true },
  "look": { "font": "'Baloo 2'", "weight": 800, "size": 96, "upper": false, "color": "#FFFFFF", "hi": "#FFB020", "karaoke": false, "cy": 0.62, "enter": "pop" },
  "zoom": { "kind": "punch", "scale": 1.18, "dur": 0.8, "minGap": 2.5, "perMinute": [10, 18] },
  "sfx": { "onZoom": "pop", "max": 30, "gainDb": -10 },
  "music": { "gainDb": -20, "duckDb": 9, "fadeOut": 1.0, "default": "upbeat" },
  "graphics": {
    "accent": "#FFB020", "perMinute": [4, 10], "zoom": 1.06, "types": ["price_tag", "sticker", "counter", "checklist"],
    "sfxBig": "whoosh", "sfxSmall": "coin", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -10
  }
}
---
# Cut the livestream sales

For clips cut from the livestream sale: you know, introductions, quotes, offers, calls for orders. In short 30-45 seconds, the viewer must remember the name of the dish, price, and order. Hook is a price quote or an attention-grabbing offer, body is something special, end is a call to order.

## Cut it off
- Long live streams: keep only the one product talk, skip reading the name of the viewer, greeting new people, answering unrelated questions, talking about other products.
- Cut out the catchphrases, from the buffer, "wait for little sister", "life lag".
- Keep the price, old/new prices, gifts, quantity left, order form.
- Never drop the promotional terms ("only today", "from two boxes") because dropping them is a false ad.

## Subtitles
- Two or three letters at a time, bold rounded (Baloo 2, 800, 96 px), slightly lower in the middle of the frame, bounces when you enter.
- Price and number, amber #FFB020.

## Zoom
- Punch 1.18x in the price sign, "off", when the seller lifts the product. 10-18 times per minute, at intervals of ≥ 2.5 seconds.

## Painting
- The price: `price_tag` in the price itself, `label` = product name ≤ 24 characters. The seller says the original price and fills it in `old` (the value of the horizontal root).
- Reduce the percentage, the amount left, the gift rate: `counter` if the seller tells you the number.
- The mail listing is as follows: `checklist` `ok: true`.
- End of clip one `sticker` the call in the command line:
  - the default is "FINAL" (16 characters),
  - the salesman on another channel says, "INBOX WITH", "GROUP WITH".
  - No call, then put on the last sentence.
- The correct price: "199 thousand" → value 199, suffix "look"; "1 million 2" → 1.2 million.

## The sound
- Code automatically appends "pop" to each zoom, "stamp" when the price stamp/sticker is pressed, "coin" when the number counts.
- You add "ding" to "give" or "freeship".

## The music
- "upbeat" −20 dB, louder than other types for session market air, lowering itself when speaking.

## Control yourself
- There's at least one price tag, matching numbers.
- Conditions remain intact in the holding area.
- Sticker calls in the last four seconds.
