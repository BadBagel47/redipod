// Signal helpers around the echo model: 48 <-> 16 kHz, the treble the model does not see, and
// where to put the ordinary sound back because the model removed a voice or laughter.

import { SR, gauss, maxFilter, percentile, clip, gridAt, stft2, istft2, FB, HOP } from './dsp.js';
import { VAD_HOP } from './vad.js';

const HALF = 192;
const TAPS = (() => {
  const h = new Float64Array(2 * HALF + 1), fc = 7900 / SR;
  let s = 0;
  for (let k = -HALF; k <= HALF; k++) {
    const sinc = k === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * k) / (Math.PI * k), p = Math.PI * (k + HALF) / HALF;
    h[k + HALF] = sinc * (0.42 - 0.5 * Math.cos(p) + 0.08 * Math.cos(2 * p));
    s += h[k + HALF];
  }
  return h.map((v) => v / s);
})();

export function down3(x) {
  const n = Math.ceil(x.length / 3), y = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let k = Math.max(-HALF, -3 * j); k <= HALF && 3 * j + k < x.length; k++) s += TAPS[k + HALF] * x[3 * j + k];
    y[j] = s;
  }
  return y;
}

export function up3(y, n) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const j0 = Math.max(0, Math.ceil((i - HALF) / 3)), j1 = Math.min(y.length - 1, Math.floor((i + HALF) / 3));
    for (let j = j0; j <= j1; j++) s += TAPS[i - 3 * j + HALF] * y[j];
    x[i] = 3 * s;
  }
  return x;
}

/** The model works at 16 kHz. Above 7 kHz the mix's own treble is used, turned down as much as the band below it was. */
export function addTreble(low, mix) {
  const n = mix.length, [A, B] = stft2(low, mix), T = A.T;
  const pa = new Float32Array(T), pb = new Float32Array(T);
  for (let f = Math.ceil(4500 * 2048 / SR); f < 7000 * 2048 / SR; f++) for (let t = 0; t < T; t++) {
    const o = f * T + t;
    pa[t] += A.R[o] ** 2 + A.I[o] ** 2; pb[t] += B.R[o] ** 2 + B.I[o] ** 2;
  }
  const ga = gauss(pa, 1.5), gb = gauss(pb, 1.5), g = ga.map((v, t) => Math.min(1.2, Math.sqrt(v / (gb[t] + 1e-14))));
  for (let f = 0; f < FB; f++) {
    const r = clip((f * SR / 2048 - 7000) / 600, 0, 1);
    if (!r) continue;
    for (let t = 0; t < T; t++) {
      const o = f * T + t, w = r * g[t];
      A.R[o] = A.R[o] * (1 - r) + B.R[o] * w; A.I[o] = A.I[o] * (1 - r) + B.I[o] * w;
    }
  }
  return istft2(A, null, n)[0];
}

/** 10 ms levels in dB. */
export function level10(x) {
  const n = Math.floor(x.length / 480), ms = new Float32Array(n);
  for (let k = 0; k < n; k++) { let s = 0; for (let i = k * 480; i < k * 480 + 480; i++) s += x[i] * x[i]; ms[k] = s / 480; }
  return gauss(ms, 1.5).map((v) => 10 * Math.log10(v + 1e-9));
}

/**
 * How many dB a second voice or laughter lost in the loud parts of the spectrum, per 10 ms:
 * bands that carry much of the mix's sound but are gone from the model's output.
 */
export function swallowed(out, mix) {
  const [A, B] = stft2(out, mix), T = A.T, edges = [150, 250, 350, 450, 600, 800, 1050, 1350, 1700, 2150, 2700, 3400, 4300, 5500].map((f) => Math.round(f * 2048 / SR));
  const nb = edges.length - 1, a = [], b = [];
  for (let k = 0; k < nb; k++) {
    const pa = new Float32Array(T), pb = new Float32Array(T);
    for (let f = edges[k]; f < edges[k + 1]; f++) for (let t = 0; t < T; t++) { const o = f * T + t; pa[t] += A.R[o] ** 2 + A.I[o] ** 2; pb[t] += B.R[o] ** 2 + B.I[o] ** 2; }
    a.push(gauss(pa, 1.5)); b.push(gauss(pb, 1.5));
  }
  const v = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    let s = 0, w = 0;
    for (let k = 0; k < nb; k++) { const e = Math.sqrt(b[k][t]); w += e; s += e * clip(10 * Math.log10((b[k][t] + 1e-9) / (a[k][t] + 1e-9)), 0, 20); }
    v[t] = w > 0 ? s / w : 0;
  }
  const n = Math.floor(mix.length / 480), g = new Float32Array(n);
  for (let k = 0; k < n; k++) g[k] = v[Math.min(T - 1, Math.round((k + 0.5) * 480 / HOP))];
  return g;
}

