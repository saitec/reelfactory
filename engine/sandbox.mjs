// Key engine when setting up the scene written by AI (THIET-KE sample package, L1 - L4 rule).
// - restrictMode(): the flag REELFACTORY_RESTRICT = all | community | off (by default see DEFAULT_RESTRICT).
// - assertJail(): when there is REELFACTORY_JAIL (runClaude set for the Claude process), the scene folder and file out of
// preview/render must be in jail, wrong then exit code 2 (L3).
// - withCsp(): insert <meta CSP> + script blocks navigation/popup to index.html while HyperFrames is running,
// is done returning the original + mtime (L4).
// - offlineEnv(): enabled HyperFrames restricted network: Chromium could not reach the internal address (127.0.0.1 other port,
// LAN). It does not block the public Internet through http (WEB
import fs from 'node:fs';
import path from 'node:path';

/* * Default when not set to REELFACTORY_RESTRICT. Replaced after running 3 counter jobs (THIET-KE §7, §9). */
export const DEFAULT_RESTRICT = 'all';
export const RESTRICT_MODES = ['all', 'community', 'off'];

/* * 'all' (all running patterns) | 'community' | 'off' (as before, not locked). */
export function restrictMode(env = process.env) {
  const v = String(env.REELFACTORY_RESTRICT ?? '').trim().toLowerCase();
  return RESTRICT_MODES.includes(v) ? v : DEFAULT_RESTRICT;
}
/* * Job of the source sample `source` ('builtin' | 'local' | 'pack') has a key run */
export function isRestrictedSource(source = 'builtin', env = process.env) {
  if (source !== 'builtin') return true;
  return restrictMode(env) === 'all';
}
/* * CSP + Chromium wireless is enabled or not: always on, unless the flag is off and the scene does not belong to the key-run job. */
export function lockEngine(restricted = false, env = process.env) {
  return !!restricted || restrictMode(env) !== 'off';
}

