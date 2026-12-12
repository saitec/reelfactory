# The bar

A factory that can't tell good from bad just makes more bad, faster. So every reel gets
graded before it ships. Same five lines every time. Same scale. Written down, so next week
can beat this week.

Score each line 1 to 5. A 3 ships. Under 3 goes back with a note. One note, the most
useful one, not a list of ten.

## Story

Does it say one thing, and is that thing worth saying?

- The first second gives a reason to stay. A face, a claim, a question, a weird image.
- One idea. If you need "and also", it's two reels.
- It ends on purpose. A payoff, a turn, a line that lands. Not a fade.
- 1 is "I don't know what this was about". 5 is "I'd send this to someone".

## Pacing

Does it move at the speed of the idea?

- No dead air. No breath before the first word.
- Cuts land on beats or on words, never in the middle of one.
- Nothing hangs longer than it needs to. Nothing flashes too fast to read.
- 1 is "I scrubbed ahead". 5 is "I didn't notice the time".

## Brand

Would someone who knows the brand know it's theirs with the sound off?

- Colours, type, logo use and voice match the brand file.
- It sounds like the person, not like a template.
- Nothing on screen that the brand would never say.
- 1 is "could be anyone". 5 is "only they could have made this".

## Craft

Is it technically clean?

- Right size and ratio for the platform. Safe zones respected.
- Audio and picture line up, cut by cut. Loudness around −14 LUFS.
- Captions match the words, spelled right, readable on a phone.
- This line is mostly measured. `eval_reel` fills the numbers in. You judge the rest.

## Proof

Can every claim on screen be checked?

- Numbers, quotes and names come from a real source.
- Nothing made up to sound impressive.
- If a claim can't be checked, it comes out. Not reworded. Out.
- This is the line that protects the brand. It doesn't bend.

## Turning notes into rules

The grade is the start. The note is the point.

1. Log the note with `node cli.mjs note <style> "<note>"`.
2. When the same note shows up twice for the same style, it stops being a note.
   It becomes a rule. `node cli.mjs note <style> --promote` writes it into the
   style recipe, §11 for a "don't", §12 for a self-check.
3. The next reel starts with that rule already in. That's how the factory gets better
   every time you use it, and not just faster.
