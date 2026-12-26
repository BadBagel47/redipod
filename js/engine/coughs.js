// F-040: finds coughs and says exactly where they are.

import { SR, percentile } from './dsp.js';

export const COUGH_VERSION = 1;
const PART = 28.8 * SR, LAP = SR, STEP = 0.48, WIN = 0.96, LINE = 0.2;

/** Turns scores per 0.48 s into places [{ a, b, p }], narrowed to the sound itself with the 50 ms levels d. */
export function coughPlaces(scores, d) {
  const l = Float32Array.from(d[0], (v, k) => Math.max(v, d[1][k])), out = [];
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] < LINE) continue;
    let e = i, best = i;
    while (e < scores.length && scores[e] >= LINE) { if (scores[e] > scores[best]) best = e; e++; }
    // The loudest moment inside the surest window; a word right after can be louder than the cough
    const w0 = Math.floor(best * STEP / 0.05), w1 = Math.min(l.length, Math.ceil((best * STEP + WIN) / 0.05));
    const k0 = Math.max(0, w0 - 10), k1 = Math.min(l.length, w1 + 10), p = scores[best];
    let top = w0;
    for (let k = w0; k < w1; k++) if (l[k] > l[top]) top = k;
    // Outwards while it stays within 14 dB, bridging 0.15 s between two coughs in a row
    const loud = (k) => k >= k0 && k < k1 && l[k] > l[top] - 14;
    let a = top, b = top + 1;
    while (loud(a - 1) || loud(a - 2) || loud(a - 3) || loud(a - 4)) a--;
    while (loud(b) || loud(b + 1) || loud(b + 2) || loud(b + 3)) b++;
    while (!loud(a)) a++;
    while (!loud(b - 1)) b--;
    const place = { a: Math.max(0, a * 0.05 - 0.05), b: b * 0.05 + 0.05, p }, prev = out[out.length - 1];
    if (prev && place.a < prev.b + 0.2) { prev.a = Math.min(prev.a, place.a); prev.b = Math.max(prev.b, place.b); prev.p = Math.max(prev.p, p); } else out.push(place);
    i = e;
  }
  return out;
}

export async function findCoughs(snd, d, signal, helpers = 2) {
  const T = snd.length, count = Math.max(1, Math.ceil((T - LAP) / PART)), scores = new Float32Array(Math.ceil(T / SR / STEP) + 2);
  const same = snd.x[0] === snd.x[1], gains = (same ? [0] : [0, 1]).map((c) => {
    let peak = 1; for (const v of snd.x[c]) { const q = v < 0 ? -v : v; if (q > peak) peak = q; }
    return [0.5 / peak, Math.pow(10, (-20 - percentile(d[c], 75)) / 20) * snd.scale.x];
  });
  const all = [];
  try {
    await new Promise((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
      let next = 0, left = count;
      const send = (w) => {
        if (next >= count) return;
        const k = next++, a = k * PART, b = Math.min(T, a + PART + LAP);
        w.postMessage({ id: k, mics: gains.map((g, c) => ({ x: snd.x[c].slice(a, b), gains: g })) });
      };
      for (let i = 0; i < Math.min(helpers, count); i++) {
        const w = new Worker(new URL('./cough-worker.js', import.meta.url), { type: 'module' });
        w.onerror = (e) => reject(new Error(e.message || 'Cough search stopped'));
        w.onmessage = ({ data: m }) => {
          if (m.type === 'error') { reject(new Error(m.message)); return; }
          const at = Math.round(m.id * PART / SR / STEP);
          m.p.forEach((v, j) => { if (at + j < scores.length) scores[at + j] = Math.max(scores[at + j], v); });
          if (--left === 0) resolve(); else send(w);
        };
        all.push(w); send(w);
      }
    });
  } finally { for (const w of all) w.terminate(); }
  return coughPlaces(scores, d);
}
