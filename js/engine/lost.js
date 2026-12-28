// F-054: places where the echo model turned a voice down by mistake, mostly when two people talk at once. The other
// voice goes on, so it still sounds like speech. In a recording where both mics hear both voices, each voice reaches
// the mics with its own delay. That tells which parts of the sound are whose, and how much of each voice is gone.

import { SR, N, HOP, stft2, gauss, percentile, clip } from './dsp.js';
import { VAD_HOP } from './vad.js';

export const LOST_VERSION = 1;
const LO = Math.round(250 * N / SR), HI = Math.round(4000 * N / SR), NB = HI - LO, DT = HOP / SR;
const CHUNK = 5 * SR - (5 * SR) % HOP, EDGE = 8 * HOP;
/** Seconds of loss within 1 s where the "More" and the "Fewer" list begin. Set by listening to episode 6. */
export const LOST = { more: 0.5, fewer: 0.7 };

/**
 * src = { length, x: [mic 1, mic 2], mix(a, b), fin(a, b): sound before and after the model, vad: speech per VAD frame,
 * lags: [voice 1, voice 2] in samples, mic 1 behind mic 2 }. Returns [{ a, b, score }], or null when overtaken.
 */
export async function findLost(src, isStale = () => false) {
  const { length, x, vad } = src, rest = () => new Promise((r) => setTimeout(r, 4));
  const talks = (a, b) => { for (let k = Math.floor(a / VAD_HOP); k <= b / VAD_HOP && k < vad.length; k++) if (vad[k] > 0.5) return true; return false; };
  const load = (a, b) => {
    const [X0, X1] = stft2(Float32Array.from(x[0].subarray(a, b)), Float32Array.from(x[1].subarray(a, b))), [M, F] = stft2(src.mix(a, b), src.fin(a, b));
    return { X0, X1, M, F, T: X0.T };
  };
  const pow = (S, f, t) => S.R[f * S.T + t] ** 2 + S.I[f * S.T + t] ** 2;

  // From samples of the whole recording: the exact delays, and the ordinary level difference per band
  const spots = [], step = Math.max(CHUNK, Math.floor(length / 36));
  for (let a = 0; a + 3 * SR <= length; a += step) if (talks(a, a + 3 * SR)) spots.push(a - a % HOP);
  if (!spots.length) return [];
  const R = 4, hist = src.lags.map(() => new Float64Array(2 * R + 1)), bands = Array.from({ length: NB }, () => []), frames = [];
  for (const a of spots) {
    const s = load(a, a + 3 * SR);
    for (let t = 4; t < s.T - 4; t += 2) {
      let e = 0; for (let i = 0; i < NB; i++) e += pow(s.M, LO + i, t);
      const row = new Float32Array(NB + 1); row[NB] = e;
      const fit = src.lags.map(() => new Float64Array(2 * R + 1));
      for (let i = 0; i < NB; i++) {
        const f = LO + i, o = f * s.T + t, re = s.X0.R[o] * s.X1.R[o] + s.X0.I[o] * s.X1.I[o], im = s.X0.I[o] * s.X1.R[o] - s.X0.R[o] * s.X1.I[o], m = Math.sqrt(Math.hypot(re, im)) || 1, ph = Math.atan2(im, re);
        row[i] = 10 * Math.log10((pow(s.F, f, t) + 1e-12) / (pow(s.M, f, t) + 1e-12));
        for (let v = 0; v < fit.length; v++) for (let d = -R; d <= R; d++) fit[v][d + R] += m * Math.cos(ph + 2 * Math.PI * f / N * (src.lags[v] + d));
      }
      const best = fit.map((h) => Math.max(...h)), v = best[0] >= best[1] ? 0 : 1;
      for (let d = 0; d <= 2 * R; d++) hist[v][d] += Math.max(0, fit[v][d]);
      frames.push(row);
    }
    await rest(); if (isStale()) return null;
  }
  const lags = src.lags.map((l, v) => l + hist[v].indexOf(Math.max(...hist[v])) - R);
  const line = percentile(frames.map((r) => r[NB]), 60);
  for (const r of frames) if (r[NB] > line) for (let i = 0; i < NB; i++) bands[i].push(r[i]);
  const gain = gauss(Float32Array.from(bands, (b) => percentile(b, 65)), 5).map((v) => Math.pow(10, -v / 10));

  // The level of each voice before the model, and how many dB of it are gone, for every frame
  const K = Math.ceil(length / HOP) + 1, em = [new Float32Array(K), new Float32Array(K)], ef = [new Float32Array(K), new Float32Array(K)];
  for (let a = 0; a < length; a += CHUNK) {
    const b = Math.min(length, a + CHUNK);
    if (!talks(a, b)) continue;
    const s0 = Math.max(0, a - EDGE), s = load(s0, Math.min(length, b + EDGE)), T = s.T, D = Array.from({ length: NB }, () => new Float32Array(T));
    for (let i = 0; i < NB; i++) {
      // cos(phase + w0) - cos(phase + w1), without working out the phase
      const w0 = 2 * Math.PI * (LO + i) / N * lags[0], w1 = 2 * Math.PI * (LO + i) / N * lags[1], c = Math.cos(w0) - Math.cos(w1), q = Math.sin(w0) - Math.sin(w1);
      for (let t = 0; t < T; t++) {
        const o = (LO + i) * T + t, re = s.X0.R[o] * s.X1.R[o] + s.X0.I[o] * s.X1.I[o], im = s.X0.I[o] * s.X1.R[o] - s.X0.R[o] * s.X1.I[o];
        D[i][t] = (re * c - im * q) / (Math.sqrt(re * re + im * im) + 1e-12);
      }
      D[i] = gauss(D[i], 2);
    }
    for (let t = Math.round((a - s0) / HOP), k = a / HOP; t < T && k < K && k * HOP < b; t++, k++) {
      for (let i = 0; i < NB; i++) {
        const d = (D[Math.max(0, i - 1)][t] + 2 * D[i][t] + D[Math.min(NB - 1, i + 1)][t]) / 4;
        if (Math.abs(d) < 0.28) continue;      // could be either voice
        const v = d > 0 ? 0 : 1;
        em[v][k] += pow(s.M, LO + i, t); ef[v][k] += pow(s.F, LO + i, t) * gain[i];
      }
    }
    await rest(); if (isStale()) return null;
  }
  const win = Math.round(0.045 / DT), mean = (y, h) => { const c = new Float64Array(K + 1); for (let k = 0; k < K; k++) c[k + 1] = c[k] + y[k]; return new Float32Array(K).map((_, k) => { const p = Math.max(0, k - h), q = Math.min(K, k + h + 1); return (c[q] - c[p]) / (q - p); }); };
  const score = new Float32Array(K);
  for (let v = 0; v < 2; v++) {
    const m = mean(em[v], win).map((e) => 10 * Math.log10(e + 1e-12)), f = mean(ef[v], win).map((e) => 10 * Math.log10(e + 1e-12)), top = percentile(m, 85);
    for (let k = 0; k < K; k++) {
      const l = m[k] - f[k], said = vad[Math.min(vad.length - 1, Math.floor(k * HOP / VAD_HOP))] > 0.5;
      if (said) score[k] = Math.max(score[k], clip((m[k] - top + 12) / 5, 0, 1) * clip((l - 2.5) / 3, 0, 1));
    }
  }
  // Places: the most seconds of loss within a second, apart by at least 1.5 s; close ones are one place
  const half = Math.round(0.5 / DT), sum = mean(score, half).map((v) => v * (2 * half + 1) * DT), apart = Math.round(1.5 / DT), near = Math.round(0.6 / DT), out = [];
  for (;;) {
    let k = 0; for (let i = 1; i < K; i++) if (sum[i] > sum[k]) k = i;
    if (!(sum[k] >= LOST.more)) break;
    let p = k, q = k; for (let i = Math.max(0, k - near); i < Math.min(K, k + near); i++) if (score[i] > 0.3) { p = Math.min(p, i); q = Math.max(q, i); }
    out.push({ a: p * DT, b: (q + 1) * DT, score: sum[k] });
    sum.fill(0, Math.max(0, k - apart), k + apart);
  }
  return out.sort((s, t) => s.a - t.a).reduce((r, o) => {
    const l = r[r.length - 1];
    if (l && o.a < l.b + 1.2) { l.b = Math.max(l.b, o.b); l.score = Math.max(l.score, o.score); } else r.push({ ...o });
    return r;
  }, []);
}
