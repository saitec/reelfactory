// "claude" mode: run Claude Code headless (claude -p) in the job directory with restricted permissions.
// DO NOT use the flag to bypass permissions. Run key (by default, see engine/sandbox.mjs restrictMode): Read/Write/Edit only in
// job directory (./**) and a valid preview command; env does not carry the key/token; REELFACTORY_JAIL = job directory for preview.mjs.
// REELFACTORY_RESTRICT=off (or community with the original template): old toolset (Read/Write/Edit ceiling + preview/render).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { stripSecrets } from '../engine/sandbox.mjs';

export function findClaude() {
  if (process.env.CLAUDE_BIN && fs.existsSync(process.env.CLAUDE_BIN)) return process.env.CLAUDE_BIN;
  const which = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', ['claude'], { encoding: 'utf8' });
  const hits = (which.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  // Windows: `where claude` lists both shim bash without tail of npm (spawn out ENOENT) → priority .exe, then .cmd
  const hit = hits.find((h) => /\.exe$/i.test(h)) || hits.find((h) => /\.cmd$/i.test(h)) || hits[0];
  if (hit) return hit;
  const home = os.homedir();
  const cands = [path.join(home, '.local', 'bin', 'claude.exe'), path.join(home, '.local', 'bin', 'claude')];
  return cands.find((c) => fs.existsSync(c)) || null;
}

/* *
 * True command to run Claude Code: { cmd, pre }. On Windows, Node does not spawn shim .cmd · shim without tail
 * of npm if not through the shell (ENOENT · EINVAL), but through the shelf, you have to quote the parameter itself
 * cli.js → run by the node itself running ReelFactory; .exe → run straight.
 */
export function claudeCommand() {
  const bin = findClaude();
  if (!bin) return null;
  if (process.platform !== 'win32' || /\.exe$/i.test(bin)) return { cmd: bin, pre: [] };
  const dir = path.dirname(bin);
  const asCmd = (t) => (/\.exe$/i.test(t) ? { cmd: t, pre: [] } : { cmd: process.execPath, pre: [t] });
  const base = bin.replace(/\.(cmd|ps1)$/i, '');
  for (const shim of [base + '.cmd', base + '.ps1', base]) {
    let txt = '';
    try { txt = fs.readFileSync(shim, 'utf8'); } catch { continue; }
    // npm cmd-shim: "%dp0%\node_modules\...\cli.js" | ps1/sh: "$basedir/node_modules/.../cli.js"
    const m = txt.match(/(?:%~?dp0%?|\$basedir)[\\/]([^"'\r\n%]+?\.(?:c?js|mjs|exe))/i);
    if (m) {
      const t = path.join(dir, ...m[1].split(/[\\/]/));
      if (fs.existsSync(t)) return asCmd(t);
    }
  }
  for (const rel of [['node_modules', '@anthropic-ai', 'claude-code', 'cli.js'], ['node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe']]) {
    const t = path.join(dir, ...rel);
    if (fs.existsSync(t)) return asCmd(t);
  }
  return { cmd: bin, pre: [] };
}

/* * spawn Claude Code with the given parameter (via claudeCommand). */
export function spawnClaude(args, opts) {
  const c = claudeCommand();
  if (!c) throw new Error('Claude command not found (type Claude Code or set CLAUDE_BIN)');
  return spawn(c.cmd, [...c.pre, ...args], opts);
}

/* * Key run toolkit (L1): read/write/edit only in cwd = job folder, Bash only preview command */
export const ALLOWED_TOOLS = [
  'Read(./**)',
  'Write(./**)',
  'Edit(./**)',
  'Bash(node ../../engine/preview.mjs:*)',
];
/* * The old toolset (REELFACTORY_RESTRICT=off, or the original when flag = community). */
export const LEGACY_TOOLS = [
  'Read',
  'Write',
  'Edit',
  'Bash(node ../../engine/preview.mjs:*)',
  'Bash(node ../../engine/render.mjs:*)',
];

/* * Env for the Claude process has a tool: remove any variables that contain KEY/TOKEN/SECRET/PASSWORD (L2), keep the login token of the Claude Code itself. */
export function claudeEnv(extra = {}) {
  return { ...stripSecrets(process.env, { keep: ['CLAUDE_CODE_OAUTH_TOKEN'] }), ...extra };
}

export function claudeArgs({ maxTurns = 40, model, restricted = true } = {}) {
  return [
    ...(model ? ['--model', model] : []),
    '-p',
    '--output-format', 'stream-json', '--verbose',
    '--permission-mode', 'default',
    // run key: only load 4 core tools (not even Artifact/WebFetch/... to avoid trying and being rejected, the 018 counter job used to call Artifact)
    ...(restricted ? ['--tools', 'Read,Write,Edit,Bash'] : []),
    '--allowedTools', ...(restricted ? ALLOWED_TOOLS : LEGACY_TOOLS),
    '--disallowedTools', 'WebFetch', 'WebSearch', 'Agent', 'NotebookEdit',
    '--setting-sources', 'project',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--max-turns', String(maxTurns),
  ];
}

/* * Run claude headless, prompt through stdin */
export function runClaude(cwd, prompt, log = console.log, { timeoutMs = 25 * 60 * 1000, model, restricted = true } = {}) {
  const bin = findClaude();
  if (!bin) return Promise.resolve({ ok: false, error: 'No claude command found (set CLAUDE_BIN or add to PATH)' });
  return new Promise((resolve) => {
    log(`claude: ${bin}${model ? ' · model ' + model : ''}${restricted ? ' - Run the lock' : ''} (cwd ${cwd})`);
    const env = restricted ? claudeEnv({ REELFACTORY_JAIL: path.resolve(cwd) }) : (({ ANTHROPIC_API_KEY, REELFACTORY_JAIL, ...e }) => e)(process.env);
    const p = spawnClaude(claudeArgs({ model, restricted }), { cwd, windowsHide: true, env });
    const raw = fs.createWriteStream(path.join(cwd, 'claude.stream.jsonl'));
    let buf = '';
    let result = null;
    let errText = '';
    const timer = setTimeout(() => { log('- It\'s too late'); p.kill(); }, timeoutMs);
    p.stdout.on('data', (d) => {
      raw.write(d);
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try {
          const ev = JSON.parse(line);
          if (ev.type === 'assistant') {
            for (const c of ev.message?.content || []) {
              if (c.type === 'tool_use') log(`claude → ${c.name} ${JSON.stringify(c.input).slice(0, 140)}`);
              else if (c.type === 'text' && c.text.trim()) log('claude: ' + c.text.trim().slice(0, 300));
            }
          } else if (ev.type === 'result') result = ev;
        } catch { /* the line is not JSON */ }
      }
    });
    p.stderr.on('data', (d) => { errText += d.toString(); });
    p.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, error: 'spayed by Claude ' + e.message }); });
    p.on('close', (code) => {
      clearTimeout(timer);
      raw.end();
      if (errText.trim()) log('claude stderr: ' + errText.trim().slice(-1500));
      for (const d of result?.permission_denials || []) log(`rejected ${d.tool_name} ${JSON.stringify(d.tool_input || {}).slice(0, 200)}`);
      const sceneOk = fs.existsSync(path.join(cwd, 'scene', 'index.html'));
      if (code !== 0 || result?.is_error) {
        return resolve({ ok: false, error: `claude, get out of the code ${code}: ${(result?.result || errText || '').toString().trim().slice(-800)}` });
      }
      if (!sceneOk) return resolve({ ok: false, error: 'claude finished running but no scene/index.html' });
      resolve({ ok: true, result: result?.result });
    });
    p.stdin.end(prompt);
  });
}