export const CSP = "default-src 'self' 'unsafe-inline' data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'";
// CSP does not block navigation (location=, window.open) and HyperFrames cannot lock Chromium from the public Internet
// (tried: PRODUCER_RESTRICT_PAGE_NETWORK blocks only the internal address; public http image is still loaded) → added block script
// navigate with the Navigation API + disable window.open, run ALL scripts of the scene.
//
// iframe about:blank has its own window.open (frames[0].open) and <a target=_blank> opens a new window without script blocking →
// every line that enters an element into the DOM tree goes through a filter:
//  - createElement/createElementNS('iframe'|'frame'|'object'|'embed'|'base'|'form'|…) ra <div>;
//  - innerHTML / outerHTML / insertAdjacentHTML / setHTMLUnsafe / document.write / execCommand('insertHTML'):
// built on top of a similar type OF element (iframe not connected to document, no window, no run onload),
// remove the ban card, and then move the button to its original location;
//  - appendChild / insertBefore / replaceChild / append / prepend / before / after / replaceWith / replaceChildren /
// insertAdjacentElement · Range.insertNode · surroundContents: filter the node (and its subtree) before inserting;
// - DOMParser · createContextualFragment · cloneNode · importNode · adoptNode · XSLT: filtered the result;
//  - <a>/<area>: remove target property (insert and click, including detachable elements) → navigation only in
// this window, blocked by the Navigation API; form.submit/requestSubmit invalid; document.open 3 argument (= window.open) returns null;
// - MutationObserver removes again (the end grid, for the available tags in static HTML).
// The following function is inserted into the toString view, without using an external variable.
function reelfactoryGuard() {
  var W = window, D = Document.prototype, E = Element.prototype, N = Node.prototype, F = DocumentFragment.prototype;
  var dp = Object.defineProperty, gd = Object.getOwnPropertyDescriptor;
  var lock = function (o, k, v) { try { dp(o, k, { value: v, writable: false, configurable: false }); } catch (_) { /* Let it go */ } };
  var HTML = 'http://www.w3.org/1999/xhtml';
  var BAD_TAG = /^(i?frame|frameset|object|embed|portal|fencedframe|base|form)$/i;
  var DROP = 'iframe,frame,frameset,object,embed,portal,fencedframe,base,form,meta[http-equiv],script[type=speculationrules],'
    + 'link[rel~=prefetch],link[rel~=prerender],link[rel~=dns-prefetch],link[rel~=preconnect]';
  var LINK = 'a,area';
  var RISKY = /<(?:i?frame|frameset|object|embed|portal|fencedframe|base|form|a|area|meta|link|script)[\s/>]/i;
  // keep the original: the script overwrites the prototype and doesn't fool the filter
  var nodeType = gd(N, 'nodeType').get, parentNode = gd(N, 'parentNode').get, firstChild = gd(N, 'firstChild').get;
  var nextSibling = gd(N, 'nextSibling').get, localName = gd(E, 'localName').get, nsURI = gd(E, 'namespaceURI').get;
  var appendChild = N.appendChild, insertBefore = N.insertBefore, replaceChild = N.replaceChild, removeChild = N.removeChild;
  var cloneNode = N.cloneNode, matches = E.matches, removeAttr = E.removeAttribute, addEv = EventTarget.prototype.addEventListener;
  var qsaE = E.querySelectorAll, qsaF = F.querySelectorAll, qsaD = D.querySelectorAll;
  var createElement = D.createElement, createElementNS = D.createElementNS, createComment = D.createComment;
  var createFragment = D.createDocumentFragment;
  var ih = gd(E, 'innerHTML');
  var armed = new WeakSet();
  var unTarget = function () { try { removeAttr.call(this, 'target'); } catch (_) { /* Let it go */ } };
  function arm(a) {
    unTarget.call(a);
    if (!armed.has(a)) { armed.add(a); addEv.call(a, 'click', unTarget, true); }
  }
  function qsa(root, sel) {
    var k = nodeType.call(root);
    return k === 1 ? qsaE.call(root, sel) : k === 11 ? qsaF.call(root, sel) : k === 9 ? qsaD.call(root, sel) : [];
  }
  function clean(root) {
    var l = qsa(root, DROP), i, p;
    for (i = 0; i < l.length; i++) { p = parentNode.call(l[i]); if (p) removeChild.call(p, l[i]); }
    l = qsa(root, LINK);
    for (i = 0; i < l.length; i++) arm(l[i]);
    return root;
  }
  /* * The button is about to be inserted: no tab → blank footnote; the rest of the tab in the subtree is removed. */
  function scrub(n) {
    if (!n || (typeof n !== 'object' && typeof n !== 'function')) return n;
    var k;
    try { k = nodeType.call(n); } catch (_) { return n; }
    if (k === 1) {
      if (matches.call(n, DROP)) return createComment.call(document, 'reelfactory: release blocked card');
      if (matches.call(n, LINK)) arm(n);
      clean(n);
    } else if (k === 11 || k === 9) clean(n);
    return n;
  }
  /* * Separate elements of the same type as context (so that the browser parses HTML exactly as it is in real place). */
  function ctx(el) {
    var name = 'div', ns = HTML;
    try {
      if (el && nodeType.call(el) === 1) { name = localName.call(el); ns = nsURI.call(el) || HTML; }
      if (name.indexOf('-') >= 0 || BAD_TAG.test(name) || name === 'template') { name = 'div'; ns = HTML; }
    } catch (_) { name = 'div'; ns = HTML; }
    return createElementNS.call(document, ns, name);
  }
  function parsed(context, html) {
    var c = ctx(context);
    ih.set.call(c, html);
    clean(c);
    var f = createFragment.call(document), x;
    while ((x = firstChild.call(c))) appendChild.call(f, x);
    return f;
  }
  var isTemplate = function (el) { try { return localName.call(el) === 'template' && nsURI.call(el) === HTML; } catch (_) { return false; } };

  // ---- navigation + pop-up ---- what is it?
  try { navigation.addEventListener('navigate', function (e) { if (e.cancelable && !e.hashChange) e.preventDefault(); }); } catch (_) { /* Let it go */ }
  lock(W, 'open', function () { return null; });
  try { dp(HTMLIFrameElement.prototype, 'contentWindow', { get: function () { return null; }, configurable: false }); } catch (_) { /* Let it go */ }
  try { dp(HTMLIFrameElement.prototype, 'contentDocument', { get: function () { return null; }, configurable: false }); } catch (_) { /* Let it go */ }
  try { lock(HTMLFormElement.prototype, 'submit', function () {}); lock(HTMLFormElement.prototype, 'requestSubmit', function () {}); } catch (_) { /* Let it go */ }
  addEv.call(W, 'click', function (e) {
    var p = e.composedPath ? e.composedPath() : [];
    for (var i = 0; i < p.length; i++) if (p[i] && p[i].nodeType === 1 && (p[i].localName === 'a' || p[i].localName === 'area')) arm(p[i]);
  }, true);
  addEv.call(W, 'submit', function (e) { e.preventDefault(); }, true);

  // ---- creates the element ----
  lock(D, 'createElement', function (n, o) {
    var el = createElement.call(this, BAD_TAG.test(String(n)) ? 'div' : n, o);
    if (matches.call(el, LINK)) arm(el);
    return el;
  });
  lock(D, 'createElementNS', function (ns, q, o) {
    var local = String(q).split(':').pop();
    var el = BAD_TAG.test(local) ? createElementNS.call(this, HTML, 'div') : createElementNS.call(this, ns, q, o);
    if (matches.call(el, LINK)) arm(el);
    return el;
  });

  // ---- the HTML string ----
  var setInner = function (v) {
    var s = String(v);
    if (!RISKY.test(s) || isTemplate(this)) return ih.set.call(this, s);
    var f = parsed(this, s);
    ih.set.call(this, '');
    appendChild.call(this, f);
  };
  try { dp(E, 'innerHTML', { get: ih.get, set: setInner, configurable: false }); } catch (_) { /* Let it go */ }
  try {
    var sih = gd(ShadowRoot.prototype, 'innerHTML');
    if (sih) {
      dp(ShadowRoot.prototype, 'innerHTML', {
        get: sih.get, configurable: false,
        set: function (v) { var s = String(v); if (!RISKY.test(s)) return sih.set.call(this, s); var f = parsed(this.host, s); sih.set.call(this, ''); appendChild.call(this, f); },
      });
    }
  } catch (_) { /* Let it go */ }
  try {
    var oh = gd(E, 'outerHTML');
    dp(E, 'outerHTML', {
      get: oh.get, configurable: false,
      set: function (v) {
        var s = String(v), p = parentNode.call(this);
        if (!RISKY.test(s) || !p || nodeType.call(p) === 9) return oh.set.call(this, s);
        replaceChild.call(p, parsed(nodeType.call(p) === 1 ? p : null, s), this);
      },
    });
  } catch (_) { /* Let it go */ }
  var iah = E.insertAdjacentHTML;
  lock(E, 'insertAdjacentHTML', function (pos, v) {
    var s = String(v), w = String(pos).toLowerCase(), p = parentNode.call(this);
    if (!RISKY.test(s)) return iah.call(this, pos, s);
    if (w === 'afterbegin') return insertBefore.call(this, parsed(this, s), firstChild.call(this));
    if (w === 'beforeend') return appendChild.call(this, parsed(this, s));
    if ((w === 'beforebegin' || w === 'afterend') && p && nodeType.call(p) !== 9) {
      return insertBefore.call(p, parsed(nodeType.call(p) === 1 ? p : null, s), w === 'beforebegin' ? this : nextSibling.call(this));
    }
    return iah.call(this, pos, s); // wrong position · no parent: let the original report error
  });
  // setHTMLUnsafe · parseHTMLUnsave is built by declaring shadow root (querySelectorAll not displayed) → go to innerHTML path
  if (E.setHTMLUnsafe) lock(E, 'setHTMLUnsafe', function (v) { setInner.call(this, v); });
  try { if (ShadowRoot.prototype.setHTMLUnsafe) lock(ShadowRoot.prototype, 'setHTMLUnsafe', function (v) { this.innerHTML = v; }); } catch (_) { /* Let it go */ }
  if (Document.parseHTMLUnsafe) lock(Document, 'parseHTMLUnsafe', function (v) { return new DOMParser().parseFromString(String(v), 'text/html'); });
  var dw = D.write, dwl = D.writeln, dop = D.open, dex = D.execCommand;
  var safeHtml = function (s) { if (!RISKY.test(s)) return s; var c = ctx(null); ih.set.call(c, s); clean(c); return ih.get.call(c); };
  lock(D, 'write', function () { return dw.call(this, safeHtml(Array.prototype.join.call(arguments, ''))); });
  lock(D, 'writeln', function () { return dwl.call(this, safeHtml(Array.prototype.join.call(arguments, ''))); });
  lock(D, 'open', function () { return arguments.length > 2 ? null : dop.apply(this, arguments); });
  if (dex) lock(D, 'execCommand', function (cmd, ui, val) { return /^inserthtml$/i.test(String(cmd)) ? dex.call(this, 'insertText', ui, String(val)) : dex.apply(this, arguments); });

  // ---- insert the button ----
  lock(N, 'appendChild', function (n) { var x = scrub(n); appendChild.call(this, x); return n; });
  lock(N, 'insertBefore', function (n, r) { var x = scrub(n); insertBefore.call(this, x, r); return n; });
  lock(N, 'replaceChild', function (n, o) { replaceChild.call(this, scrub(n), o); return o; });
  var wrapArgs = function (proto, names) {
    names.forEach(function (k) {
      var f = proto[k];
      if (typeof f === 'function') lock(proto, k, function () { return f.apply(this, Array.prototype.map.call(arguments, scrub)); });
    });
  };
  wrapArgs(E, ['append', 'prepend', 'before', 'after', 'replaceWith', 'replaceChildren']);
  wrapArgs(F, ['append', 'prepend', 'replaceChildren']);
  wrapArgs(D, ['append', 'prepend', 'replaceChildren']);
  wrapArgs(CharacterData.prototype, ['before', 'after', 'replaceWith']);
  try { wrapArgs(DocumentType.prototype, ['before', 'after', 'replaceWith']); } catch (_) { /* Let it go */ }
  var iae = E.insertAdjacentElement;
  lock(E, 'insertAdjacentElement', function (pos, el) { var x = scrub(el); return x === el ? iae.call(this, pos, el) : null; });
  var R = Range.prototype, rin = R.insertNode, rsc = R.surroundContents, rcc = R.cloneContents, rcf = R.createContextualFragment;
  lock(R, 'insertNode', function (n) { return rin.call(this, scrub(n)); });
  lock(R, 'surroundContents', function (n) { var x = scrub(n); return x === n ? rsc.call(this, n) : undefined; });
  lock(R, 'cloneContents', function () { return clean(rcc.call(this)); });
  lock(R, 'createContextualFragment', function (s) { return clean(rcf.call(this, s)); });

  // ---- button from another place ----
  lock(N, 'cloneNode', function (deep) { return scrub(cloneNode.call(this, deep)); });
  var imp = D.importNode, adp = D.adoptNode;
  lock(D, 'importNode', function (n, deep) { return scrub(imp.call(this, n, deep)); });
  lock(D, 'adoptNode', function (n) { return scrub(adp.call(this, n)); });
  var pfs = DOMParser.prototype.parseFromString;
  lock(DOMParser.prototype, 'parseFromString', function (s, type) { return clean(pfs.call(this, s, type)); });
  try {
    var X = XSLTProcessor.prototype, xf = X.transformToFragment, xd = X.transformToDocument;
    lock(X, 'transformToFragment', function (a, b) { var r = xf.call(this, a, b); return r ? clean(r) : r; });
    lock(X, 'transformToDocument', function (a) { var r = xd.call(this, a); return r ? clean(r) : r; });
  } catch (_) { /* Let it go */ }

  // ---- end grid: tag available in static HTML · which line goes ----
  try {
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var a = recs[i].addedNodes;
        for (var j = 0; j < a.length; j++) {
          var n = a[j];
          if (nodeType.call(n) !== 1) continue;
          if (matches.call(n, DROP)) { var p = parentNode.call(n); if (p) removeChild.call(p, n); } else { if (matches.call(n, LINK)) arm(n); clean(n); }
        }
        if (recs[i].type === 'attributes' && recs[i].target.nodeType === 1 && matches.call(recs[i].target, LINK)) arm(recs[i].target);
      }
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['target'] });
  } catch (_) { /* Let it go */ }
}
const GUARD = `(${reelfactoryGuard.toString()})();`;
const CSP_TAG = `<meta http-equiv="Content-Security-Policy" content="${CSP}" data-reelfactory-csp="1"><script data-reelfactory-csp="1">${GUARD}</script>`;
const CSP_RE = /<meta[^>]*data-reelfactory-csp="1"[^>]*><script data-reelfactory-csp="1">[\s\S]*?<\/script>\s*/gi;

