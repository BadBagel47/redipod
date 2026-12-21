// How much later each voice reaches the other mic. Clip-on mics move with the speakers, so the
// delay changes a little over time and is tracked every 0.5 s. Used to line the mics up before
// they are mixed; mixing them unaligned makes the sound hollow or metallic (comb filtering).

import { SR, gauss, clip } from './dsp.js';
import { makeFft } from './fft.js';

export const LAG_WIN = SR / 2;          // 0.5 s
const NF = 32768, MAXLAG = Math.round(0.008 * SR);
let fft = null;

/**
 * For each 0.5 s window of a stereo chunk: the strongest delay of mic 2 after mic 1 (voice 1)
 * and of mic 1 after mic 2 (voice 2), with how clear each peak is (GCC-PHAT).
 * Windows follow the recording's own 0.5 s grid; `start` is the chunk's first sample in the
 * recording. Returns { k0: first window number, win: Float32Array [lag1, q1, lag2, q2] per window }.
 */
export function lagWindows(x0, x1, start) {
  fft ??= makeFft(NF);
  const k0 = Math.ceil(start / LAG_WIN), off = k0 * LAG_WIN - start;
  const nW = Math.max(0, Math.floor((x0.length - off) / LAG_WIN)), out = new Float32Array(nW * 4);
  const ar = new Float64Array(NF), ai = new Float64Array(NF), br = new Float64Array(NF), bi = new Float64Array(NF);
  for (let k = 0; k < nW; k++) {
    ar.fill(0); ai.fill(0); br.fill(0); bi.fill(0);
    const a = off + k * LAG_WIN;
    for (let i = 0; i < LAG_WIN; i++) {
      const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / LAG_WIN);
      ar[i] = x0[a + i] * w; br[i] = x1[a + i] * w;
    }
    fft(ar, ai); fft(br, bi);
    for (let f = 0; f < NF; f++) {
      const re = ar[f] * br[f] + ai[f] * bi[f], im = ar[f] * bi[f] - ai[f] * br[f], m = Math.hypot(re, im) + 1e-12;
      ar[f] = re / m; ai[f] = im / m;
    }
    fft(ar, ai, true);
    let p1 = 0, v1 = -Infinity, p2 = 0, v2 = -Infinity, sum = 0;
    for (let l = -MAXLAG; l <= MAXLAG; l++) {
      const v = ar[(l + NF) % NF];
      sum += Math.abs(v);
      if (l > 0 && v > v1) { v1 = v; p1 = l; }
      if (l < 0 && v > v2) { v2 = v; p2 = -l; }
    }
    const mean = sum / (2 * MAXLAG + 1) + 1e-12;
    out.set([p1, v1 / mean, p2, v2 / mean], k * 4);
  }
  return { k0, win: out };
}

/**
 * Smooth delay tracks (samples, one value per 0.5 s) for voice 1 (L1) and voice 2 (L2), using
 * only windows where that voice clearly dominates. dn: mic choice on the 50 ms grid.
 */
export function lagTracks(win, dn, vad) {
  const nW = win.length / 4;
  const make = (sign, off) => {
    const vals = new Float32Array(nW).fill(NaN);
    for (let k = 0; k < nW; k++) {
      let ok = 0;
      for (let j = k * 10; j < k * 10 + 10 && j < dn.length; j++) {
        const sp = !vad || vad[Math.min(vad.length - 1, Math.floor(j * 0.05 / 0.032))] > 0.6;
        if (sign * dn[j] >= 3 && sp) ok++;
      }
      if (ok >= 8 && win[k * 4 + off + 1] > 8) vals[k] = win[k * 4 + off];
    }
    const known = [];
    for (let k = 0; k < nW; k++) if (!Number.isNaN(vals[k])) known.push(k);
    if (known.length < 3) return null;
    // Median of 5 neighbouring estimates removes stray peaks
    const med = known.map((k, i) => {
      const s = known.slice(Math.max(0, i - 2), i + 3).map((j) => vals[j]).sort((a, b) => a - b);
      return s[s.length >> 1];
    });
    const track = new Float32Array(nW);
    let i = 0;
    for (let k = 0; k < nW; k++) {
      while (i + 1 < known.length && known[i + 1] <= k) i++;
      if (k <= known[0]) track[k] = med[0];
      else if (i + 1 >= known.length) track[k] = med[known.length - 1];
      else track[k] = med[i] + (med[i + 1] - med[i]) * clip((k - known[i]) / (known[i + 1] - known[i]), 0, 1);
    }
    return gauss(track, 2);
  };
  return { L1: make(1, 0), L2: make(-1, 2) };
}
