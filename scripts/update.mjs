#!/usr/bin/env node
// Check GitHub for a newer version and offer to pull it. Run it yourself: npm run update (npm start no longer does this).
// node scripts/update.mjs: check, if there is a new version then ask for an update (default Yes)
// node scripts/update.mjs --json : only checks, prints JSON (server used to display notifications in the interface)
// node scripts/update.mjs --yes: any new version is updated, no questions asked
// Ignore: REELFACTORY_SKIP_UPDATE=1. If the machine is not connected/not a git clone, ignore silently, and the app will still run.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (args, timeout = 15000) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', timeout, windowsHide: true });

export function checkUpdate({ fetch = true } = {}) {
  if (!fs.existsSync(path.join(ROOT, '.git'))) return { ok: false, reason: 'It\'s not a git clone, it can\'t check for new ones' };
  if (git(['--version'], 5000).status !== 0) return { ok: false, reason: 'The machine doesn\'t have a git yet' };
  const up = git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], 5000);
  if (up.status !== 0) return { ok: false, reason: 'The current branch does not track any branches on GitHub' };
  if (fetch) {
    const f = git(['fetch', '--quiet', '--no-tags'], 20000);
    if (f.status !== 0) return { ok: false, reason: 'I can\'t connect to GitHub' };
  }
  const behind = Number(git(['rev-list', '--count', 'HEAD..@{u}']).stdout.trim()) || 0;
  const ahead = Number(git(['rev-list', '--count', '@{u}..HEAD']).stdout.trim()) || 0;
  const dirty = git(['status', '--porcelain', '--untracked-files=no']).stdout.trim().length > 0;
  const changes = behind ? git(['log', '--format=%s', '-n', '8', 'HEAD..@{u}']).stdout.trim().split(/\r?\n/).filter(Boolean) : [];
  return { ok: true, behind, ahead, dirty, upstream: up.stdout.trim(), changes, checkedAt: new Date().toISOString() };
}

export function applyUpdate(log = console.log) {
  const before = git(['rev-parse', 'HEAD']).stdout.trim();
  const pull = git(['pull', '--ff-only', '--quiet'], 120000);
  if (pull.status !== 0) return { ok: false, error: (pull.stderr || pull.stdout || '').trim().slice(-400) };
  const changed = git(['diff', '--name-only', before, 'HEAD']).stdout.split(/\r?\n/);
  if (changed.some((f) => f === 'package.json' || f === 'package-lock.json')) {
    log('The library changed, running npm install...');
    const npm = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32', timeout: 15 * 60 * 1000 });
    if (npm.status !== 0) return { ok: false, error: 'npm install error, run manually: npm install' };
  }
  return { ok: true, files: changed.filter(Boolean).length };
}

function ask(q) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const t = setTimeout(() => { rl.close(); console.log('(no response after 30 seconds, running current version)'); resolve(false); }, 30000);
    rl.question(q, (a) => { clearTimeout(t); rl.close(); resolve(!/^\s*(n|no|k|không|khong)\s*$/i.test(a)); });
  });
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--json')) { process.stdout.write(JSON.stringify(checkUpdate())); return; }
  if (process.env.REELFACTORY_SKIP_UPDATE === '1') return;
  console.log('ReelFactory: is checking out new content on GitHub...');
  const r = checkUpdate();
  if (!r.ok) { console.log(`  Skip the new check: ${r.reason}.`); return; }
  if (!r.behind) { console.log('  I\'m using the latest version.'); return; }
  console.log(`\n  ★ Yes ${r.behind} this is a new update:`);
  for (const c of r.changes) console.log('    • ' + c);
  if (r.behind > r.changes.length) console.log(`    • ... and ${r.behind - r.changes.length} other changes`);
  if (r.dirty || r.ahead) {
    console.log(`\n  The machine does ${r.dirty ? 'file has been corrected' : ''}${r.dirty && r.ahead ? ' and ' : ''}${r.ahead ? 'private commit is not available on GitHub' : ''}, so don't update yourself.`);
    console.log('  Self-add with: git stash && git pull && git stash pop (and then npm install if needed)\n');
    return;
  }
  const yes = argv.includes('--yes') || process.env.REELFACTORY_AUTO_UPDATE === '1' || (process.stdin.isTTY ? await ask('\n  Updated just before the run? ') : false);
  if (!yes) { console.log('  Run the current version. The next update is with git pull && npm install\n'); return; }
  const u = applyUpdate();
  if (u.ok) console.log(`  It's up to date${u.files} starting a new version of the...\n`);
  else console.log(`  This is a bug update: ${u.error}\n  Run the current version. Manual update: git pull && npm install\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.log('  Skip the new check: ' + e.message); });
}
