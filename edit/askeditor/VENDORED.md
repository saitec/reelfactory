# Copied from AskEditor (MIT)

- The source: https://github.com/AskEditor/ai-video-editing-skills, commit `e20000b262fb5f2b7e0e87f9354d44bc00e545ca` (expired November 28, 2026)
- Licensed under the MIT license`LICENSE`, © AskEditor). Font OFL 1.1 (each font has `OFL.txt` the model is loaded at installation, each model retains its own license (`NOTICE.md`).
- What was copied: the `fx/core/` modules that `edit/py/reeledit.py` reaches (17 unreachable ones, plus `fx/run.py` and `fx/meta.py`, were removed in the unslop pass; the import graph is walked from reeledit.py, fonts.py, `-m fx.core.models` and the three effects), `fx/effects/{__init__,options,clean_cut,captions,qc_check}.py`, `effects/{clean-cut,captions,qc-check}/effect.json`, `fonts/`, `requirements.txt`The other 38 effects are not recorded.
- ReelFactory is calling this line `edit/py/reeledit.py` (not through `fx/run.py`).

## Where ReelFactory fixed it (marked) `[ReelFactory]` in the code)
1. `fx/core/words.py`
   - The language and the model of transcription derived from environmental variables: `FX_LANG` (vd `vi`), `FX_WHISPER` (vd `large-v3`), `FX_DEVICE` (`auto|cuda|cpu`If not set, it stays the same as original`small.en`English, CPU).
   - Run the GPU with CUDA: `cuda_libraries()` load the cuBLAS/cuDNN DLL from the wheel `nvidia-*` (Windows); Linux is used `LD_LIBRARY_PATH` do `edit/env.mjs` set; macOS is running the CPU.
   - Cache the key`model_key`It's a model plus language, so changing the model is copying.
   - Not with bait`initial_prompt`(Whispering in Vietnamese)
   - Vietnamese buffer (uhm, umm, uhm, uh, humm); the whisper or fabrication ("subscribe"...) is dropped at first hearing.
   - Recording the real whisper device`DEVICE`: `cuda float16` or `CPU int8 (reason)`) into the text cache (`device`), so that the Edit log sees when the GPU silently crashes into the CPU.
2. `fx/core/text.py`: khi `FX_LANG=vi`, the Poppins faces (without Vietnamese characters) are drawn in Vietnamese Pro Be (OFL), by `node edit/setup.mjs` combined magnet `engine/fonts`.
3. `fx/core/models.py`Additional commands: `fetch-vision` (only loading face/person model; voice model due to `FX_WHISPER` lo).
Four, all of them `read_text()` let's get this straight `encoding="utf-8"`Also, ReelFactory always runs Python with `-X utf8` / `PYTHONUTF8=1` because Windows default cp1252 breaks the Vietnamese characters in places `write_text()`.
5. `fx/core/video.py`: `FrameWriter` read `FX_VCODEC_ARGS` (list of JSON parameters ffmpeg, etc `h264_nvenc`) instead of libx264 when Node sets (`edit/encoder.mjs`); if not set, keep libx264 as the original.