/**
 * Where to use the ordinary sound instead of the model's (0–1 on a 10 ms grid), from the whole recording:
 * lb, ln = levels of the mix and of the model's output, sw = swallowed(), vadIn, vadN = speech before and after.
 */
export function guard({ lb, ln, sw, vadIn, vadN }, fixedLine) {
  const K = lb.length, at = (v, k) => v[Math.min(v.length - 1, Math.floor((k + 0.5) * 480 / VAD_HOP))];
  const talk = [];
  for (let k = 0; k < K; k++) if (at(vadIn, k) > 0.8) talk.push(k);
  if (!talk.length) return { g: new Float32Array(K), gain: 1, share: { loud: 0, lost: 0 }, room: 0, mid: -90 };
  const p50 = percentile(talk.map((k) => lb[k]), 50), p65 = percentile(lb, 65);
  const med = percentile(talk.filter((k) => lb[k] > p50).map((k) => ln[k] - lb[k]), 50);
  // Laughter and shouting: loud sound that is gone. Two people at once: the model keeps the main voice and
  // takes the other one out, which leaves holes in the spectrum. Ordinary speech measured at most 2.7 dB
  // here (episodes 1, 3 and 5), overlapping voices mostly above 3.4.
  const mid = percentile(lb, 50), w = lb.map((v) => Math.max(0, v - mid + 6));
  const num = gauss(sw.map((v, k) => v * w[k]), 10), den = gauss(w, 10), hole = num.map((v, k) => v / (den[k] + 1e-3));
  // B-042: the model takes out more everywhere in an echoey recording (usual 3.5 dB in episode 6, about 0.8 in
  // episodes 1–5), so the lines follow it. room is 0 for a normal recording and 1 for an echoey one.
  const usual = percentile(talk.filter((k) => lb[k] > mid).map((k) => hole[k]), 50), room = clip((usual - 1.5) / 1.5, 0, 1);
  const line = fixedLine ?? Math.max(2.7, usual + 2.2, 2 * usual + 1);
  const loud = new Float32Array(K).map((_, k) => Math.max(
    clip((lb[k] - ln[k] + med - 2 - 2 * room) / (3 + room), 0, 1) * clip((lb[k] - p65) / 4, 0, 1),
    clip((hole[k] - line) / 0.8, 0, 1) * clip((lb[k] - mid + 6) / 4, 0, 1)));
  // Speech the detector heard before but not after, for at least 0.2 s (word endings are shorter)
  const V = Math.min(vadIn.length, vadN.length), miss = new Uint8Array(V), lost = new Float32Array(K);
  for (let k = 0; k < V; k++) miss[k] = vadIn[k] > 0.6 && vadN[k] < 0.3 ? 1 : 0;
  for (let k = 0; k < V; k++) {
    if (!miss[k]) continue;
    let e = k; while (e < V && miss[e]) e++;
    if (e - k >= 6) { const a = Math.floor(k * VAD_HOP / 480), b = Math.min(K, Math.ceil(e * VAD_HOP / 480)); for (let i = a; i < b; i++) lost[i] = 1; }
    k = e;
  }
  const spread = (v, w, s) => gauss(maxFilter(v, w), s);
  const g1 = spread(loud, 31, 8), g2 = spread(lost, 21, 5);
  const g = g1.map((v, k) => clip(Math.max(v, g2[k]), 0, 1));
  const share = (v) => v.reduce((s, q) => s + (q > 0.5 ? 1 : 0), 0) / K;
  return { g, gain: Math.pow(10, -med / 20), share: { loud: share(g1), lost: share(g2) }, room, mid };
}

