// Quick measurements on a sample of the episode, so the controls can show real numbers.

import { SR, percentile } from './dsp.js';
import { renderRange, renderOriginalStereo } from './mix.js';

// BS.1770 K-weighting at 48 kHz
const K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
const K2 = [1, -2, 1, -1.99004745483398, 0.99007225036621];

/** Mean square of the K-weighted signal per 100 ms block. */
export function kBlocks(x) {
  const n = Math.floor(x.length / 4800), out = new Float64Array(n);
  let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k * 4800; i < k * 4800 + 4800; i++) {
      const v = x[i];
      const y = K1[0] * v + K1[1] * a1 + K1[2] * a2 - K1[3] * b1 - K1[4] * b2;
      a2 = a1; a1 = v;
      const z = y - 2 * b1 + b2 - K2[3] * c1 - K2[4] * c2;
      b2 = b1; b1 = y; c2 = c1; c1 = z;
      s += z * z;
    }
    out[k] = s / 4800;
  }
  return out;
}

/** Integrated loudness from 100 ms block mean squares (gated, 400 ms windows). */
export function lufsOf(blocks) {
  const w = [];
  for (let k = 0; k + 4 <= blocks.length; k++) w.push((blocks[k] + blocks[k + 1] + blocks[k + 2] + blocks[k + 3]) / 4);
  const L = (ms) => -0.691 + 10 * Math.log10(ms);
  let kept = w.filter((v) => v > 0 && L(v) > -70);
  if (!kept.length) return null;
  const rel = L(kept.reduce((s, v) => s + v, 0) / kept.length) - 10;
  kept = kept.filter((v) => L(v) > rel);
  return kept.length ? L(kept.reduce((s, v) => s + v, 0) / kept.length) : null;
}

/** Start times of up to `count` windows of `len` seconds spread over the kept parts. */
export function sampleWindows(segs, count = 30, len = 4) {
  const total = segs.reduce((s, [a, b]) => s + b - a, 0);
  const out = [];
  for (let i = 0; i < count; i++) {
    let t = (i + 0.5) / count * total;
    for (const [a, b] of segs) {
      if (t <= b - a) { if (b - a >= len) out.push(Math.min(b - len, a + t)); break; }
      t -= b - a;
    }
  }
  return [...new Set(out.map((v) => Math.round(v * 10) / 10))];
}

/** 10 ms levels of the K-weighted signal (closer to how loud it sounds). */
function levels10(y) {
  const n = Math.floor(y.length / 480), out = new Float32Array(n);
  let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k * 480; i < k * 480 + 480; i++) {
      const v = y[i];
      const u = K1[0] * v + K1[1] * a1 + K1[2] * a2 - K1[3] * b1 - K1[4] * b2;
      a2 = a1; a1 = v;
      const z = u - 2 * b1 + b2 - K2[3] * c1 - K2[4] * c2;
      b2 = b1; b1 = u; c2 = c1; c1 = z;
      s += z * z;
    }
    out[k] = 10 * Math.log10(s / 480 + 1e-12);
  }
  return out;
}

/**
 * Loudness of the processed sound (before export gain), how much room sound in the pauses the
 * echo reduction removes, and how far apart the two voices end up.
 */
export async function measure(snd, st, regions, segs, mode = 'processed', isStale = () => false) {
  const wins = sampleWindows(segs, 12, 3);
  const g = snd.grids;
  let blocks = [], peak = 0;
  const pauses = [], speech = [], dry0 = [], v1 = [], v2 = [];
  for (const t of wins) {
    await new Promise((r) => setTimeout(r, 0));
    if (isStale()) return null;
    const a = Math.round(t * SR), b = a + 3 * SR;
    const y = renderRange(snd, a, b, st, regions, mode);
    blocks = blocks.concat(Array.from(kBlocks(y)));
    for (const v of y) { const q = v < 0 ? -v : v; if (q > peak) peak = q; }
    if (!snd.ready) continue;
    const l = levels10(y);
    const echo = mode === 'processed';
    const l0 = echo ? levels10(renderRange(snd, a, b, { ...st, echo: 0, keep: 0 }, [], 'processed')) : null;
    for (let k = 0; k < l.length; k++) {
      const tt = t + (k + 0.5) * 0.01, vi = g.vadIn[Math.min(g.vadIn.length - 1, Math.floor(tt / 0.032))];
      if (vi < 0.15) { if (echo) { pauses.push(l[k]); dry0.push(l0[k]); } }
      else if (vi > 0.8) {
        speech.push(l[k]);
        const dn = g.dn[Math.min(g.dn.length - 1, Math.floor(tt / 0.05))];
        if (dn > 4) v1.push(l[k]); else if (dn < -4) v2.push(l[k]);
      }
    }
  }
  const lufs = lufsOf(blocks);
  const out = { lufs, peak: peak > 0 ? 20 * Math.log10(peak) : -Infinity };
  if (pauses.length > 50) out.echoDb = Math.max(0, percentile(dry0, 50) - percentile(pauses, 50));
  if (v1.length > 50 && v2.length > 50) out.voiceDiff = percentile(v1, 50) - percentile(v2, 50);
  return out;
}

/** Loudness of the recording played in stereo, one mic per side (sampled). */
export function stereoLoudness(snd) {
  const wins = sampleWindows([[0, snd.length / SR]], 20, 3);
  let blocks = [];
  for (const t of wins) {
    const a = Math.round(t * SR), [L, R] = renderOriginalStereo(snd, a, a + 3 * SR);
    const bl = kBlocks(L), br = kBlocks(R);
    blocks = blocks.concat(Array.from(bl, (v, k) => v + br[k]));
  }
  return lufsOf(blocks);
}
