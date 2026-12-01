---json
{
  "id": "thong-tin-do-hoa",
  "name": "Information, many graphs and charts",
  "nameEn": "Info graphics heavy",
  "summary": "Charts, graphs, parameters are up to date",
  "summaryEn": "Price tags, charts and spec tables timed to speech",
  "version": 1,
  "order": 3,
  "pause": 0.3,
  "cutFillers": true,
  "captions": { "style": "thong-tin-do-hoa", "maxWords": 4, "position": "lower", "font": "Be Vietnam Pro", "highlightsPerMinute": 8, "numbers": true },
  "zoom": { "kind": "push", "scale": 1.06, "dur": 2.0, "minGap": 6, "perMinute": [2, 6] },
  "sfx": { "onZoom": null, "max": 40, "gainDb": -12 },
  "music": { "gainDb": -24, "duckDb": 10, "fadeOut": 1.5, "default": "chill" },
  "graphics": {
    "accent": "#FCE802", "perMinute": [6, 14], "zoom": 1.06,
    "sfxBig": "whoosh", "sfxSmall": "pop", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -11
  }
}
---
# Information, lots of charting

For clip review of hardware, price, product comparison (people talk about graphics card, price, performance, has a computer/keyboard in the frame). Short 30-60 second "news" type: each speaker figure appears as a graph (count, column chart, comparison table, parameters table, price stamp), the viewer listens to a circuit and sees the number.

## Cut it off
- Cut out all the repetition, the slang, the long-channel greeting, the line about the shoot.
- No "uh, uh, uh"... at the end of the sentence.
- Never leave out numbers, product names, units, negatives.

## Subtitles
- 2-4 letters at a time in the bottom third of the frame, white surrounded by black, digits and units accompanying ("20 million", "16GB") self-emphasized.
- Added emphasis: product name, keyword ("up", "down", "out").
- Correct the wrong product name/headphone term according to the list of proper names (vd "voltage" → "VGA", "5060T" → "5060 Ti").

## Painting
- When the speaker reads a memorable number (value, %, FPS, capacity): `counter` or `price_tag` it's time to say that number.
- When the speaker compares 2-5 products by number (price, FPS): `bar_chart`, each column pops up at the right time to mention that product.
- Comparing two products by multiple criteria: `compare` (A versus B), the current trend in terms of criteria.
- When listing the parameters (VRAM, pulse, power, bus): `spec_table`, the stream rises with words.
- When calculating price changes through milestones (before/now/future): `line_chart`.
- When listing reasons/advice: `checklist`, tick slowly at will.
- When we get to the big idea (Reason 1, Reason 2): `title_card` it's short.
- Strong, short remarks: `sticker`.
- The number must be the same as you say it, so if you say 9 1/2 it's 9.5 million, and if you say 22-23 it's that distance in parentheses.
- All numbers are in the user unit (million, %, GB, FPS...): "thirty million", not "thirty". The speaker omits the unit that the previous/following sentence is referring to, and writes it down (self-complete code if missing).
- The number of uncertain listeners (low probability, different playback, wrong unit) the code does not print on the graphic, only notes for the viewer.
- No gaps: at least one second between two large graphs, not every sentence has a graph.

## Zoom and sound
- Zoom slightly (1.06 x) when the graphic is enlarged (self-adding code); additionally very little zooming.
- Big graphics with "whoosh", numbers/stamps with "pop"/"stamp", checklist of "tick" each idea (self-added code).
- The lofi is below the voice, lowering itself when speaking.

## Control yourself
- Each graph has a number, the speaker said that number (or wrote "prefix").
- No graphics, no subtitles, no writing.
