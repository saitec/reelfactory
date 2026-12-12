---
name: footage-cut
description: Edit someone's own talking-head footage as text with ReelFactory Cut (boring-tools inside). Use when a person hands over raw takes, a phone recording or a screen recording and wants a clean cut, captions, reframes or brand cards, measured and verified instead of eyeballed.
---

# Footage Cut

The edit is a text file. That's the whole trick.

`cuts.tsv` says which bits of which take stay. `timeline.tsv` is the same thing snapped to the
frame grid. Every tool reads one of those and writes the next. So an agent can edit video the
way it edits code: change a line, re-run, check the diff.

```
 raw takes ─► vad-spans ─► speech-spans ─► take-cutlist ─► cuts.tsv
                                                              │
     ┌────────────────────────────────────────────────────────┘
     ▼
 face-track ─► eyeline ─► subject-bounds ─► assemble-cuts ─► timeline.tsv + cut.mp4
                                                              │
     ┌────────────────────────────────────────────────────────┘
     ▼
 broll-screens ─► wall-graphics ─► caption-burn ─► verify ─► check-sync ─► draft
```

Run any step through ReelFactory, so the venv and models are always the right ones:

```
node cli.mjs cut doctor                 # first, always
node cli.mjs cut run vad-spans raw.mp4
node cli.mjs cut run assemble-cuts …    # add --x264 off a Mac
node cli.mjs cut verify out/*.mp4
```

From an agent, the MCP tools are `cut_doctor` and `cut_tool`.

## Before you touch footage

1. `cut_doctor`. If it isn't ready, tell the person the exact fix lines. `cut setup` is theirs to run.
2. Read `cut/boring-tools/SKILL.md` once. It holds the failure modes someone already paid for.
   Don't re-learn them on this footage.

## The rules that don't bend

- **Measure, never type.** Every number in a cut comes from a tool. No guessed timestamps.
- **Fix it in the source once.** A bad cut gets fixed in `cuts.tsv`, then everything downstream re-runs.
  Never patch the rendered file.
- **Never cut from a restarted take.** If they started the line again, the earlier attempt is dead.
- **Every claim on screen is checkable.** Cards and captions only say what the person said or what a source says.
- **Nothing is finished until it verifies.** `verify` and `check-sync` both pass, or it isn't a draft.
- **Report, don't ask.** Make the call, then say what you did and why in one line per decision.

## Off a Mac

boring-tools leans on Apple's media engine. On Linux or Windows:

- `assemble-cuts --x264 --soft-decode`
- `caption-burn --x264` (a ReelFactory patch, see `cut/VENDORED.md`)
- `wall-clean` and `blur-background` still want videotoolbox. Run those on a Mac, or skip them.

## After the cut

Hand it to **edit-evals**. A cut that verifies is clean. That doesn't make it good.

## Reporting

Short. What got cut and why, what got reframed, which checks passed with their numbers,
and the path to the draft. If something failed, the failing line from `verify` or `check-sync`, as is.
