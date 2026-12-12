# boring-tools, vendored

`cut/boring-tools/` is a copy of **boring-tools** by Brooke Lacey.

- Source: https://github.com/brookejlacey/boring-tools
- Our fork: https://github.com/saitec/boring-tools (tracks upstream; pull from it when updating)
- Commit: `a881de22c9bd6ac20b97bd07646f94fcdf661aa4` (2026-11-22, "check-sync: judge picture on the exact crop, pixel for pixel")
- License: MIT, © 2026 Brooke Lacey. The full text sits in `cut/boring-tools/LICENSE` and stays with the code.

## What we changed

Kept it close to upstream on purpose, so pulling a newer version stays a copy-paste job.

- Dropped `.github/` (their CI runs on their repo, not ours).
- `scripts/caption-burn.py`: added `--x264` and `--crf`. Upstream always encodes with
  `h264_videotoolbox`, which only exists on a Mac. With `--x264` it encodes with libx264,
  B-frames off, same as `assemble-cuts.py --x264`. Default behaviour is unchanged.

Everything else is byte for byte.

## How ReelFactory calls it

Never directly. `cut/cut.mjs` is the bridge: it checks the machine (`cut doctor`), builds one
venv inside `cut/.venv` from the hash-pinned `requirements.lock` (`cut setup`), and runs only
the tools on its allowlist. The CLI (`node cli.mjs cut …`) and the MCP server (`cut_tool`,
`cut_doctor`, `eval_reel`) both go through it.

## Updating

```bash
git clone https://github.com/saitec/boring-tools /tmp/bt   # sync the fork with upstream first
rm -rf cut/boring-tools && mkdir cut/boring-tools
(cd /tmp/bt && git archive HEAD) | tar -x -C cut/boring-tools && rm -rf cut/boring-tools/.github
# re-apply the caption-burn patch above, bump the commit in this file
node cli.mjs cut doctor
```
