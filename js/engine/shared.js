// B-029: recordings where both mics hear both voices about equally, for example a phone's own two mics.
// There is no "own mic" per voice to choose, so the two channels are lined up in time for whoever is
// speaking and added together, and one level curve is used for the sum.

import { gauss, percentile, clip } from './dsp.js';
import { makeFft } from './fft.js';
import { curves } from './mix.js';
import { VAD_HOP } from './vad.js';

const STEP = 4800, WIN = 6400, N = 8192, MAXLAG = 32;   // 0.1 s steps, 0.4 s windows at 16 kHz, 2 ms

/** Share of the speech where the mics are within 3 dB: 0.06–0.24 in episodes 1–5, 0.76 in episode 6. */
export function sharedShare(diff, vad) {
  let n = 0, s = 0;
  for (let k = 0; k < diff.length; k++) {
    if (vad[Math.min(vad.length - 1, Math.floor(k * 0.05 / 0.032))] <= 0.6) continue;
    n++; if (Math.abs(diff[k]) < 3) s++;
  }
  return n > 100 ? s / n : 0;
}
export const SHARED_LINE = 0.45;

/** The same judged from the loud parts only, before any processing: 0.03-0.17 in episodes 1–5, 0.63 in episode 6. */
export function earlyShare(d) {
  const l = Float32Array.from(d[0], (v, k) => Math.max(v, d[1][k])), line = percentile(l, 60) - 6;
  let n = 0, s = 0;
  for (let k = 0; k < l.length; k++) if (l[k] > line) { n++; if (Math.abs(d[0][k] - d[1][k] + 1.5) < 3) s++; }
  return n > 100 ? s / n : 0;
}

/** Changes snd.grids so the mixer adds the lined-up channels. Pauses now and then so the page stays responsive. */
export async function useShared(snd, isStale = () => false) {
  const g = snd.grids, T = snd.length, K = Math.max(1, Math.floor(T / STEP)), [X0, X1] = snd.x;
  const fft = makeFft(N), R = new Float64Array(N), I = new Float64Array(N), Cr = new Float64Array(N), Ci = new Float64Array(N);
  const w = new Float64Array(WIN).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN));
  const nl = 2 * MAXLAG + 1, C = Array.from({ length: nl }, () => new Float32Array(K));
  const lo = Math.round(300 * N / 16000), hi = Math.round(4000 * N / 16000);
  for (let k = 0; k < K; k++) {
    if (k % 200 === 199) { await new Promise((r) => setTimeout(r, 0)); if (isStale()) return false; }
    const s0 = k * STEP + STEP / 2 - WIN * 3 / 2;
    R.fill(0); I.fill(0);
    for (let i = 0; i < WIN; i++) {
      const s = s0 + i * 3;
      if (s < 1 || s + 1 >= T) continue;
      R[i] = (X0[s - 1] + X0[s] + X0[s + 1]) * w[i]; I[i] = (X1[s - 1] + X1[s] + X1[s + 1]) * w[i];
    }
    fft(R, I);
    Cr.fill(0); Ci.fill(0);
    for (let f = lo; f < hi; f++) {
      const q = N - f, ar = (R[f] + R[q]) / 2, ai = (I[f] - I[q]) / 2, br = (I[f] + I[q]) / 2, bi = (R[q] - R[f]) / 2;
      Cr[f] = ar * br + ai * bi; Ci[f] = ai * br - ar * bi;      // A · conj(B)
      Cr[q] = Cr[f]; Ci[q] = -Ci[f];
    }
    fft(Cr, Ci, true);
    let e = 1e-9; for (let l = 0; l < nl; l++) { const v = Cr[(l - MAXLAG + N) % N]; C[l][k] = v; if (Math.abs(v) > e) e = Math.abs(v); }
    for (let l = 0; l < nl; l++) C[l][k] /= Math.sqrt(e);        // loud moments count more, but not all
  }
  const S = C.map((row) => gauss(row, 2)), lag = new Float32Array(K), talk = [];
  for (let k = 0; k < K; k++) {
    let b = 0; for (let l = 1; l < nl; l++) if (S[l][k] > S[b][k]) b = l;
    let p = b; if (b > 0 && b < nl - 1) { const a = S[b - 1][k], m = S[b][k], c = S[b + 1][k], d = a - 2 * m + c; if (d < 0) p = b + 0.5 * (a - c) / d; }
    lag[k] = (p - MAXLAG) * 3;   // 48 kHz samples: x0(t) looks like x1(t - lag)
    if (g.vadIn[Math.min(g.vadIn.length - 1, Math.floor((k + 0.5) * STEP / VAD_HOP))] > 0.6) talk.push(k);
  }
  // Two groups of delays, one per place someone speaks from
  const L = talk.map((k) => lag[k]);
  let c0 = percentile(L, 15), c1 = percentile(L, 85);
  for (let it = 0; it < 12; it++) {
    const a = L.filter((v) => Math.abs(v - c0) <= Math.abs(v - c1)), b = L.filter((v) => Math.abs(v - c0) > Math.abs(v - c1));
    if (a.length) c0 = percentile(a, 50); if (b.length) c1 = percentile(b, 50);
  }
  const two = Math.abs(c1 - c0) > 5;
  if (!two) c0 = c1 = L.length ? percentile(L, 50) : 0;
  // Voice 1 is the group that is louder in mic 1
  const at = (k) => g.diff[Math.min(g.diff.length - 1, 2 * k)];
  const mean = (first) => { let s = 0, n = 0; for (const k of talk) if ((Math.abs(lag[k] - c0) <= Math.abs(lag[k] - c1)) === first) { s += at(k); n++; } return n ? s / n : 0; };
  if (two && mean(true) < mean(false)) [c0, c1] = [c1, c0];
  const near = new Float32Array(K).map((_, k) => (two ? (Math.abs(lag[k] - c0) <= Math.abs(lag[k] - c1) ? 1 : 0) : 0.5));
  const who = gauss(gauss(near, 1).map((v) => (two ? (v > 0.5 ? 1 : 0) : v)), 0.6);
  const n50 = g.diff.length, one = new Float32Array(n50).map((_, k) => 10 * Math.log10((Math.pow(10, g.d[0][k] / 10) + Math.pow(10, g.d[1][k] / 10)) / 2 + 1e-12));
  const lv = curves([one, one.map((v) => v - 20)], g.vadIn);
  g.G = [lv.G[0], lv.G[0]];
  g.dn = new Float32Array(n50).map((_, k) => clip((who[Math.min(K - 1, k >> 1)] * 2 - 1) * 12, -12, 12));
  g.shared = { d1: -c0, d2: c1, two };
  return true;
}
