"""The core every effect shares (ReelFactory keeps only the modules edit/py/reeledit.py reaches).

- video.py:   frames and sound in and out through ffmpeg pipes, at the clip's own frame rate.
- hdr.py:     HDR footage (HLG or PQ, what phones film) turned into ordinary SDR as it is read.
- audio.py:   the speech envelope that finds pauses, and joins that never click.
- loudness.py: a finished mix measured and set with ffmpeg's two-pass loudnorm, peaks limited first.
- words.py:   word times, cached next to the clip as JSON.
- moments.py: the word or line an effect sets by itself: what the speaker took back (a word replaced,
              a first attempt said again, an aside) is never it, and how strong each word and line is.
- asides.py:  the sentences where the speaker talks about the recording ("testing, testing", "give
              me a second"), not to the viewer: clean-cut cuts them, and no picker sets one.
- face.py:    a face box per frame, smoothed, cached next to the clip.
- person.py:  a person mask per frame, soft-edged, cached next to the clip.
- layout.py:  the safe zone and placing text clear of the face.
- text.py:    fonts and drawing words.
- phrasing.py: which words share a caption card, cut where a reader expects; every caption uses it.
- compose.py: laying images over frames, and behind the person.
- timeline.py: which source seconds are kept, where they land in the output, and where the picture
              stops for a moment (a freeze) before playing on.
- framing.py: the output's shape and size, and a window that follows the face calmly (it holds, then
              glides; it cuts where the clip cuts); or the whole picture fitted over a blurred copy.
- clip.py:    one clip with everything above found once and kept.
- render.py:  the whole video, or a few stills, drawn by the same code.
- models.py:  the model files, pinned by checksum; paths.py: where things live.
"""
