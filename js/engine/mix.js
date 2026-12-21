// The light part of the sound chain: blends the stored versions, levels the voices, EQ,
// gentle compression, dry pauses and softer treble. Fast enough to run while listening,
// so every control takes effect at once.

import { SR, gauss, maxFilter, clip, gridAt, percentile } from './dsp.js';

const B = 48;                      // control block: 1 ms
const BIAS = 1.5;                  // mic 2 is about this much hotter than mic 1 (measured on the test episodes)
const HP75 = [0.9930820351754104, -1.9861640703508208, 0.9930820351754104, -1.9861162115408897, 0.9862119291607511];
const EQ = [
  [[0.9965412277771487, -1.9553375676243665, 0.9598438128990466, -1.9553375676243665, 0.9563850406761952],
    [1.0572259991739867, -1.5307183937744113, 0.5996116510915376, -1.5307183937744113, 0.6568376502655244],
    [1.4229102444850454, -1.6487531552690051, 0.6439290811826115, -0.9631470972718588, 0.3812332676705104]],
  [[0.994489286300583, -1.9449119269374993, 0.9519232541662187, -1.9449119269374993, 0.9464125404668017],
    [1.081160766348706, -1.5455527646424534, 0.5917334912406318, -1.5455527646424534, 0.6728942575893376],
    [1.5729322768896814, -1.9768365434372908, 0.7778527727148143, -1.0298259776931413, 0.403774483860347]],
];
const SHELF = [0.7406870815590357, -0.6566457785364008, 0.2647862405067966, -1.0690471597336202, 0.4178747032630515];

export const DEFAULTS = { echo: 100, balance: 0, keep: 0, music: false };

/**
 * Per-speaker slow gain curves (dB, 50 ms grid) from the whole recording, as in the prototype:
 * bring each voice to the same level, lift quiet phrases and ease off loud ones, half way only.
 * d = [mic1, mic2] 50 ms levels in dB, vad = speech probability per 32 ms frame.
 */
export function curves(d, vad) {
  const K = d[0].length;
  const v = new Uint8Array(K);
  for (let k = 0; k < K; k++) v[k] = vad[Math.min(vad.length - 1, Math.floor(k * 0.05 / 0.032))] > 0.6 ? 1 : 0;
  const raw = new Float32Array(K).map((_, k) => d[0][k] - d[1][k]);
  const diff = gauss(raw, 1.5).map((x) => x + BIAS);
  // Silence threshold relative to the recording's own speech level (−56 dB on the test episodes)
  const sp = []; for (let k = 0; k < K; k++) if (v[k]) sp.push(Math.max(d[0][k], d[1][k]));
  const thr = -56 + ((sp.length ? percentile(sp, 50) : -37.4) + 37.4);
  const G = [], meds = [];
  for (let c = 0; c < 2; c++) {
    const own = new Float32Array(K), vals = [];
    for (let k = 0; k < K; k++) {
      if (v[k] && (c === 0 ? diff[k] > 1.5 : diff[k] < -1.5) && d[c][k] > thr) { own[k] = 1; vals.push(d[c][k]); }
    }
    const med = vals.length ? percentile(vals, 50) : percentile(d[c], 75);
    meds.push(med);
    const xs = new Float32Array(K).map((_, k) => own[k] ? clip(d[c][k] - med, -16, 10) : 0);
    const avg = (sig, prior) => { const a = gauss(xs, sig), w = gauss(own, sig); return a.map((x, k) => x / (w[k] + prior)); };
    const slow = avg(6 / 0.05, 0.03), fastAll = avg(0.5 / 0.05, 0.1);
    const le = new Float32Array(K).map((_, k) => {
      const fast = fastAll[k] - slow[k];
      return clip(-(fast + 3) * 0.6, 0, 6) - clip((fast - 4) * 0.5, 0, 5);
    });
    const sm = gauss(le, 4);
    G.push(new Float32Array(K).map((_, k) => clip(-slow[k] * 0.85, -6, 8) + sm[k] - med));
  }
  return { G, diff, meds };
}

/** Mic choice that stays on the same mic through s sounds (50 ms grid). */
export function holdMic(d, diff, phiMax) {
  const K = diff.length;
  const P = new Float32Array(K).map((_, k) => clip(gridAt(phiMax, k * 0.05, 0.01), 0, 1));
  const W = P.map((p) => 1 - 0.95 * p);
  const raw = new Float32Array(K).map((_, k) => (d[0][k] - d[1][k] + BIAS) * W[k]);
  const a = gauss(raw, 2.5), b = gauss(W, 2.5);
  return diff.map((x, k) => x * (1 - P[k]) + (a[k] / (b[k] + 1e-6)) * P[k]);
}

