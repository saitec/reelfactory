# The content factory, and why ReelFactory looks like this

Editing is going the way code went. First the tools helped you type faster. Then they started
doing the typing. Now the job is building the thing that does the typing, and keeping it honest.

Riley Brown put it well in [Content Factories and the Rise of Agentic Editing](https://x.com/rileybrown/status/2122427603089068117).
A timeline is just a list of instructions. Cut at this second, hold that shot, put a card on top. So an edit is
really a text file. And once it's text, an agent can write it, read it back and fix it. Premiere
starts to look like an IDE. The 10x editor stops pushing clips around and starts building
factories.

Hiten Shah added the part most people skip, in [this post](https://x.com/hnshah/status/2122728748139302996).
AI video needs evals. A factory should get better with every edit, and that only happens if
you set a bar. For story, for pacing, for brand. Without one you just get more average stuff, faster.

Kyle Salazar filled in the input side, in [Hybrid Won't Matter](https://x.com/eattheethos/status/2126686801016553749).
A prompt is a script, and a script was never the whole film. On a set, every department owns
one piece. Wardrobe, light, camera, the actor's read. Then it all meets on the day. A prompt asks
one model to solve all of it in one paragraph, and that's where the weird stuff comes from.
His fix is to show, not tell. A phone clip for the camera move. Photos for the face. A sketch
for the room. The model becomes a factory that processes references.

That's the whole design of ReelFactory now.

## What it means in the repo

**Edits are text.** Generated reels were always text: a style recipe in, an HTML scene out.
Now your own footage is too. `cut/` carries [boring-tools](https://github.com/brookejlacey/boring-tools)
by Brooke Lacey, which turns raw takes into `cuts.tsv` and `timeline.tsv`. Change a line, re-run,
look at the diff. See `skills/footage-cut`.

**Nothing ships unmeasured.** `node cli.mjs cut verify` checks frame counts, a/v drift and size.
`check-sync` checks lip sync cut by cut. If it doesn't verify, it isn't a draft.

**There's a bar.** `evals/rubric.md` grades every reel on story, pacing, brand, craft and proof.
One to five. A 3 ships. `node cli.mjs eval <job>` measures what a machine can and leaves the rest
for a person or an agent to score. See `skills/edit-evals`.

**Notes become rules.** Every review note gets logged against the style it was about. The second
time the same note shows up, `node cli.mjs note <style> --promote` writes it into that style's
recipe. §11 for a don't, §12 for a self-check. The next reel starts with it fixed. That's the
"gets better with use" part, and it's the part that compounds.

**References, one per department.** A card doesn't carry one long paragraph of vibes. It carries
a reference per job: the story (the script), the look (stills or the brand kit), the move (a
phone clip), the voice (a sample read) and the pace (a reel you love). Each reference owns one
decision, so no single prompt has to hold everything. See the card in `skills/factory-loop`.

**A person sits in the middle.** Face, voice, story and taste come from someone real. The factory
amplifies whatever you put in. Put nothing in and you get nothing out, just more of it. The gates
in `skills/factory-loop` mark the spots that person stands at.

**One story, every format.** One cut plan feeds 15, 30 and 60 second versions, 9:16 and 16:9.
`wall-graphics` schedules cards off cut labels, so the brand cards move with the edit instead
of being re-timed by hand.

## The loop, end to end

```
 card ─► script ─► scene or footage cut ─► render ─► verify ─► eval ─► draft ─► person
   ▲                                                              │
   └──────────── note seen twice becomes a rule in the recipe ◄───┘
```

The factory isn't the renders. It's the loop. Every pass through it should leave the next pass
a little better than this one.
