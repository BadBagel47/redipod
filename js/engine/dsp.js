// Small signal helpers shared by the processing worker and the mixer.
// Boundary handling follows scipy.ndimage ("reflect") so results match the prototype.

import { makeFft } from './fft.js';

export const SR = 48000;

/** Gaussian smoothing of a 1-D array (scipy gaussian_filter1d, mode reflect, truncate 4). */
export function gauss(x, sigma, truncate = 4) {
  const n = x.length, out = new Float32Array(n);
  if (n === 0) return out;
  const r = Math.floor(truncate * sigma + 0.5);
  const k = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-0.5 * (i / sigma) ** 2); sum += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const at = (i) => {
    // reflect: d c b a | a b c d | d c b a
    const p = 2 * n;
    i = ((i % p) + p) % p;
    return x[i < n ? i : p - 1 - i];
  };
  for (let i = 0; i < n; i++) {
    let s = 0;
    if (i - r >= 0 && i + r < n) for (let j = -r; j <= r; j++) s += k[j + r] * x[i + j];
    else for (let j = -r; j <= r; j++) s += k[j + r] * at(i + j);
    out[i] = s;
  }
  return out;
}

/** Moving maximum over `size` (odd) samples, centred (scipy maximum_filter1d, reflect). */
export function maxFilter(x, size) {
  const n = x.length, h = size >> 1, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = -Infinity;
    for (let j = i - h; j <= i + h; j++) {
      let k = j;
      if (k < 0) k = -k - 1; else if (k >= n) k = 2 * n - 1 - k;
      k = Math.min(n - 1, Math.max(0, k));
      if (x[k] > m) m = x[k];
    }
    out[i] = m;
  }
  return out;
}

/** Moving minimum, same window rules as maxFilter. */
export function minFilter(x, size) {
  const neg = Float32Array.from(x, (v) => -v);
  return maxFilter(neg, size).map((v) => -v);
}

/** numpy.percentile with linear interpolation. */
export function percentile(x, q) {
  const v = Float64Array.from(x).sort();
  if (!v.length) return 0;
  const p = (q / 100) * (v.length - 1), i = Math.floor(p), f = p - i;
  return i + 1 < v.length ? v[i] + (v[i + 1] - v[i]) * f : v[i];
}

export const clip = (v, a, b) => (v < a ? a : v > b ? b : v);

/** numpy.interp for a regular grid: value of grid[k] sits at (k + off) * step. */
export function gridAt(grid, t, step, off = 0.5) {
  const p = t / step - off;
  if (p <= 0) return grid[0];
  const i = Math.floor(p);
  if (i >= grid.length - 1) return grid[grid.length - 1];
  const f = p - i;
  return grid[i] + (grid[i + 1] - grid[i]) * f;
}

/** Second-order sections filter (scipy sosfilt, transposed direct form II), zero start state. */
export function sosfilt(sos, x) {
  const y = Float32Array.from(x);
  for (const [b0, b1, b2, , a1, a2] of sos) {
    let z1 = 0, z2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = y[i], o = b0 * v + z1;
      z1 = b1 * v - a1 * o + z2;
      z2 = b2 * v - a2 * o;
      y[i] = o;
    }
  }
  return y;
}

/** Forward then backward filtering (zero phase), without edge padding. */
export function sosfiltfilt(sos, x) {
  const y = sosfilt(sos, x).reverse();
  return sosfilt(sos, y).reverse();
}

// Butterworth sections at 48 kHz (scipy.signal.butter(..., output='sos'))
export const SOS = {
  hp3500: [[0.5461504351468355, -1.092300870293671, 0.5461504351468355, 1.0, -1.2734049021421543, 0.41982785647604903], [1.0, -2.0, 1.0, 1.0, -1.5340905952784716, 0.7104885946882784]],
  bp150_1500: [[4.8873287547015954e-05, 9.774657509403191e-05, 4.8873287547015954e-05, 1.0, -1.727670442395848, 0.7509696392756687], [1.0, 2.0, 1.0, 1.0, -1.850417009158114, 0.8851714928160608], [1.0, -2.0, 1.0, 1.0, -1.9589545149415866, 0.9595015408201356], [1.0, -2.0, 1.0, 1.0, -1.986903575524361, 0.9873029892378817]],
};

