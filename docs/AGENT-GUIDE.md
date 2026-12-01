# Connect the A.I. Agent to ReelFactory

This document shows how Claude, ChatGPT/Codex can create their own videos using ReelFactory, time edits, and push the video to Google Drive.
No coding, just step by step, copy and paste the exact block of code.

Documented machine: Windows 11, ReelFactory is located at `F:\Video AI`The other plane's changing this route.

---

## 1. The whole thing

I'm going to be a little more specific

(If the viewer does not show SVG, open [PNG map](img/flow.png).)

- **Agent** the one you're chatting with is Claude Desktop, Claude Code, Codex CLI.
- Agent called ReelFactory through one of three ports:
  - **MCP**The agent sees ReelFactory as a toolkit.
  - **CLI**The agent executes the command `node cli.mjs …`.
  - **REST**Call the web `http://127.0.0.1:4400/api/...`- Use it for the script.
- ReelFactory created the scene, rendered it to 1080 x 1920 MP4 and copied it **output directory**Pointing this folder to Google Drive is a video uploaded to Drive.
- It's all on your computer `127.0.0.1`The other phone's not picking up.

## 2. Get ready (do once)

The first is Node 22+, ffmpeg, Google Chrome.
2. Open with PowerShell:
   ```powershell
   cd "F:\Video AI"
   npm install
   ```
Open the app:
   ```powershell
   npm start
   ```
   Open the browser to **http://127.0.0.1:4400**.

![ReelFactory template, sample 009 is being selected]

Click the ▶ button on the photo to view the original video of the pattern.

### File `.env` (in `F:\Video AI\.env`)
Open it with Notepad
```ini
# Lock the Claude API, so the app writes itself.
ANTHROPIC_API_KEY=...

# Output directory: rendering finished copying MP4 into here (see item 6)
OUTPUT_DIR=G:\My Drive\ReelFactory

# Optional: model writing scene · model viewing photo preview
GEN_MODEL=claude-haiku-5-5
REVIEW_MODEL=claude-opus-5-5
```
Not sending the file `.env` I don't lock up my chat with the agent.

---

## 3 The Claude connection

### 3a. Claude Desktop
First, open the Claude Desktop **Settings** → **Developer** → **Edit Config**It opens the file:
   `%APPDATA%\Claude\claude_desktop_config.json`
