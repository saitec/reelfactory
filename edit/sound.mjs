// Read from analysis.json (silent interval + 10 ms vocal range amplitude line due to `reeledit analyze` to place the incision
// in the place where the voice actually interrupts, not at the whisper's edge.
// Every moment is a source second.

export const TAIL_Q = 0.12;  // left after the voice is off (in silence)
export const LEAD_Q = 0.10;  // leave before the voice goes up again
export const REACH = 0.35;   // no gap: find the lowest point in this fraction of a second around the edge of the letter

/* * Without analysis.env, it's just going to be silent `env` = null. */
export function soundOf(analysis) {
  const quiet = (analysis?.quiet || []).map(([a, b]) => [a, b]);
  const E = analysis?.env && Array.isArray(analysis.env.db) && analysis.env.db.length ? analysis.env : null;
  const hop = E?.hop || 0.01;
  // "interrupt" threshold: below the silent threshold + 1/4 way up to the pitch (minimum 4 dB)
  const breakDb = E ? E.threshold + Math.max(4, 0.25 * (E.speech - E.threshold)) : null;
  const at = (t) => (E ? E.db[Math.min(E.db.length - 1, Math.max(0, Math.round(t / hop)))] : null);
  /* * Average 30 ms around each step in [t0, t1] → [{t, db}]. */
  const smooth = (t0, t1) => {
    if (!E || t1 <= t0) return [];
    const i0 = Math.max(0, Math.round(t0 / hop)); const i1 = Math.min(E.db.length - 1, Math.round(t1 / hop));
    const out = [];
    for (let i = i0; i <= i1; i++) {
      const a = E.db[Math.max(0, i - 1)]; const b = E.db[i]; const c = E.db[Math.min(E.db.length - 1, i + 1)];
      out.push({ t: i * hop, db: (a + b + c) / 3 });
    }
    return out;
  };
  return {
    env: E, quiet, breakDb, at,
    /* * The longest interval touches [a, b]: {q0, q1} (the real map of the interval, not cut by [a,b]) or null. */
    quietTouching(a, b) {
      let best = null;
      for (const [q0, q1] of quiet) {
        const lo = Math.max(q0, a); const hi = Math.min(q1, b);
        if (hi > lo && (!best || hi - lo > best.len)) best = { q0, q1, len: hi - lo };
      }
      return best;
    },
    /* * The deepest place (30 ms) in [t0, t1]; the lowest (≤ 1 dB) takes place later when late, earlier when not. */
    quietest(t0, t1, late = false) {
      const s = smooth(t0, t1);
      if (!s.length) return (t0 + t1) / 2;
      const min = Math.min(...s.map((x) => x.db));
      const near = s.filter((x) => x.db <= min + 1);
      return (late ? near[near.length - 1] : near[0]).t;
    },
    /* * In [t0, t1] there is no voice interrupt (there is a silence interval, or pit down below breakDb) */
    hasBreak(t0, t1) {
      if (this.quietTouching(t0, t1)) return true;
      if (!E) return true;
      const s = smooth(t0, t1);
      return !s.length || Math.min(...s.map((x) => x.db)) <= breakDb;
    },
  };
}

/* *
 * Where the cut begins after the word hold `a` (the omission/following begins with `nextS`, ending at `limit`): in the silence after the word
 * a little; the voice immediately is at its most upright right after the letter (as opposed to holding it, because whispering or pronouncing ends the word early).
 * Returns null when no voice can be read (for old code).
 */
export function cutAfter(snd, a, nextS, limit) {
  const q = snd.quietTouching(a.e - 0.06, Math.max(nextS, a.e) + 0.10);
  if (q) return Math.min(Math.max(q.q0, a.s + 0.02) + TAIL_Q, q.q1);
  if (!snd.env) return null;
  return snd.quietest(a.e - 0.03, Math.max(a.e, Math.min(limit, a.e + REACH)), true);
}

/* * All the cuts before "hold" `b` (prefix ending in `prevE`, starting at `limit`). */
export function cutBefore(snd, b, prevE, limit) {
  const q = snd.quietTouching(Math.min(prevE, b.s) - 0.10, b.s + 0.06);
  if (q) return Math.max(Math.min(q.q1, b.e - 0.02) - LEAD_Q, q.q0);
  if (!snd.env) return null;
  return snd.quietest(Math.min(b.s, Math.max(limit, b.s - REACH)), b.s + 0.03, false);
}
