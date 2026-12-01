// frame rate common to both streams (word from template + edit video)
// "minimum 28px/capital ≥ 40px over 1080 frame" remains the same for all ratios.
// 9:16 is 1080 x 1920 (Reels/Shorts/TikTok, by default) · 16:9 is 1920 x 1080 (YouTube) · 4:3 is 1440 x 1080 · 3:4 is 1080 x 1440 (feed)
export const RATIOS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '4:3': { width: 1440, height: 1080 },
  '3:4': { width: 1080, height: 1440 },
};
export const RATIO_IDS = Object.keys(RATIOS);
export const DEFAULT_RATIO = '9:16';

/* * "16:9" | "16x9" | "16/9" | "1920x1080" | null → standard ratio code; empty → 9:16; weird → throw. */
export function normRatio(v) {
  if (v === undefined || v === null || v === '') return DEFAULT_RATIO;
  const s = String(v).trim().toLowerCase().replace(/\s+/g, '').replace(/[x×/]/, ':');
  if (RATIOS[s]) return s;
  const m = /^(\d{3,4}):(\d{3,4})$/.exec(s);
  if (m) { const r = ratioOfDims(Number(m[1]), Number(m[2])); if (r) return r; }
  throw new Error(`Frame rate not supported: "${v}" (select ${RATIO_IDS.join(', ')})`);
}
export const isRatio = (v) => Object.prototype.hasOwnProperty.call(RATIOS, v);
/* * {width, height} of the scale */
export function dimsOf(r) { return { ...RATIOS[isRatio(r) ? r : DEFAULT_RATIO] }; }
/* * The correct size is a ratio → code; no match → null. */
export function ratioOfDims(w, h) {
  for (const [id, d] of Object.entries(RATIOS)) if (d.width === Number(w) && d.height === Number(h)) return id;
  return null;
}
/* * The closest ratio to any frame w x h (source clip). */
export function nearestRatio(w, h) {
  const a = w / h;
  let best = DEFAULT_RATIO; let bd = Infinity;
  for (const [id, d] of Object.entries(RATIOS)) { const x = Math.abs(Math.log(a / (d.width / d.height))); if (x < bd) { bd = x; best = id; } }
  return best;
}
export const isLandscape = (r) => { const d = dimsOf(r); return d.width > d.height; };
/* *
 * Safe area (part of the frame) to place text/graphics. 9:16 left as is (click on Reels/Shorts/TikTok button: 120..960 px
 Other frames have no button layer → even margin ~6% horizontal, 7% up, below the subtitle.
 */
export function safeArea(r) {
  switch (isRatio(r) ? r : DEFAULT_RATIO) {
    case '16:9': return { x0: 0.06, x1: 0.94, y0: 0.07, y1: 0.9 };
    case '4:3': return { x0: 0.06, x1: 0.94, y0: 0.07, y1: 0.9 };
    case '3:4': return { x0: 0.07, x1: 0.93, y0: 0.07, y1: 0.86 };
    default: return { x0: 120 / 1080, x1: 960 / 1080, y0: 0.10, y1: 0.80 };
  }
}