function biquadRun(c, x, st) {
  let [x1, x2, y1, y2] = st;
  const [b0, b1, b2, a1, a2] = c;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
}

/** Value of a local adjustment field at time t (s), with 50 ms ramps at the edges. */
function localAt(regions, t, key) {
  let v = 0;
  for (const r of regions) {
    if (!r[key] || t < r.a - 0.05 || t > r.b + 0.05) continue;
    const w = Math.min(clip((t - r.a + 0.05) / 0.1, 0, 1), clip((r.b + 0.05 - t) / 0.1, 0, 1));
    v += r[key] * w;
  }
  return v;
}

/** The recording as it is, one mic per side (no mixing, so no hollow sound from the mic delay). */
export function renderOriginalStereo(snd, a, b) {
  a = Math.max(0, a); b = Math.min(snd.length, b);
  const L = new Float32Array(Math.max(0, b - a)), R = new Float32Array(L.length), s = snd.scale.x, [x0, x1] = snd.x;
  for (let i = a; i < b; i++) { L[i - a] = x0[i] * s; R[i - a] = x1[i] * s; }
  return [L, R];
}

/**
 * Render source samples [a, b) as one mono track at working level (normal speech near 0 dB).
 * snd: stems and grids from processing; st: global settings; regions: local adjustments.
 * mode 'original' gives the plain mono mix of the recording instead.
 */