/** Late echo turned down between 120 Hz and about 4 kHz. It opens at once and closes over 90 ms, so voices are not choked. */
export function dampen(x, room, strength, floorDb) {
  const [S] = stft2(x), T = S.T, hop = HOP / SR, t60 = 0.8, dec = Math.exp(-13.8 * hop / t60), tail = Math.exp(-13.8 * 4 * hop / t60);
  const G = new Float32Array(FB * T), P = new Float32Array(T), fl = Math.pow(10, floorDb / 10), a = Math.exp(-hop / 0.09);
  for (let f = 0; f < FB; f++) {
    const o = f * T;
    for (let t = 0; t < T; t++) P[t] = S.R[o + t] ** 2 + S.I[o + t] ** 2;
    const q = gauss(P, 1);
    let acc = 0;
    for (let t = 0; t < T; t++) {
      if (t >= 4) acc = dec * acc + (1 - dec) * q[t - 4];
      G[o + t] = Math.sqrt(Math.max(1 - strength * room * acc * tail / (q[t] + 1e-14), fl));
    }
  }
  const col = new Float32Array(FB);
  for (let t = 0; t < T; t++) {
    for (let f = 0; f < FB; f++) col[f] = G[f * T + t];
    const q = gauss(col, 1.5);
    for (let f = 0; f < FB; f++) G[f * T + t] = q[f];
  }
  for (let f = 0; f < FB; f++) {
    const h = f * SR / 2048, b = clip((h - 120) / 100, 0, 1) * (1 - clip((h - 3000) / 2000, 0, 1)), o = f * T;
    let y = 0;
    for (let t = 0; t < T; t++) {
      const d = 20 * Math.log10(G[o + t]);
      y = t === 0 || d > y ? d : a * y + (1 - a) * d;
      const g = 1 - b + b * Math.pow(10, y / 20);
      S.R[o + t] *= g; S.I[o + t] *= g;
    }
  }
  return istft2(S, null, x.length)[0];
}

/**
 * B-042, echoey recordings only: what the protection puts back has its echo damped and comes in at half strength,
 * and where the model let a loud sound through almost untouched its echo is damped too.
 * n = the model's output, mix = the ordinary sound, g = guard and lb = levels on the same 10 ms grid.
 * Returns the changed stretches between from and to: [{ at, y }].
 */
export function repair({ n, mix, g, lb, mid, room, gain, from, to }) {
  const K = Math.floor(n.length / 480), A = new Float32Array(K), B = new Float32Array(K), C = new Float32Array(K);
  for (let k = 0; k < K; k++) {
    let p = 0, r = 0, c = 0;
    for (let i = k * 480; i < k * 480 + 480; i++) { p += n[i] * n[i]; r += mix[i] * mix[i]; c += n[i] * mix[i]; }
    A[k] = p; B[k] = r; C[k] = c;
  }
  const a = gauss(A, 8), b = gauss(B, 8), c = gauss(C, 8);
  const same = a.map((v, k) => room * clip((c[k] / Math.sqrt(v * b[k] + 1e-20) - 0.955) / 0.025, 0, 1) * clip(((lb[k] ?? -90) - mid) / 3, 0, 1));
  const h = gauss(maxFilter(same, 31), 8), amt = 1 - 0.5 * room;
  const on = h.map((v, k) => (Math.max(v, g[k] ?? 0) > 0.01 ? 1 : 0));
  if (!on.some(Boolean)) return [];
  const own = dampen(n, room, 1.6, -9), back = dampen(mix, room, 2.4, -15), out = [];
  for (let k = 0; k < K;) {
    let e = k; while (e < K && on[e] === on[k]) e++;
    const s = Math.max(from, k * 480), z = Math.min(to, e === K ? n.length : e * 480);
    if (on[k] && z > s) {
      const y = new Float32Array(z - s);
      for (let i = s; i < z; i++) {
        const w = gridAt(g, i, 480), q = gridAt(h, i, 480);
        y[i - s] = (n[i] * (1 - q) + own[i] * q) * (1 - w * amt) + back[i] * w * amt / gain;
      }
      out.push({ at: s, y });
    }
    k = e;
  }
  return out;
}
