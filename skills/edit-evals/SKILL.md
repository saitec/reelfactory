---
name: edit-evals
description: Grade a finished reel against the bar (story, pacing, brand, craft, proof) and turn repeated notes into recipe rules, so the factory gets better with every edit. Use after any render or cut, before a draft goes to a person, and whenever a reviewer gives a note.
---

# Edit Evals

A factory without a bar just makes average stuff faster. This skill is the bar.

```
 render ─► eval_reel ─► grade 1–5 ─► ships? ── yes ─► draft for the person
                            │
                            no
                            ▼
                     one note, the useful one ─► log_note ─► seen twice? ─► rule in §11/§12
```

## Grade it

1. `eval_reel` with the job id or the mp4. The machine fills in size, fps, length, audio,
   a/v match and loudness. Craft starts from those numbers.
2. Watch it. Score story, pacing, brand and proof against `evals/rubric.md`. Be honest. A 3 ships.
3. Anything under 3 goes back with one note. Not ten. The one that would make it better fastest.
4. For footage cuts, run it with `deep: true` plus `source` and `timeline`, so lip sync gets checked cut by cut.

## Make the note count

Every note a person gives, and every note you give yourself, goes through `log_note` with the style id.

- A mistake is a `dont`. "Don't open on the logo."
- A test is a `check`. "Is the first word on screen by 0.3 s?"

When `log_note` says a note is ready (same note, same style, twice), ask the person once if it
should become a rule. On a yes, `log_note` with `promote: true`. It lands in the style recipe,
and the next reel starts with it already applied.

## Don't

- Don't inflate scores to get something out the door. The point is a bar that means something.
- Don't promote a note the person hasn't agreed to.
- Don't grade proof as fine if a claim on screen has no source. Proof is the line that protects the brand.