export function renderRange(snd, a, b, st = DEFAULTS, regions = [], mode = 'processed') {
  const T = snd.length;
  a = Math.max(0, a); b = Math.min(T, b);
  if (b <= a) return new Float32Array(0);
  if (mode === 'original' || !snd.ready) {
    const out = new Float32Array(b - a), [x0, x1] = snd.x, s = snd.scale.x * 0.5;
    for (let i = a; i < b; i++) out[i - a] = (x0[i] + x1[i]) * s;
    return out;
  }
  const pre = Math.round(1.2 * SR);
  const A = Math.max(0, a - pre), Bn = Math.min(T, b + pre), n = Bn - A, nb = Math.ceil(n / B);
  const g = snd.grids, t0 = snd.t0 || 0;
  // Controls per 1 ms block
  const E = new Float32Array(nb), Kp = new Float32Array(nb), M = new Float32Array(nb), KEEP = new Float32Array(nb), V = new Float32Array(nb);
  const GA = [new Float32Array(nb), new Float32Array(nb)], AL = new Float32Array(nb), D1 = new Float32Array(nb), D2 = new Float32Array(nb);
  const align = st.align === true && g.lag;   // off by default until a listening test says otherwise
  const bal = [st.balance / 2, -st.balance / 2];
  for (let j = 0; j < nb; j++) {
    const t = (A + j * B + B / 2) / SR + t0;
    const mu = st.music && g.music ? gridAt(g.music, t, 0.01) : 0;
    E[j] = clip(st.echo / 100 + localAt(regions, t, 'echo') / 100, 0, 1) * (1 - mu);
    Kp[j] = clip(st.keep / 100 + localAt(regions, t, 'orig') / 100, 0, 1);
    const m = gridAt(g.m, t, 0.01), lv = localAt(regions, t, 'level');
    M[j] = m; KEEP[j] = Math.max(gridAt(g.keep, t, 0.01), mu);
    V[j] = gridAt(g.vad, t, 0.032);
    const dn = gridAt(g.dn, t, 0.05), share = 1 / (1 + Math.pow(10, -2 * dn / 10));
    AL[j] = clip((dn + 3) / 6, 0, 1);
    if (align) {
      if (g.lag.L1) D1[j] = gridAt(g.lag.L1, t, 0.5);
      if (g.lag.L2) D2[j] = gridAt(g.lag.L2, t, 0.5);
    }
    for (let c = 0; c < 2; c++) {
      let gw = Math.max(Math.sqrt(c === 0 ? share : 1 - share), 0.12);
      gw = gw * (1 - m) + Math.max(gw, 0.35) * m;
      GA[c][j] = Math.pow(10, (gridAt(g.G[c], t, 0.05) + bal[c] + lv) / 20) * gw;
    }
  }
  const out = new Float64Array(n);
  const Y = [new Float32Array(n), new Float32Array(n)], GI = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c++) {
    const y = Y[c], x = snd.x[c], zs = snd.zs[c], z = snd.z[c], sx = snd.scale.x, sz = snd.scale.z;
    for (let i = 0; i < n; i++) {
      const j = (i / B) | 0, e = E[j], k = Kp[j], s = A + i;
      const xv = x[s] * sx, zsv = zs[s] * sz, zv = z[s] * sz;
      let v = e < 0.5 ? xv + (e / 0.5) * (zsv - xv) : zsv + ((e - 0.5) / 0.5) * (zv - zsv);
      y[i] = (1 - k) * v + k * xv;
    }
    biquadRun(HP75, y, [0, 0, 0, 0]);
    for (const q of EQ[c]) biquadRun(q, y, [0, 0, 0, 0]);
    const ga = GA[c], gi = GI[c];
    for (let i = 0; i < n; i++) {
      const p = i / B - 0.5, j = Math.max(0, Math.min(nb - 2, Math.floor(p))), f = clip(p - j, 0, 1);
      gi[i] = ga[j] + (ga[Math.min(nb - 1, j + 1)] - ga[j]) * f;
    }
  }
  // Mix with the other mic lined up in time to the voice that is speaking: mix A suits voice 1,
  // mix B suits voice 2, and the two are crossfaded by who is speaking. The delays drift a little
  // as people move, so they come from tracks and use fractional (interpolated) delays.
  const [y0, y1] = Y, [g0, g1] = GI, last = n - 1;
  const at = (y, p) => { if (p <= 0) return y[0]; if (p >= last) return y[last]; const k = Math.floor(p), f = p - k; return y[k] + (y[k + 1] - y[k]) * f; };
  for (let i = 0; i < n; i++) {
    const j = (i / B) | 0, w = AL[j], d1 = D1[j], d2 = D2[j];
    const a = g0[i] * y0[i] + g1[i] * (d1 ? at(y1, i + d1) : y1[i]);
    const b = g0[i] * (d2 ? at(y0, i + d2) : y0[i]) + g1[i] * y1[i];
    out[i] = w * a + (1 - w) * b;
  }
  // Light 2:1 compression above +2 dB with look-ahead (laughter may be louder)
  const blockDb = (sig, sigma) => {
    const e = new Float32Array(nb);
    for (let j = 0; j < nb; j++) { let s = 0, c = 0; for (let i = j * B; i < Math.min(n, j * B + B); i++) { s += sig[i] * sig[i]; c++; } e[j] = s / c; }
    return gauss(e, sigma, 3).map((v) => 10 * Math.log10(v + 1e-12));
  };
  const r = blockDb(out, 20);
  const kdb = gauss(r.map((v, j) => -Math.max(v - 2, 0) * (0.5 - 0.2 * M[j])), 40, 3);
  applyBlockGain(out, kdb.map((v) => Math.pow(10, v / 20)));
  // Dry pauses: dip between and after words, detected speech is protected
  const r12 = blockDb(out, 12);
  const dec = new Float32Array(Math.ceil(nb / 10)).map((_, q) => r12[Math.min(nb - 1, q * 10)]);
  const ref = gauss(maxFilter(dec, 81), 20);
  const dry = new Float32Array(nb);
  for (let j = 0; j < nb; j++) {
    const rf = ref[Math.min(ref.length - 1, Math.floor(j / 10))] + (ref[Math.min(ref.length - 1, Math.floor(j / 10) + 1)] - ref[Math.min(ref.length - 1, Math.floor(j / 10))]) * ((j % 10) / 10);
    const under = Math.max(rf - r12[j] - 14, 0), depth = V[j] > 0.6 ? 4 : 11;
    dry[j] = -Math.min(under * 0.7, depth) * clip((E[j] - 0.5) / 0.5, 0, 1);
  }
  const dsm = gauss(dry, 18);
  applyBlockGain(out, dsm.map((v, j) => Math.pow(10, v / 20) * (1 - KEEP[j]) + KEEP[j]));
  // Softer treble
  const res = Float32Array.from(out);
  biquadRun(SHELF, res, [0, 0, 0, 0]);
  return res.slice(a - A, b - A);
}

function applyBlockGain(x, g) {
  const nb = g.length;
  for (let i = 0; i < x.length; i++) {
    const p = i / B - 0.5, j = Math.max(0, Math.min(nb - 2, Math.floor(p))), f = clip(p - j, 0, 1);
    x[i] *= nb > 1 ? g[j] + (g[j + 1] - g[j]) * f : g[0];
  }
}
