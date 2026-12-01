---json
{
  "id": "ban-tin-nhanh",
  "name": "Fast news",
  "nameEn": "Quick news",
  "summary": "Breakfast news: the news bar runs underneath the frame, fast paced",
  "summaryEn": "Breaking news: ticker bar captions, fast pace",
  "version": 1,
  "order": 9,
  "pause": 0.18,
  "cutFillers": true,
  "captions": { "style": "ban-tin-nhanh", "maxWords": 5, "position": "lower", "font": "Barlow Condensed", "highlightsPerMinute": 8, "numbers": true },
  "look": {
    "font": "'Barlow Condensed'", "weight": 700, "size": 64, "upper": true, "color": "#FFFFFF", "hi": "#00E5FF", "karaoke": false, "cy": 0.775, "enter": "ticker",
    "box": { "bg": "#0B1E3F", "full": true, "align": "left", "stroke": 0, "tag": "TIN", "tagBg": "#E8202A" }
  },
  "zoom": { "kind": "punch", "scale": 1.08, "dur": 0.5, "minGap": 2.5, "perMinute": [12, 20] },
  "sfx": { "onZoom": null, "max": 14, "gainDb": -13 },
  "music": { "gainDb": -22, "duckDb": 10, "fadeOut": 0.8, "default": "news" },
  "graphics": {
    "accent": "#E8202A", "perMinute": [4, 10], "zoom": 1.06, "types": ["sticker", "counter", "line_chart", "bar_chart", "title_card"],
    "sfxBig": "whoosh", "sfxSmall": "pop", "sfxStamp": "glitch", "sfxTick": "tick", "sfxGainDb": -10
  }
}
---
# The news is fast

For news, updates ("gold price today", "new law from 1/7", "app X just changed fees"). Fast paced, the text runs like a television newsreel, with the viewer catching up in 30 to 45 seconds. It opens with the headline and the most important number, middle is detail, end is "how it affects you".

## Cut it off
- Cutting it: no greetings, channel introductions, retweets, comments that are not informative.
- The code silence is very short.
- Never leave out: number, effective date, name of agency/company, negative.
- Most of the news is in the order you speak, three sentences maximum.

## Subtitles
- Four or five letters at a time, narrow flowery lettering (Barlow Condensed 700, 64 px), left root on the dark blue #0B1E3F runs all the way across, near the bottom of the safe zone.
- Slide in from the left, on the left is a red "ON" box.
- Number, date, unit of the blue auto #00E5FF.

## Zoom
- Short punch of 1.08 x 0.5 seconds on each number and every news story 12 to 20 times per minute, at intervals of ≥ 2.5 seconds.

## Painting
- First word retained: `sticker` "ON" (or "OFF", "OFF" if the message is not folded), 1.5-2 seconds.
- A prime number (price, percentage, penalty rate): `counter` that's the word.
- The price changes through the graphs (yesterday, today): `line_chart`Compared to 2 to 4 sides: `bar_chart`.
- Multiple news in one clip: each story after the first `title_card`, `kicker` "TIN 2", "TIN 3", `title` summary of ≤ 28 characters.
The date is written as a word, not an extra year.

## The sound
- Code automatically "glitch" when the sticker is pressed, "whoosh" when the board comes in.
- You add "notification" at the beginning of every new story.

## The music
- "news" (news, steady + pad, 120 BPM) −22 dB, low when speaking.

## Control yourself
- The TIN sticker is in the first two seconds.
- All the numbers in the subtitles and graphics match words.
- Clip out ≤ 60 seconds; if too much, leave the background, keep the main.
