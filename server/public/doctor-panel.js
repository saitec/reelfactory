// "Check the machine" + "Make video first".
// - "Check machine" button on top bar (blue/red space), opens box that lists each item: Achieved · Missing (required) · Optional,
// an explanation, how to edit (copy command, link, or Anthropic keystroke).
// - Opens automatically when you first enter the app that is required to open the missing category (remember, if it's closed, it doesn't reopen automatically for that same category).
// - Enough required items without any videos → "Make the first video" tab on the video list: 1 button is set.
// API: /api/doctor, /api/Doctor/key, /api-doctor/key/test (server/doctor.mjs). The string from the server points to textContent
(() => {
  const I = window.I18N;
  I.extend({
    'dr.btn': 'Check the machine',
    'dr.title': 'Check the machine',
    'dr.refresh': 'Check it out',
    'dr.close': 'Close',
    'dr.loading': 'I\'m checking the...',
    'dr.loadErr': 'Can\'t call ReelFactory. Reload the page, or open the app again.',
    'dr.sumOk': 'Enough to make a video.',
    'dr.sumMissing': (v) => `What's left? ${v.n} the required item is not reached. Follow the instructions below and click Restore.`,
    'dr.req': 'Compelled',
    'dr.opt': 'Choice of',
    'dr.st.ok': 'Passed', 'dr.st.missing': 'Thiếu', 'dr.st.warn': 'Note:', 'dr.st.off': 'Choice of', 'dr.st.bad': 'Wrong key',
    'dr.copy': 'Chép', 'dr.copied': 'I\'ve got it', 'dr.copyAria': 'I\'m giving you a final order {cmd}',
    'dr.open': 'Open the loading page',
    'dr.runWin': 'Run it in PowerShell and then reopen the app:',
    'dr.runNix': 'Run it in Terminal and open the app:',
    'dr.src.app': 'enter in the app', 'dr.src.env': 'change the environment', 'dr.src.dotenv': 'file .env',
    'dr.node.n': 'Node.js', 'dr.node.ok': 'Running ReelFactory. It needs to be {min} get up there.', 'dr.node.missing': 'It\'s an old one {min} install the LTS and reopen the app.',
    'dr.ffmpeg.n': 'ffmpeg', 'dr.ffmpeg.ok': 'Put images, music and voice into MP4.', 'dr.ffmpeg.missing': 'If you don\'t have ffmpeg, you can\'t export MP4s.',
    'dr.chrome.n': 'Google Chrome', 'dr.chrome.ok': 'Open the scene in Chrome to capture each frame.', 'dr.chrome.missing': 'Without Chrome, you can\'t set up the frame.', 'dr.chrome.warn': 'Using Microsoft Edge instead of Chrome. It usually still runs; the error frame is installed in Chrome.',
    'dr.disk.n': 'The disk is empty', 'dr.disk.ok': 'Each video takes about 50 to 300 MB.', 'dr.disk.warn': 'There\'s not enough room.', 'dr.disk.missing': 'Down there {min} GB: Clean up old files or deleted videos before you edit.',
    'dr.ai.n': 'Who set the scene?', 'dr.ai.ok.api': 'Use the Anthropic key to write scenes.', 'dr.ai.ok.claude': 'Use Claude Code on the machine to write scenes.',
    'dr.ai.none': 'You need either the Anthropic key (the one at the bottom) or Claude Code logged in.',
    'dr.ai.key_invalid': 'Anthropic key was rejected and Claude Code is not logged in.',
    'dr.ai.claude_logged_out': 'Claude Code is not logged in, run the command below or paste Anthropic.',
    'dr.ai.claude_unknown': 'It is not known if Claude Code has logged in (old or error-checking command).',
    'dr.apikey.n': 'Khoá Anthropic API', 'dr.apikey.off': 'Pay as you go, set up fastest.',
    'dr.apikey.ok': 'The key {hint} the validity ({src}).', 'dr.apikey.bad': 'The key {hint} ({src}) rejected: incorrect, expired or withdrawn.', 'dr.apikey.warn': 'Not yet locked {hint} ({src}): network outage or busy server.',
    'dr.claude.n': 'Claude Code', 'dr.claude.off': 'Use the Claude Pro/Max package to replace the API key.', 'dr.claude.ok': 'It\'s on, it\'s signed in.', 'dr.claude.okNoAuth': 'It\'s on.', 'dr.claude.warn': 'It\'s installed but not logged in.', 'dr.claude.unknown': 'Installed, not sure if you\'re logged in.',
    'dr.apikey.unsafe': 'The key {hint} valid, but the file key has permissions: other accounts on the machine can read it. Unlock in-app and use the environment variable, or manually adjust permissions to file ~/.reelfactory/credentials.json.',
    'dr.key.unsafe': ' Note: unlocked key file permissions, other accounts on the machine can read it.',
    'dr.key.shape': 'Key in incorrect form: paste the whole key starting with sk-ant-, no waymark.',
    'dr.voice.n': 'Read by voice', 'dr.voice.ok': 'There\'s a voice reading on the machine{list}).', 'dr.voice.warn': 'Just edge-tts, the VieNeu to read Vietnamese on the computer.', 'dr.voice.off': 'No voice reading. The video still has music and sound.',
    'dr.git.n': 'Git', 'dr.git.ok': 'Let the app update itself to the latest version.', 'dr.git.off': 'Without Git, apps can\'t update themselves.',
    'dr.ollama.n': 'Ollama', 'dr.ollama.ok': 'It\'s running, for the build mode without Claude.', 'dr.ollama.warn': 'It\'s on but not running.', 'dr.ollama.off': 'Not yet, for the build mode without Claude.',
    'dr.key.label': 'The Anthropic key', 'dr.key.ph': 'sk-ant-…', 'dr.key.save': 'Storage and inspection', 'dr.key.test': 'Check the current key', 'dr.key.remove': 'Unlock in the app',
    'dr.key.where': 'Get the key from console.anthropic.com',
    'dr.key.note': 'The password is only stored on this machine (~/.reelfactory/credentials.json, only your account can read) and sent to Anthropic only. The key here takes precedence over the key in the environment variable or .env.',
    'dr.key.checking': 'I\'m checking on the...', 'dr.key.empty': 'Lock the cell first.',
    'dr.key.valid': 'The key {hint} it\'s valid, it was saved.', 'dr.key.validTest': 'The key {hint} it\'s all good.',
    'dr.key.invalid': 'The key {hint} rejected (401): wrong or withdrawn.',
    'dr.key.forbidden': 'The key {hint} check the permissions of your key at console.anthropic.com.',
    'dr.key.rate_limited': 'The key {hint} yes, but we\'re currently limited to 429 calls.',
    'dr.key.network': 'I can\'t connect to Anthropic {hint} I\'ve saved it, checked it when I got the network.',
    'dr.key.server': 'The Anthropic server is malfunctioning {hint} I saved it, checked it later.',
    'dr.key.unknown': 'Unknown results (code {status}).', 'dr.key.missing': 'There\'s no key yet.',
    'dr.key.removed': 'It\'s been unlocked in the app.', 'dr.key.nowUsing': ' Using the key {hint} from {src}.',
    'dr.first': 'Making the first video', 'dr.done': 'Xong',
    'fv.badge': 'Start here', 'fv.h': 'Making the first video',
    'fv.sub': 'One click: lightweight templates, available content, vertical video {n} about three to six minutes.',
    'fv.tplName': 'The terminal table is double-priced', 'fv.tpl': 'Patterns {id} · {name}', 'fv.ratio': 'Vertical 9:16', 'fv.dur': '{n} just a second',
    'fv.contentH': 'Content of sample', 'fv.go': 'Creating the first video', 'fv.edit': 'Edit the content first', 'fv.sending': 'Sending you...',
    'fv.started': 'The video is on the list below, about three to six minutes.',
    'fv.err': 'Not built: {msg}', 'fv.hide': 'Take this card',
  }, {
    'dr.btn': 'System check',
    'dr.title': 'System check',
    'dr.refresh': 'Check again',
    'dr.close': 'Close',
    'dr.loading': 'Checking your computer…',
    'dr.loadErr': 'Could not reach ReelFactory. Reload the page or reopen the app.',
    'dr.sumOk': 'Your computer can build videos.',
    'dr.sumMissing': (v) => `${v.n} required item${v.n === 1 ? ' is' : 's are'} not ready. Follow the steps below, then click Check again.`,
    'dr.req': 'Required',
    'dr.opt': 'Optional',
    'dr.st.ok': 'OK', 'dr.st.missing': 'Missing', 'dr.st.warn': 'Check', 'dr.st.off': 'Optional', 'dr.st.bad': 'Invalid',
    'dr.copy': 'Copy', 'dr.copied': 'Copied', 'dr.copyAria': 'Copy command: {cmd}',
    'dr.open': 'Open download page',
    'dr.runWin': 'Run in PowerShell, then reopen the app:',
    'dr.runNix': 'Run in Terminal, then reopen the app:',
    'dr.src.app': 'set in the app', 'dr.src.env': 'environment variable', 'dr.src.dotenv': '.env file',
    'dr.node.n': 'Node.js', 'dr.node.ok': 'Runs ReelFactory. Needs version {min} or newer.', 'dr.node.missing': 'This version is too old, ReelFactory needs {min} or newer. Install the LTS build and reopen the app.',
    'dr.ffmpeg.n': 'ffmpeg', 'dr.ffmpeg.ok': 'Joins picture, music and voice into an MP4.', 'dr.ffmpeg.missing': 'Without ffmpeg there is no MP4 export. Install it, then close and reopen the app.',
    'dr.chrome.n': 'Google Chrome', 'dr.chrome.ok': 'Opens each scene in a hidden Chrome to capture every frame.', 'dr.chrome.missing': 'Without Chrome no frames can be rendered. Install Chrome or set CHROME_PATH.', 'dr.chrome.warn': 'Using Microsoft Edge instead of Chrome. Usually fine; install Chrome if frames break.',
    'dr.disk.n': 'Free disk space', 'dr.disk.ok': 'Each video needs about 50–300 MB.', 'dr.disk.warn': 'Running low. Long videos may run out of space halfway.', 'dr.disk.missing': 'Under {min} GB: free up space or delete old videos before building.',
    'dr.ai.n': 'AI scene writer', 'dr.ai.ok.api': 'Uses your Anthropic key to write scenes.', 'dr.ai.ok.claude': 'Uses Claude Code on this computer to write scenes.',
    'dr.ai.none': 'You need one of these: an Anthropic key (paste it below) or Claude Code signed in.',
    'dr.ai.key_invalid': 'The Anthropic key was rejected and Claude Code is not signed in. Paste a new key below.',
    'dr.ai.claude_logged_out': 'Claude Code is not signed in. Run the command below, or paste an Anthropic key.',
    'dr.ai.claude_unknown': 'Not sure whether Claude Code is signed in (old version or the check failed). Run the command below to sign in, or paste an Anthropic key.',
    'dr.apikey.n': 'Anthropic API key', 'dr.apikey.off': 'Pay per use, fastest builds. Without a key, Claude Code is used.',
    'dr.apikey.ok': 'Key {hint} is valid ({src}).', 'dr.apikey.bad': 'Key {hint} ({src}) was rejected: wrong, expired or revoked.', 'dr.apikey.warn': 'Could not check key {hint} ({src}): offline or the server is busy.',
    'dr.claude.n': 'Claude Code', 'dr.claude.off': 'Use a Claude Pro/Max plan instead of an API key. After installing, run claude auth login.', 'dr.claude.ok': 'Installed and signed in.', 'dr.claude.okNoAuth': 'Installed.', 'dr.claude.warn': 'Installed but not signed in.', 'dr.claude.unknown': 'Installed; sign-in status unknown. Run the command below to make sure.',
    'dr.apikey.unsafe': 'Key {hint} is valid but the key file could NOT be locked down: other accounts on this computer may read it. Remove the key from the app and use an environment variable, or fix the permissions of ~/.reelfactory/credentials.json yourself.',
    'dr.key.unsafe': ' Warning: the key file could not be locked down; other accounts on this computer may read it.',
    'dr.key.shape': 'That does not look like a key: paste the whole key starting with sk-ant-, no spaces.',
    'dr.voice.n': 'Voice-over', 'dr.voice.ok': 'Local voices available ({list}).', 'dr.voice.warn': 'Only edge-tts (needs internet). Install VieNeu for offline Vietnamese voices.', 'dr.voice.off': 'No voices yet. Videos still get music and sound effects.',
    'dr.git.n': 'Git', 'dr.git.ok': 'Lets the app update itself.', 'dr.git.off': 'Without Git the app cannot update itself.',
    'dr.ollama.n': 'Ollama', 'dr.ollama.ok': 'Running. For the upcoming no-Claude build mode.', 'dr.ollama.warn': 'Installed but not running.', 'dr.ollama.off': 'Not needed yet. For the upcoming no-Claude build mode.',
    'dr.key.label': 'Paste your Anthropic key', 'dr.key.ph': 'sk-ant-…', 'dr.key.save': 'Save and check', 'dr.key.test': 'Check current key', 'dr.key.remove': 'Remove key from app',
    'dr.key.where': 'Get a key at console.anthropic.com',
    'dr.key.note': 'The key stays on this computer (~/.reelfactory/credentials.json, readable only by your account) and is only sent to Anthropic. A key set here wins over one in an environment variable or .env.',
    'dr.key.checking': 'Checking…', 'dr.key.empty': 'Paste a key into the box first.',
    'dr.key.valid': 'Key {hint} is valid and saved.', 'dr.key.validTest': 'Key {hint} is valid.',
    'dr.key.invalid': 'Key {hint} was rejected (401): wrong or revoked. Check it and paste again.',
    'dr.key.forbidden': 'Key {hint} lacks permission (403). Check the key on console.anthropic.com.',
    'dr.key.rate_limited': 'Key {hint} is fine but rate-limited right now (429). It still works; try again in a few minutes.',
    'dr.key.network': 'Could not reach Anthropic. Key {hint} is saved; check again when online.',
    'dr.key.server': 'Anthropic servers are having trouble. Key {hint} is saved; check again later.',
    'dr.key.unknown': 'Unclear result (code {status}).', 'dr.key.missing': 'No key yet.',
    'dr.key.removed': 'Key removed from the app.', 'dr.key.nowUsing': ' Now using key {hint} from the {src}.',
    'dr.first': 'Make your first video', 'dr.done': 'Done',
    'fv.badge': 'Start here', 'fv.h': 'Make your first video',
    'fv.sub': 'One click: a light template, ready-made text, a {n}-second vertical video. Done in about 3–6 minutes.',
    'fv.tplName': 'Green terminal compound-interest board', 'fv.tpl': 'Template {id} · {name}', 'fv.ratio': 'Vertical 9:16', 'fv.dur': '{n} seconds',
    'fv.contentH': 'Sample text', 'fv.go': 'Build my first video', 'fv.edit': 'Edit the text first', 'fv.sending': 'Sending…',
    'fv.started': 'Building now. The video appears in the list below in about 3–6 minutes.',
    'fv.err': 'Could not start: {msg}', 'fv.hide': 'Hide this card',
  });
  const t = (k, v) => I.t(k, v);

  const IC = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 16.5v.5"/></svg>',
    dot: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/></svg>',
    pulse: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4l2-5 4 10 2-5h6"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  };
  const ST_ICON = { ok: IC.check, missing: IC.x, bad: IC.x, warn: IC.warn, off: IC.dot };

  /* * h('div.a.b', {attr}, ...con), the substring becomes a text node. */
  function h(tag, attrs = {}, ...kids) {
    const [name, ...cls] = tag.split('.');
    const el = document.createElement(name);
    if (cls.length) el.className = cls.join(' ');
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === 'icon') el.insertAdjacentHTML('afterbegin', v); // only static icons in this file
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }

  let data = null; // results from /api/doctor
  let loading = false;
  let keyMsg = null; // { cls, text }
  let fvState = { hidden: false, sending: false, started: false, err: '', forced: false };
  const SEEN = 'reelfactory.doctor.seen';
  const FV_HIDE = 'reelfactory.firstVideo.hidden';
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* Let it go */ } } };
  fvState.hidden = store.get(FV_HIDE) === '1';

  // The button on the top bar
  const btn = h('button.ghost.dr-open', { type: 'button', id: 'doctorOpen', 'aria-haspopup': 'dialog' },
    h('span.dr-dot', { 'aria-hidden': 'true' }), h('span.dr-btn-t'));
  const top = document.querySelector('.top');
  top.insertBefore(btn, document.getElementById('packsOpen') || top.querySelector('.lang-sw'));
  btn.addEventListener('click', () => open(true));
  function paintBtn() {
    btn.querySelector('.dr-btn-t').textContent = t('dr.btn');
    const dot = btn.querySelector('.dr-dot');
    dot.className = 'dr-dot ' + (!data ? 'wait' : data.requiredOk ? 'ok' : 'bad');
    btn.setAttribute('aria-label', t('dr.btn') + (data ? ' · ' + (data.requiredOk ? t('dr.sumOk') : t('dr.sumMissing', { n: missingRequired().length })) : ''));
  }

  // The box
  const dlg = h('dialog.pk-dlg.dr-dlg', { 'aria-labelledby': 'drTitle' });
  document.body.append(dlg);
  dlg.addEventListener('close', () => { if (data && !data.requiredOk) store.set(SEEN, missingSig()); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const missingRequired = () => (data?.items || []).filter((i) => i.level === 'required' && i.status === 'missing');
  const missingSig = () => missingRequired().map((i) => i.id).sort().join(',');
  const srcName = (s) => (s ? t('dr.src.' + s) : '');

  function describe(it) {
    const v = { min: it.min, hint: it.hint || '', src: srcName(it.source), list: it.value || '' };
    switch (it.id) {
      case 'ai': return it.status === 'ok' ? t('dr.ai.ok.' + it.value) : t('dr.ai.' + (it.reason || 'none'));
      case 'claude': return it.status === 'off' ? t('dr.claude.off') : it.loggedIn === true ? t('dr.claude.ok') : it.loggedIn === false ? t('dr.claude.warn') : t('dr.claude.unknown');
      case 'apikey': return it.fileRestricted === false && it.check?.valid === true ? t('dr.apikey.unsafe', v) : t(`dr.apikey.${it.status}`, v);
      default: return t(`dr.${it.id}.${it.status}`, v);
    }
  }
  function valueText(it) {
    if (it.id === 'apikey') return it.present ? it.hint : '';
    if (it.id === 'ai') return it.value === 'api' ? 'Claude API' : it.value === 'claude' ? 'Claude Code' : '';
    return it.value || '';
  }

  function cmdBox(cmd) {
    const b = h('button.dr-copy', { type: 'button', 'aria-label': t('dr.copyAria', { cmd }) }, t('dr.copy'));
    b.addEventListener('click', async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(cmd); ok = true; } catch { /* browser blocked */ }
      if (!ok) { const r = document.createRange(); r.selectNodeContents(code); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      b.textContent = ok ? t('dr.copied') : t('dr.copy');
      b.classList.toggle('done', ok);
      setTimeout(() => { b.textContent = t('dr.copy'); b.classList.remove('done'); }, 1600);
    });
    const code = h('code', {}, cmd);
    return h('div.dr-cmd', {}, h('p.dr-cmd-h', {}, data?.platform === 'win32' ? t('dr.runWin') : t('dr.runNix')), h('div.dr-cmd-row', {}, code, b));
  }

  function keyForm() {
    const k = data.key || {};
    const input = h('input.dr-key-in', { id: 'drKey', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: t('dr.key.ph'), 'aria-describedby': 'drKeyNote drKeyMsg' });
    const save = h('button.dr-pri', { type: 'button' }, t('dr.key.save'));
    const msg = h('p.dr-key-msg', { id: 'drKeyMsg', role: 'status', 'aria-live': 'polite' });
    if (keyMsg) { msg.textContent = keyMsg.text; msg.className = 'dr-key-msg ' + keyMsg.cls; }
    const busy = (on, b) => { [save, ...acts.querySelectorAll('button')].forEach((x) => { x.disabled = on; }); if (on) { msg.className = 'dr-key-msg'; msg.textContent = t('dr.key.checking'); } b?.classList.toggle('busy', on); };
    const report = (r, savedNow) => {
      const c = r.check || {};
      const hint = r.key?.hint || '';
      const okCode = c.valid === true && c.code === 'ok';
      const text = okCode ? t(savedNow ? 'dr.key.valid' : 'dr.key.validTest', { hint }) : t('dr.key.' + (c.code || 'unknown'), { hint, status: c.status ?? '?' });
      keyMsg = { cls: c.valid === true ? 'ok' : c.valid === false ? 'bad' : 'warn', text };
    };
    save.addEventListener('click', async () => {
      const key = input.value.trim();
      if (!key) { keyMsg = { cls: 'bad', text: t('dr.key.empty') }; msg.textContent = keyMsg.text; msg.className = 'dr-key-msg bad'; input.focus(); return; }
      busy(true, save);
      try {
        const r = await fetch('/api/doctor/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
        const j = await r.json();
        if (!r.ok) keyMsg = { cls: 'bad', text: j.code === 'shape' ? t('dr.key.shape') : I.srv(j.error) || t('dr.key.unknown', { status: r.status }) };
        else {
          input.value = ''; report(j, true);
          if (j.restricted === false) keyMsg = { cls: 'warn', text: keyMsg.text + t('dr.key.unsafe') };
          window.dispatchEvent(new Event('reelfactory:config'));
        }
      } catch { keyMsg = { cls: 'bad', text: t('dr.loadErr') }; }
      await load({ quiet: true });
      document.getElementById('drKey')?.focus();
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save.click(); });
    const acts = h('div.dr-key-act');
    if (k.present) {
      const test = h('button.mini', { type: 'button' }, t('dr.key.test'));
      test.addEventListener('click', async () => {
        busy(true, test);
        try { const r = await fetch('/api/doctor/key/test', { method: 'POST' }); const j = await r.json(); if (r.ok) report(j, false); else keyMsg = { cls: 'bad', text: I.srv(j.error) }; } catch { keyMsg = { cls: 'bad', text: t('dr.loadErr') }; }
        await load({ quiet: true });
      });
      acts.append(test);
    }
    if (k.source === 'app') {
      const rm = h('button.mini', { type: 'button' }, t('dr.key.remove'));
      rm.addEventListener('click', async () => {
        busy(true, rm);
        try {
          const r = await fetch('/api/doctor/key', { method: 'DELETE' }); const j = await r.json();
          keyMsg = r.ok ? { cls: 'ok', text: t('dr.key.removed') + (j.key?.present ? t('dr.key.nowUsing', { hint: j.key.hint, src: srcName(j.key.source) }) : '') } : { cls: 'bad', text: I.srv(j.error) };
          window.dispatchEvent(new Event('reelfactory:config'));
        } catch { keyMsg = { cls: 'bad', text: t('dr.loadErr') }; }
        await load({ quiet: true });
      });
      acts.append(rm);
    }
    return h('div.dr-key', {},
      h('label.dr-key-l', { for: 'drKey' }, t('dr.key.label')),
      h('div.dr-key-row', {}, input, save),
      msg, acts,
      h('p.dr-key-note', { id: 'drKeyNote' }, t('dr.key.note'), ' ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener noreferrer' }, t('dr.key.where'))));
  }

  function row(it) {
    const label = it.level === 'required' && it.status === 'missing' ? t('dr.st.missing') : t('dr.st.' + it.status);
    const li = h('li.dr-row.st-' + it.status, { 'data-id': it.id },
      h('span.dr-ic', { icon: ST_ICON[it.status] || IC.dot, 'aria-hidden': 'true' }),
      h('div.dr-main', {},
        h('div.dr-top', {}, h('b.dr-n', {}, t(`dr.${it.id}.n`)), valueText(it) ? h('span.dr-v', { title: valueText(it) }, valueText(it)) : null, h('span.dr-badge', {}, label)),
        h('p.dr-d', {}, describe(it))));
    const main = li.querySelector('.dr-main');
    const fix = it.fix;
    if (it.id === 'apikey') main.append(keyForm());
    else if (fix && it.status !== 'ok') {
      if (fix.cmd && fix.action !== 'key') main.append(cmdBox(fix.cmd));
      else if (fix.cmd && it.id === 'ai') main.append(cmdBox(fix.cmd));
      if (fix.url && !fix.cmd) main.append(h('a.dr-link', { href: fix.url, target: '_blank', rel: 'noopener noreferrer' }, t('dr.open')));
    }
    return li;
  }

  function render() {
    const firstFocus = document.activeElement?.id;
    dlg.replaceChildren();
    const refresh = h('button.mini.dr-refresh', { type: 'button', icon: IC.refresh, disabled: loading }, t('dr.refresh'));
    refresh.addEventListener('click', () => load({ refresh: true }));
    const close = h('button.x', { type: 'button', 'aria-label': t('dr.close') }, '×');
    close.addEventListener('click', () => dlg.close());
    dlg.append(h('div.pk-head', {}, h('h2.pk-h', { id: 'drTitle' }, t('dr.title')), h('div.dr-head-act', {}, refresh, close)));
    const body = h('div.pk-body.dr-body');
    if (!data) body.append(h('p.pk-load', {}, loading ? t('dr.loading') : t('dr.loadErr')));
    else {
      const miss = missingRequired().length;
      body.append(h('p.dr-sum.' + (data.requiredOk ? 'ok' : 'bad'), { role: 'status', icon: data.requiredOk ? IC.check : IC.x }, data.requiredOk ? t('dr.sumOk') : t('dr.sumMissing', { n: miss })));
      const req = data.items.filter((i) => i.level === 'required');
      const opt = data.items.filter((i) => i.level !== 'required');
      body.append(h('h3.dr-h', {}, t('dr.req')), h('ul.dr-list', {}, req.map(row)));
      body.append(h('h3.dr-h', {}, t('dr.opt')), h('ul.dr-list', {}, opt.map(row)));
    }
    dlg.append(body);
    const foot = h('div.dr-foot');
    if (data?.requiredOk) {
      const first = h('button.dr-pri', { type: 'button', icon: IC.play }, t('dr.first'));
      first.addEventListener('click', () => { dlg.close(); fvState = { ...fvState, hidden: false, forced: true, started: false, err: '' }; store.set(FV_HIDE, '0'); renderCard(); document.getElementById('firstVideo')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); document.querySelector('#firstVideo .fv-go')?.focus({ preventScroll: true }); });
      foot.append(first);
    }
    const done = h('button.mini', { type: 'button' }, t('dr.done'));
    done.addEventListener('click', () => dlg.close());
    foot.append(done);
    dlg.append(foot);
    if (firstFocus && document.getElementById(firstFocus)) document.getElementById(firstFocus).focus();
  }

  async function load({ refresh = false, quiet = false } = {}) {
    loading = true;
    if (!quiet) { render(); paintBtn(); }
    try {
      const r = await fetch('/api/doctor' + (refresh ? '?refresh=1' : ''));
      if (!r.ok) throw new Error(String(r.status));
      data = await r.json();
    } catch { if (!quiet) data = null; }
    loading = false;
    if (dlg.open) render();
    paintBtn();
    renderCard();
    return data;
  }

  function open(user) {
    if (!dlg.open) dlg.showModal();
    render();
    if (user) load();
  }

  // ---------- tag "Make your first video"
  const slot = document.getElementById('firstVideo');
  function fvContent() { return data?.firstVideo?.content?.[I.lang] || data?.firstVideo?.content?.vi || ''; }
  function renderCard() {
    if (!slot) return;
    const fv = data?.firstVideo;
    const show = !!fv && data.requiredOk && !fvState.hidden && (fvState.forced || fvState.started || (data.videosCount ?? data.jobsCount) === 0);
    slot.hidden = !show;
    if (!show) { slot.replaceChildren(); return; }
    const hide = h('button.x.fv-x', { type: 'button', 'aria-label': t('fv.hide') }, '×');
    hide.addEventListener('click', () => { fvState.hidden = true; store.set(FV_HIDE, '1'); renderCard(); });
    const go = h('button.go.fv-go', { type: 'button', icon: IC.play, disabled: fvState.sending || fvState.started }, h('span', {}, fvState.sending ? t('fv.sending') : t('fv.go')));
    go.addEventListener('click', startFirst);
    const edit = h('button.mini.fv-edit', { type: 'button' }, t('fv.edit'));
    edit.addEventListener('click', () => window.dispatchEvent(new CustomEvent('reelfactory:prefill', { detail: { templateId: fv.templateId, content: fvContent(), durationS: fv.durationS, ratio: fv.aspect } })));
    const thumb = h('img', { src: `/thumbs/${fv.templateId}.webp`, alt: '', width: '90', height: '160', loading: 'lazy' });
    thumb.addEventListener('error', () => { if (!thumb.dataset.f) { thumb.dataset.f = '1'; thumb.src = `/poster/${fv.templateId}.svg`; } }, { once: false });
    const card = h('article.fv', { 'aria-labelledby': 'fvH' },
      h('div.fv-thumb', {}, thumb, h('span.fv-ratio', {}, '9:16')),
      h('div.fv-body', {},
        h('span.fv-badge', {}, t('fv.badge')),
        h('h3.fv-h', { id: 'fvH' }, t('fv.h')),
        h('p.fv-sub', {}, t('fv.sub', { n: fv.durationS })),
        h('ul.fv-meta', {}, h('li', {}, t('fv.tpl', { id: fv.templateId, name: t('fv.tplName') })), h('li', {}, t('fv.ratio')), h('li', {}, t('fv.dur', { n: fv.durationS }))),
        h('figure.fv-q', {}, h('figcaption', {}, t('fv.contentH')), h('blockquote', {}, fvContent())),
        fvState.started ? h('p.fv-ok', { role: 'status', icon: IC.check }, t('fv.started')) : null,
        fvState.err ? h('p.fv-err', { role: 'alert' }, t('fv.err', { msg: fvState.err })) : null,
        h('div.fv-act', {}, go, fvState.started ? null : edit)),
      hide);
    slot.replaceChildren(card);
  }
  async function startFirst() {
    const fv = data?.firstVideo;
    if (!fv || fvState.sending) return;
    fvState = { ...fvState, sending: true, err: '' };
    renderCard();
    try {
      const r = await fetch('/api/jobs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: fv.templateId, content: fvContent(), durationS: fv.durationS, aspect: fv.aspect, mode: 'auto', model: 'auto', source: 'first-video', audio: { music: 'auto', voice: 'auto', sfx: true } }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(I.srv(j.error) || String(r.status));
      fvState = { ...fvState, sending: false, started: true };
      window.dispatchEvent(new Event('reelfactory:jobs-reload'));
    } catch (e) {
      fvState = { ...fvState, sending: false, err: e.message };
    }
    renderCard();
    slot.querySelector('.fv-ok, .fv-err')?.focus?.();
  }

  window.addEventListener('reelfactory:lang', () => { paintBtn(); if (dlg.open) render(); renderCard(); });

  // The first time
  paintBtn();
  load({ quiet: true }).then((d) => {
    if (d && !d.requiredOk && store.get(SEEN) !== missingSig()) open(false);
  });
})();
