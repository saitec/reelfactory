# The content factory, drawn out

The first guide was the theory. A card goes in, a finished draft comes out, and a person stands at the pass. This page shows where every one of those parts lives in ReelFactory.

Read it top to bottom. Every box is a real file or a real command.

---

## 1. The kitchen, one more time

```
   home cook                                   restaurant
   ─────────                                   ──────────
   one person                                  tickets · stations · a pass
   one prompt box                              every plate checked before it leaves
   cooks everything                            chef cooks almost nothing during service

       ┌────────┐                   ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐
       │  cook  │                   │ ticket │►│station │►│station │►│  pass  │──► plate
       │  does  │                   │  card  │ │ script │ │ scene  │ │  you   │
       │ it all │                   └────────┘ └────────┘ └────────┘ └────────┘
       └────────┘
```

ReelFactory is the restaurant. You run the pass.

---

## 2. The factory floor

```
 ╔═════════════════════════════════════════════════════════════════════════════════════════╗
 ║                                    REELFACTORY FLOOR                                    ║
 ╠═════════════════════════════════════════════════════════════════════════════════════════╣
 ║                                                                                         ║
 ║  ① CARD            ② RECIPE           ③ SCRIPT            ④ SCENE          ⑤ CHECK      ║
 ║  ┌──────────┐      ┌──────────┐       ┌──────────┐       ┌──────────┐     ┌──────────┐  ║
 ║  │ who it's │      │ guidance │       │ rewrite_ │       │ agent    │     │ preview  │  ║
 ║  │ for, what│─────►│ NNN.md   │──────►│ script   │──────►│ codes    │────►│ 16 frames│  ║
 ║  │ it does  │      │ 12 parts │       │ fits the │       │ index.   │     │ + font   │  ║
 ║  │ the refs │      │ + thumb  │       │ slots    │       │ html     │     │ check    │  ║
 ║  └──────────┘      └──────────┘       └────┬─────┘       └────▲─────┘     └────┬─────┘  ║
 ║                                            │ YOU APPROVE      │ fix            │        ║
 ║                                            ▼                  └────────────────┤        ║
 ║                                                                                │ pass   ║
 ║  ⑩ RECIPE GETS     ⑨ DRAFTS           ⑧ EXPORT            ⑦ MIX           ⑥ RENDER      ║
 ║  ┌──────────┐      ┌──────────┐       ┌──────────┐       ┌──────────┐     ┌──────────┐  ║
 ║  │ your note│      │ Substack │       │ OUTPUT_  │       │ music    │     │ headless │  ║
 ║  │ becomes  │◄─────│ LinkedIn │◄──────│ DIR /    │◄──────│ sfx      │◄────│ Chrome   │  ║
 ║  │ a rule   │      │ IG · YT  │       │ Drive    │       │ voice    │     │ 30 fps   │  ║
 ║  └──────────┘      └──────────┘       └──────────┘       │ −14 LUFS │     └──────────┘  ║
 ║       │             a person presses                     └──────────┘                   ║
 ║       │             publish. always.                                                    ║
 ║       └────────────────────────► next card starts smarter                               ║
 ╚═════════════════════════════════════════════════════════════════════════════════════════╝
```

---

## 3. Where each gate lives

```
  gate              what happens                          where in the repo
  ────              ────────────                          ─────────────────
  ① card            you write the brief                   your board, or `--content file.txt`
  ② recipe          style picked from 143                 templates/guidance/NNN.md
  ③ script          text fitted into the style's slots    generator/rewrite.mjs · rewrite_script
  ④ scene           agent writes code for the frames      generator/prompt.mjs → scene/index.html
  ⑤ check           16-frame grid + font + overflow       engine/preview.mjs · engine/fontcheck.mjs
  ⑥ render          seek every frame, encode H.264        engine/render.mjs (HyperFrames)
  ⑦ mix             synth music, sfx, voice, loudness     engine/audio/mix.mjs
  ⑧ export          copy MP4 to a synced folder           OUTPUT_DIR in .env
  ⑨ drafts          you post it. a person presses publish  your hands
  ⑩ learn           repeated notes become checks          templates/guidance/NNN.md §11 + §12
```

---

## 4. The cost ladder, in this repo

The first guide said a bad idea should die on the cheapest rung. ReelFactory puts almost every rung at zero.

```
   cost
    ▲
    │                                                          ┌─────────────┐
    │                                                          │ generated   │  only if you
    │                                                          │ video model │  add one
    │                                            ┌─────────────┤             │
    │                                            │ final render│             │
    │                              ┌─────────────┤ seconds of  │             │
    │                              │ 16-frame    │ local CPU   │             │
    │                ┌─────────────┤ preview     │             │             │
    │                │ scene code  │ free        │             │             │
    │  ┌─────────────┤ a few cents │             │             │             │
    │  │ script      │ of tokens   │             │             │             │
    │  │ free        │             │             │             │             │
    └──┴─────────────┴─────────────┴─────────────┴─────────────┴─────────────┴──►
         rewrite        write         preview        render         (optional)
```

Music, sound effects and voice all run locally. The only metered call is the model that writes the scene.

---

## 5. Why sameness never wins in this factory

Platforms now hunt networks that share templates, scripts and pipelines. A template engine fills the same boxes every time. ReelFactory writes a new scene every time.

```
   template engine                         ReelFactory
   ───────────────                         ───────────
   ┌──────────────┐                        ┌──────────────┐
   │ [ TITLE    ] │  same layout           │ recipe says: │  the agent reads
   │ [ IMAGE    ] │  same motion           │ "risograph,  │  the recipe and
   │ [ CAPTION  ] │  same timing           │  3 inks,     │  codes a NEW
   └──────────────┘  every video           │  misregister"│  scene each time
          │                                └──────┬───────┘
          ▼                                       ▼
   ▣ ▣ ▣ ▣ ▣ ▣ ▣ ▣   detectable             ◆ ▲ ● ✦ ◇ ✶ ◈ ▼   same style,
                                                              different film
```

---

## 6. Gates before money

```
   card ──► script ──► scene ──► preview ──► render ──► mix ──► drafts
              │                     │                           │
              ▼                     ▼                           ▼
         YOU APPROVE           YOU GLANCE                  YOU PUBLISH
         before any            at 16 stills                a person, every
         scene is written      before the full             single time
                               render runs
```

A note sends the card back one stage with the note attached. It never restarts from zero.

---

## 7. The loop that makes it yours

```
            ┌────────────────────────────────────────────────────────┐
            │                                                        │
            ▼                                                        │
     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌──┴──────────┐
     │  you give a │────►│ said twice? │────►│ add it to   │────►│ next scene  │
     │  note       │     │             │ yes │ §11 "don't" │     │ starts with │
     └─────────────┘     └──────┬──────┘     │ §12 "check" │     │ it applied  │
                                │ no         └─────────────┘     └─────────────┘
                                ▼
                          fix this one
```

Models are rented. Anyone can rent the same ones tomorrow. Your pile of recipes and checks is the part nobody else can rent.

---

## 8. Day one

```
   [ ] npm install && npm start
   [ ] pick one style you'd actually post
   [ ] paste one card's text, make one 8-second reel
   [ ] wire the MCP server into Claude
   [ ] set OUTPUT_DIR to a synced folder
   [ ] turn your two most repeated notes into §12 checks
   [ ] stop at drafts
```

Add the next thing only when the first one bores you.
