// The heavy part of the sound chain, run once per chunk in a worker:
// dereverb (WPE), DeepFilterNet, laughter protection, s-sound protection and gentle echo
// suppression. Produces two versions per mic: z (the chosen sound) and zs (gentle, without AI).

import { SR, HOP, FB, gauss, maxFilter, percentile, clip, gridAt, sosfiltfilt, SOS, lev, stft2, istft2 } from './dsp.js';
import { wpe } from './wpe.js';
import { dfnEnhance } from './dfn.js';

const H = 480;
const FREQ = new Float64Array(FB).map((_, f) => f * SR / 2048);
const ramp = (v, a, b) => clip((v - a) / (b - a), 0, 1);

/** s and f sounds per mic on a 10 ms grid: strong treble, weak low end. */
function fric(w) {
  const h = lev(sosfiltfilt(SOS.hp3500, w)), l = lev(sosfiltfilt(SOS.bp150_1500, w));
  const nf = percentile(h, 15), q = new Float32Array(h.length);
  for (let k = 0; k < h.length; k++) q[k] = clip((h[k] - l[k] + 3) / 5, 0, 1) * clip((h[k] - nf - 8) / 6, 0, 1);
  return gauss(maxFilter(q, 5), 2);
}

/** 1 where the AI step removed much of a loud sound (laughter taken for noise). */
function protect(w, ai, P65) {
  let M = null;
  for (let c = 0; c < 2; c++) {
    const a = lev(w[c]), b = lev(ai[c]);
    const m = a.map((v, k) => clip((v - b[k] - 1.5) / 2.5, 0, 1) * clip((v - P65[c]) / 4, 0, 1));
    M = M ? M.map((v, k) => Math.max(v, m[k])) : m;
  }
  return gauss(maxFilter(M, 31), 8);
}

/** Gentle spectral suppression of late echo and noise, never below a floor (gain per bin). */
function supGain(S, floorDb, t60, beta) {
  const T = S.T, hop = HOP / SR, k = Math.max(1, Math.round(0.045 / hop));
  const dec = Math.exp(-13.8 * hop / t60), tail = Math.exp(-13.8 * 0.045 / t60), fl = Math.pow(10, floorDb / 10);
  const G = new Float32Array(FB * T), P = new Float32Array(T);
  for (let f = 0; f < FB; f++) {
    const o = f * T;
    for (let t = 0; t < T; t++) P[t] = S.R[o + t] ** 2 + S.I[o + t] ** 2;
    const Sm = gauss(P, 1.0);
    const Nn = percentile(Sm, 5) * 1.8;
    let acc = 0;
    for (let t = 0; t < T; t++) {
      if (t >= k) acc = dec * acc + (1 - dec) * Sm[t - k];
      const R = acc * tail;
      G[o + t] = Math.sqrt(Math.max(1 - beta * (R + Nn) / (Sm[t] + 1e-14), fl));
    }
  }
  // smooth across frequency (sigma 1.2), then across time (sigma 0.8)
  const col = new Float32Array(FB);
  for (let t = 0; t < T; t++) {
    for (let f = 0; f < FB; f++) col[f] = G[f * T + t];
    const s = gauss(col, 1.2);
    for (let f = 0; f < FB; f++) G[f * T + t] = s[f];
  }
  for (let f = 0; f < FB; f++) G.set(gauss(G.subarray(f * T, f * T + T), 0.8), f * T);
  return G;
}

/** Echo suppression gain with treble limited to −2.5 dB and s sounds left alone; applied in place. */
function softApply(S, phi, fl, t60, beta) {
  const T = S.T, G = supGain(S, fl, t60, beta), floor = Math.pow(10, fl / 20), lim = Math.pow(10, -2.5 / 20);
  const p = new Float32Array(T);
  for (let t = 0; t < T; t++) p[t] = gridAt(phi, t * HOP / SR, 0.01);
  const row = new Float32Array(T);
  for (let f = 0; f < FB; f++) {
    const o = f * T;
    for (let t = 0; t < T; t++) row[t] = Math.max(G[o + t], floor);
    const g = gauss(row, 0.7);
    const hf = ramp(FREQ[f], 2500, 5000), pf = ramp(FREQ[f], 1500, 3000);
    for (let t = 0; t < T; t++) {
      let v = g[t];
      v = Math.max(v, v * (1 - hf) + hf * Math.max(v, lim));
      const q = p[t] * pf;
      v = v * (1 - q) + q;
      S.R[o + t] *= v; S.I[o + t] *= v;
    }
  }
}

function copySpec(S) { return { R: S.R.slice(), I: S.I.slice(), T: S.T }; }

/**
 * Process one stereo chunk. x = [left, right] Float32Arrays, P65 = 65th percentile of each mic's
 * 50 ms level over the whole recording. Returns per-mic z and zs, plus 10 ms grids m and phi.
 */
export async function processChunk(ort, sessions, x, P65, onStep, dfnWin = 1000) {
  const n = x[0].length;
  const X = stft2(x[0], x[1]);
  onStep?.('dereverb');
  wpe(X);
  const w = istft2(X[0], X[1], n);
  onStep?.('ai');
  let peak = 0;
  for (const c of w) for (let i = 0; i < n; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; }
  const sc = Math.min(2.5, 0.95 / Math.max(peak, 1e-9));
  const ai = [];
  for (let c = 0; c < 2; c++) {
    const y = await dfnEnhance(ort, sessions, w[c].map((v) => v * sc), 24, dfnWin);
    for (let i = 0; i < n; i++) y[i] /= sc;
    ai.push(y);
  }
  onStep?.('echo');
  const m = protect(w, ai, P65);
  const phi = [fric(w[0]), fric(w[1])];
  const A = stft2(ai[0], ai[1]);
  const Xs = [copySpec(X[0]), copySpec(X[1])];
  for (let c = 0; c < 2; c++) {
    softApply(Xs[c], phi[c], -5, 0.5, 1.0);
    softApply(A[c], phi[c], -6, 0.5, 1.3);
  }
  const zs = istft2(Xs[0], Xs[1], n), za = istft2(A[0], A[1], n);
  const z = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const q = gridAt(m, i, H);
    for (let c = 0; c < 2; c++) z[c][i] = za[c][i] * (1 - q) + zs[c][i] * q;
  }
  const phiMax = phi[0].map((v, k) => Math.max(v, phi[1][k]));
  return { z, zs, m, phiMax, phi };
}