/** 10 ms levels in dB (mean square per 480 samples, Gaussian smoothed over 3 frames). */
export function lev(x) {
  const H = 480, n = Math.floor(x.length / H), ms = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k * H; i < k * H + H; i++) s += x[i] * x[i];
    ms[k] = s / H;
  }
  const g = gauss(ms, 3);
  for (let k = 0; k < n; k++) g[k] = 10 * Math.log10(g[k] + 1e-12);
  return g;
}

// STFT, 2048 points, hop 512, periodic Hann, frame t centred on sample t * 512.
export const N = 2048, HOP = 512, FB = N / 2 + 1;
const WIN = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
const fft2048 = makeFft(N);
const bufR = new Float64Array(N), bufI = new Float64Array(N);

export const frames = (n) => Math.floor(n / HOP) + 1;

/** Spectrum of up to two real signals at once (packed in one complex FFT). Freq-major [f * T + t]. */
export function stft2(a, b) {
  const n = a.length, T = frames(n);
  const out = [{ R: new Float32Array(FB * T), I: new Float32Array(FB * T), T }];
  if (b) out.push({ R: new Float32Array(FB * T), I: new Float32Array(FB * T), T });
  for (let t = 0; t < T; t++) {
    const s0 = t * HOP - N / 2;
    for (let i = 0; i < N; i++) {
      const j = s0 + i, ok = j >= 0 && j < n;
      bufR[i] = ok ? a[j] * WIN[i] : 0;
      bufI[i] = ok && b ? b[j] * WIN[i] : 0;
    }
    fft2048(bufR, bufI);
    for (let f = 0; f < FB; f++) {
      const g = (N - f) % N;
      const xr = bufR[f], xi = bufI[f], yr = bufR[g], yi = bufI[g];
      // a = (X[f] + conj X[N-f]) / 2, b = (X[f] - conj X[N-f]) / 2i
      out[0].R[f * T + t] = (xr + yr) / 2; out[0].I[f * T + t] = (xi - yi) / 2;
      if (b) { out[1].R[f * T + t] = (xi + yi) / 2; out[1].I[f * T + t] = (yr - xr) / 2; }
    }
  }
  return out;
}

/** Inverse of stft2 for up to two spectra, weighted overlap-add. */
export function istft2(S0, S1, n) {
  const T = S0.T, L = (T - 1) * HOP + N;
  const o0 = new Float64Array(L), o1 = S1 ? new Float64Array(L) : null, w = new Float64Array(L);
  for (let t = 0; t < T; t++) {
    // Build X = A + iB with Hermitian symmetry so the real part is a and the imaginary part is b
    for (let f = 0; f < FB; f++) {
      const ar = S0.R[f * T + t], ai = S0.I[f * T + t];
      const br = S1 ? S1.R[f * T + t] : 0, bi = S1 ? S1.I[f * T + t] : 0;
      bufR[f] = ar - bi; bufI[f] = ai + br;
      if (f > 0 && f < N / 2) { bufR[N - f] = ar + bi; bufI[N - f] = -ai + br; }
    }
    fft2048(bufR, bufI, true);
    const s0 = t * HOP;
    for (let i = 0; i < N; i++) {
      o0[s0 + i] += bufR[i] / N * WIN[i];
      if (o1) o1[s0 + i] += bufI[i] / N * WIN[i];
      w[s0 + i] += WIN[i] * WIN[i];
    }
  }
  const r0 = new Float32Array(n), r1 = S1 ? new Float32Array(n) : null;
  for (let i = 0; i < n; i++) {
    const k = i + N / 2, d = Math.max(w[k], 1e-9);
    r0[i] = o0[k] / d;
    if (r1) r1[i] = o1[k] / d;
  }
  return r1 ? [r0, r1] : [r0];
}
