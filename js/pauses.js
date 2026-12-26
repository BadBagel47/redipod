// Finds pauses, the likely start after an opening chat, and where the sound ends.
// Works on the 50 ms levels per mic and the speech detection from the first processing step.

import { percentile } from './engine/dsp.js';

const D = 0.05, V = 0.032;
const SHORT = 0.16;   // a click or breath shorter than this does not end a pause

const loudest = (d) => Float32Array.from(d[0], (v, k) => Math.max(v, d[1][k]));
/** Level (dB) above which something is heard: 17 dB under the usual talking level. */
const line = (l) => percentile(l, 60) - 17;

/** Quiet stretches without speech, [a, b] in seconds, at least `min` long. vad may be null before processing. */
export function findPauses(d, vad, min = 0.5, dur = d[0].length * D) {
  const l = loudest(d), lim = line(l), K = l.length, on = new Uint8Array(K);
  for (let k = 0; k < K; k++) {
    const heard = vad ? vad[Math.min(vad.length - 1, Math.floor((k + 0.5) * D / V))] > 0.5 || l[k] > lim + 6 : l[k] > lim;
    on[k] = heard ? 1 : 0;
  }
  const runs = [];
  for (let k = 0; k < K;) { let e = k; while (e < K && on[e] === on[k]) e++; runs.push([k, e, on[k]]); k = e; }
  const out = [];
  let a = null, b = 0;
  const close = () => { if (a != null && (b - a) * D >= min) out.push([a * D, Math.min(dur, b * D)]); a = null; };
  for (const [s, e, heard] of runs) {
    if (heard && (e - s) * D > SHORT) close();
    else if (!heard) { a ??= s; b = e; }
  }
  close();
  return out;
}

/**
 * Likely starts of the episode: the talk that follows a clear pause near the beginning, longest pause first.
 * Silence before anyone has spoken only counts when there is nothing better.
 */
export function startCandidates(d, vad, dur) {
  const until = Math.min(180, dur / 3), found = findPauses(d, vad, 1.2, dur).filter(([a, b]) => a < until && b < dur - 1);
  const lead = found.filter(([a]) => a < 0.3), after = found.filter(([a]) => a >= 0.3);
  return [...after.sort((p, q) => q[1] - q[0] - (p[1] - p[0])), ...lead].slice(0, 5).map(([a, b]) => ({ t: Math.max(0, b - 0.2), pause: b - a }));
}

/** A function that tells where the last sound before a time ends (seconds). */
export function soundEnd(d, vad) {
  const l = loudest(d), lim = line(l), K = l.length;
  const on = (k) => k >= 0 && k < K && (l[k] > lim || (vad && vad[Math.min(vad.length - 1, Math.floor((k + 0.5) * D / V))] > 0.6));
  return (before, from = 0) => {
    for (let k = Math.min(K, Math.ceil(before / D)) - 1; k * D >= from; k--) if (on(k) && (on(k - 1) || on(k - 2))) return Math.min(before, (k + 1) * D);
    return from;
  };
}
