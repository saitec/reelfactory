---
name: factory-loop
description: Run one content card through the whole content factory with ReelFactory, gate by gate, and stop at drafts. Use when someone hands over a card, a brief or a list of topics and wants finished reels waiting for review.
---

# Factory Loop

One card in. Finished drafts out. A person stands at the pass and nothing ships without them.

```
 ┌──────┐   ┌────────┐   ┌────────┐   ┌────────┐   ┌────────┐   ┌────────┐   ┌────────┐
 │ card │──►│ style  │──►│ script │──►│ scene  │──►│preview │──►│ render │──►│ drafts │
 └──────┘   └────────┘   └───┬────┘   └────────┘   └───┬────┘   └────────┘   └───┬────┘
                             │ GATE 1                  │ GATE 2                    │ GATE 3
                             ▼                         ▼                           ▼
                        person okays              person glances              person
                        the words                 at 16 stills                publishes
```

## The card

A good card is short. It says who the piece is for, what it should make them do, the format and the references. If something is missing, ask once. Guesses are where average work comes from.

Split the references by department, the way a film crew splits the work. One reference owns one decision. Text only fills the gaps a picture can't.

```
   story   the script, or the one line the piece must land
   look    stills, the brand kit, a frame you want to match
   move    a phone clip of the camera move, or a sketch of it
   voice   a sample read, so the delivery isn't the average one
   pace    a reel whose rhythm you want, cut for cut
```

A missing department is fine. Say so on the card, so nobody fills it with a guess.

## The loop

1. **Style.** Use the **reel-factory** skill to shortlist up to three styles. Never use a style twice in a row for the same channel.
2. **Script.** `rewrite_script`. Stop at **gate 1**. Show the words. Wait for a yes or a note.
3. **Scene.** `create_video`, then either let the app write the scene or use **scene-author**.
4. **Preview.** `preview_job`. Stop at **gate 2**. Post the grid. A note sends the card back one stage with the note attached. It never restarts from zero.
5. **Render.** `render_job`. Set music and voice with `set_audio` if asked.
6. **Drafts.** Put the MP4 where the person reviews drafts. Stop at **gate 3**. Never press publish. Never message anyone.

## Keep a ledger

Write every style id, music mood and hook used per channel into a ledger file. Read it before the next card. The ledger is how you stop the same hook and the same style showing up every day.

```
   date        channel   card                     style  music     hook
   2026-12-02  @5aitec   content factory part 2   062    upbeat    "Slop is profitable."
```

## Close the loop

When the person gives the same note twice, write it into the style recipe: §11 "Don't" for a mistake, §12 "Self-check" for a test. The next card starts with the note already applied.