2 (if the file already exists) `mcpServers` so we're just adding blocks `"reelfactory"` in the house:
   ```json
   {
     "mcpServers": {
       "reelfactory": {
         "command": "node",
         "args": ["F:\\Video AI\\mcp\\server.mjs"]
       }
     }
   }
   ```
   Note: in JSON, the symbol `\` it's got to be double `\\`.
Turn off Claude Desktop and re-open.
In the chat box, click on the tool icon **reelfactory** with eight tools, it's done.

(This document does not include a snapshot of the installation window for Claude/ChatGPT, as it cannot capture any other proprietary app interface on this machine

### 3b. Claude Code
Run a command in PowerShell:
```powershell
claude mcp add --scope user reelfactory -- node "F:\Video AI\mcp\server.mjs"
```
Check it out
```powershell
claude mcp list
```
You see? `reelfactory: ... ✓ Connected` in Claude Code, you type `/mcp` I can see that.

## 4. Connect to ChatGPT/Codex

### 4a
Open the file `%USERPROFILE%\.codex\config.toml` (not yet created), add:
```toml
[mcp_servers.reelfactory]
command = "node"
args = ["F:\\Video AI\\mcp\\server.mjs"]
startup_timeout_sec = 30
tool_timeout_sec = 180
```
Reopen the Codex, type `/mcp` let's see `reelfactory` I've got it.

### 4b. ChatGPT app (desktop/web)
To be clear: at the time of writing (November 2026) ChatGPT only accepts MCP **remotely through the https address**It's not running `node …` lumReels are purposely listening `127.0.0.1` I haven't opened the ChatGPT app yet to try again.
If you want to use ChatGPT:
- Use it **Codex CLI** The Codex runs on your computer, so you should call MCP.
- Or you can use ChatGPT to write content, and then paste it into the content box on your web app.
- Or for an agent running on the machine called CLI/REST (section 7).

## 5. What to say to the agent

When you're done, speak normally

> Make a video of the 009 model: spend $3 million per month on index funds, assumed 10% interest per year, 20 years what is it.

> List ads that match your financial app ad, select one and then create an 8-second Lumfin demo video.

> Make a sample video 042 on three saving habits, **I'll see you tomorrow at 7:00** I'm building.

> Mode agent for the 009 model, preview, edit to resemble and then render.

The agent will use the tools:
| Tools | What? |
|---|---|
| `list_templates` | Search patterns by group/keyword, difficulty |
| `get_template` | Read the style guide of the pattern + scripting rules |
| `rewrite_script` | Rewrite the raw content into a script that matches the contents of the template + duration (metric, channel name, CTA). Takes 20-90 seconds |
| `create_video` | Creating jobs. `auto` = self-built app; `agent` = agent writes the scene himself. `durationS` 3 seconds → 10 minutes`90` or `"1:30"`By default, eight `runAt` I'll make an appointment |
| `submit_scene` | The agent submits the HTML scene |
| `preview_job` | Take 16 frames for the agent to see, with original sample photos to compare |
| `render_job` | Out the MP4, out the output folder |
| `get_job` / `list_jobs` | See the status, errors, costs |
| `list_packs` / `inspect_pack` | See sample package `.reelpack` I've installed the reference code `tac-gia.ten-goi/slug` used for `create_video`, `edit_video`Check a package file on the machine. **No tool to install the package**: the user clicks "Import Package" on the app |

Videos longer than 60 seconds: AI splits into multiple scenes of 6-10 seconds in succession, rendering is more time-scaled (8 second videos take 20-60 seconds to render, so 1:30 takes about 4-11 minutes) and costs more tokens.

`auto` I'm using the Claude API. `agent` I'm using your own Claude/ChatGPT package to write scenes, just render apps.

##6 Go to Google Drive by yourself

1. Fishing **Google Drive for Desktop**The drive is present as a drive, usually `G:\My Drive`.
2. Create a directory, for example `G:\My Drive\ReelFactory`.
3. Trong `.env` added:
   ```ini
   OUTPUT_DIR=G:\My Drive\ReelFactory
   ```
Close the app (Ctrl + C) `npm start` I'm going back.

Every rendered video is copied into it with the name `<ngày>-<template>-<vài chữ đầu content>.mp4`For example, `2026-11-27-009-moi-thang-bo-3-trieu-vao-quy-chi-so-lai.mp4`ReelFactory does not store any passwords or Google tokens.

## Seven, time to build

Way 1: Right in the app
On the web: filling in content, oh **See you on set** select the time, press **See you on video**.

![Content form: self-type duration 1:30 with long video warning, time box 7:00 am tomorrow]

Oh, my God **Duration** receiving the number of seconds (`90`) or minutes:seconds (`1:30`, `10:00`), from 3 seconds to 10 minutes; 8s/15s/30s/60s button for quick selection.

The button **Rewrite the script** (Content box): The AI places the content you type in the correct box of the template you're selecting and the length of time it takes to enter, keeping metrics, channel name, CTA **Use this one** (click) **It's a job** to get the old one back.

[Reprinted from model 009, 15 seconds]

Job is now labeled **I have an appointment** by the time it's time, the app will be self-contained.

![Job list: status, player, cost](img/ui-danih-sach-job.png)

By order:
```powershell
node cli.mjs make --template 009 --content "content"... at "2026-11-28T07:00"
```
It's on machine time `create_video` with `runAt`.

Tip: Date with `--mode agent`, agent submits the scene first (`submit_scene`), until now the app just rendered and copied to Drive.

### Way 2: Windows Task Scheduler (when the app is not on)
The order `node cli.mjs run-due` let Windows call it every five minutes.

**Quick, one order** (PowerShell):
```powershell
schtasks /Create /TN "ReelFactory run-due" /SC MINUTE /MO 5 /F /TR "\"C:\Program Files\nodejs\node.exe\" \"F:\Video AI\cli.mjs\" run-due"
```

**Or click the mouse:**
1. Open the Start, type **Task Scheduler**Open it up.
2. Right click **Create Task…**
3. Tab **General**: Name `ReelFactory run-due`. Select *Run only when user is logged on* (required for Chrome and Drive).
4. Tab **Triggers** → **New…** → *Daily*, tick **Repeat task every: 5 minutes**, *for a duration of: Indefinitely* → OK.
5. Tab **Actions** → **New…**:
   - Program/script: `C:\Program Files\nodejs\node.exe`
   - Add arguments: `cli.mjs run-due`
   - Start in: `F:\Video AI`
6. Tab **Conditions*** Start the task only if the computer is on AC power*
7. OK. The mouse has to do the task **Run** the last run result column is `0x0` I can run.

The app is running fine. Two parties are competing for a job and only one side is running (it's locked in the job folder).

## 8. Calls with CLI/REST

```powershell
node cli.mjs templates # which template to use
node cli.mjs rewrite --template 009 --content noidung.txt --duration 30 # in the script is rewritten
node cli.mjs make --template 009 --content noidung.txt --mode agent --duration 1:30
# → print the PROMPT.md path; agent writes jobs\<id>\scene\index.html
node cli.mjs render <jobId>                   # preview + MP4 (+ copied from OUTPUT_DIR)
node cli.mjs list
```
REST (app is on):
```powershell
$body = @{ templateId="009"; content="…"; mode="agent"; runAt="2026-11-28T07:00:00+07:00" } | ConvertTo-Json
Invoke-RestMethod -Method Post http://127.0.0.1:4400/api/jobs -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($body))
```
| The order | The work |
|---|---|
| `GET /api/templates` | sample list |
| `POST /api/jobs` | creating jobs `{templateId, content, durationS, mode, runAt}` (`durationS` 3-600 or `"1:30"`) |
| `POST /api/rewrite` | rewrite the script `{templateId, content, durationS}` → `{script, notes, engine, usage}` |
| `POST /api/jobs/<id>/scene` | submitted `{html, brief}` |
| `POST /api/jobs/<id>/preview` | I'm going to create a preview.jpg |
| `POST /api/jobs/<id>/render` | render MP4 |
| `GET /api/jobs/<id>` | state + log |

## 9. Mistakes or encounters

| See what? | Why? | What? |
|---|---|---|
| Claude Desktop does not see `reelfactory` | Incorrect JSON or app not fully turned off | The mark `\\` and a comma, exit the app from the watch tray and open it again |
| `spawn node ENOENT` | The machine doesn't see the command `node` | The exchange `"command"` the city `"C:\\Program Files\\nodejs\\node.exe"` |
| The agent rendered too late | Render longer than ~110 seconds (busy) | Render still runs in the background, even when you turn off the agent `get_job` I'll be back in a minute |
| `preview_job` timeout | The machine is rendering multiple videos, previews must be in a queue (up to 3 at a time) | Wait and call back `tool_timeout_sec = 180` as in item 4a |
| Job deadline is not running | App is off and no Task Scheduler | Turn it on `npm start`, or do item 7 in two ways |
| There are no files in Drive | Not booked `OUTPUT_DIR`, or have not restarted the app | Corrected `.env`I turned off the app `npm start` the log job has the line "OUTPUT_DIR was copied" |
| `Font off the list: "X"` | No scene with machine font | Switching the font tables in `engine/AUTHORING.md` section 4 |
| Line `FONT_FALLBACK …` trong log | There are no font characters (▲, →, ★...) | Draw symbols in SVG, or change the font |
| `Call the network when rendering is prohibited` | Uploading files from the Internet | Use only `./lib/...` |
| `the host is invalid` (421) | Call with a different machine name or IP | Use only `127.0.0.1:4400` or `localhost:4400` |
| The "Claude API" mode is blurred on the web | Not yet `ANTHROPIC_API_KEY` trong `.env` | Add key, restart the app; or use "External Agent" |
| Gate 4400 is taken | The app is running in another window | Close that window, or run `$env:PORT=4410; npm start` |

The narrow browser window, the interface itself is a column, button **Setting up video** it's at the bottom:

![interface in narrow window](img/ui-phone.png)
