// Studio's graphical preview frame: run in <iframe sandbox="allow-scripts"> (Origin blank: cannot read cookie,
// API, parent page). View from the parent page through postMessage: {type:'scene', css, html, G} (HTML/CSS by edit/graphics.mjs
// set up server-side, the text is escaped, exactly like HyperFrames) and then {type:'t', t} to draw the correct frame (gfxRender purely by t).
(() => {
  let G = []; let last = 0;
  const root = document.getElementById('root');
  const css = document.getElementById('gcss');
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return; // only receive from frame page
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'scene' && typeof m.html === 'string' && typeof m.css === 'string' && Array.isArray(m.G)) {
      css.textContent = m.css;
      root.innerHTML = m.html; // in the sandbox; HTML from the server (has escaped), no data can run outside the frame
      G = m.G;
      try { window.gfxRender(last, G); } catch { /* The scene doesn't match */ }
    } else if (m.type === 't' && Number.isFinite(m.t)) {
      last = m.t;
      try { window.gfxRender(m.t, G); } catch { /* Let it go */ }
    }
  });
  window.parent.postMessage({ type: 'gfx-ready' }, '*');
})();