/* *
 * Insert the CSP tag at the beginning of the document (later) <!doctype>, before all other cards, including the preset script <head>).
 * The browser presses all CSPs at once (the policy's traffic), so the scene adding more fluid CSPs is not relaxed either.
 */
export function injectCsp(html) {
  const clean = html.replace(CSP_RE, '');
  const m = /^﻿?\s*<!doctype[^>]*>/i.exec(clean);
  if (m) return clean.slice(0, m[0].length) + '\n' + CSP_TAG + clean.slice(m[0].length);
  return CSP_TAG + '\n' + clean;
}

/* * Run fn() while the scene's index.html carries CSP; when finished, return the correct byte + mtime (Claude is editing this file). */
export async function withCsp(sceneDir, fn, on = true) {
  if (!on) return fn();
  const file = path.join(sceneDir, 'index.html');
  let orig = null;
  let st = null;
  try { orig = fs.readFileSync(file); st = fs.statSync(file); } catch { return fn(); }
  fs.writeFileSync(file, injectCsp(orig.toString('utf8')));
  try {
    return await fn();
  } finally {
    try { fs.writeFileSync(file, orig); fs.utimesSync(file, st.atime, st.mtime); } catch { /* Let it go */ }
  }
}

/* * Switching the environment for HyperFrames so that Chromium is not networked. on = lockEngine(restricted). */
export function offlineEnv(on = true) {
  if (!on) return {};
  return {
    PRODUCER_RESTRICT_PAGE_NETWORK: '1',
    // HyperFrames reverse proxy pointing to dead port 9
    // (snapshot command does not go through this proxy) → This layer is only secure with internal addresses; blocking the public Internet is a matter of
    // CSP + script block (withCsp). Keep this variable in the room when later HyperFrames respect it.
    HYPERFRAMES_CAPTURE_PROXY: 'http://127.0.0.1:9',
  };
}

/* * Exit code when jailbreaking (preview.mjs · render.mjs catches this error and process.exit(2)). */
export class JailError extends Error {
  constructor(msg) { super(msg); this.code = 'REELFACTORY_JAIL'; }
}
function real(p) {
  // file not present (vd -o preview.jpg first time): realpath nearest parent directory is true + remainder
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...rest.reverse()); } catch { /* Not yet */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.push(path.basename(cur));
    cur = up;
  }
}
function inside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
/* * There is REELFACTORY_JAIL: all paths (view directory, file out) must be in the jail after realpath */
export function assertJail(paths, env = process.env) {
  const jail = env.REELFACTORY_JAIL;
  if (!jail) return;
  const j = real(jail);
  for (const p of paths.filter(Boolean)) {
    const r = real(p);
    if (!inside(r, j)) throw new JailError(`Exit paths from the job directory blocked: ${p}`);
  }
}

/* * The secret environment variable: omitted from the env of Claude/HyperFrames (L2) process. */
export function stripSecrets(env = process.env, { keep = [] } = {}) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (/KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL/i.test(k) && !keep.includes(k)) continue;
    out[k] = v;
  }
  return out;
}
