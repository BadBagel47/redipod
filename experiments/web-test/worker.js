// Benchmark worker: classic dereverb (WPE) and DeepFilterNet3 inference on one stereo segment.
let ort = null;
let sessions = null;

async function initOrt(m) {
  if (sessions) return;
  ort = await import(URL.createObjectURL(new Blob([m.ortSrc], { type: 'text/javascript' })));
  ort.env.wasm.wasmBinary = m.wasm;
  ort.env.wasm.numThreads = 1;
  const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  sessions = {
    enc: await ort.InferenceSession.create(m.enc, opt),
    erb: await ort.InferenceSession.create(m.erb, opt),
    df: await ort.InferenceSession.create(m.df, opt),
  };
}

// In-place radix-2 complex FFT
function makeFft(n) {
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const cs = new Float64Array(n / 2), sn = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / n); sn[i] = -Math.sin(2 * Math.PI * i / n); }
  return (re, im, inv) => {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0; k < half; k++) {
          const wr = cs[k * step], wi = inv ? -sn[k * step] : sn[k * step];
          const a = s + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  };
}

const N = 2048, HOP = 512, F = N / 2 + 1;

function stft(x, fft, win) {
  const T = Math.floor((x.length - N) / HOP) + 1;
  const R = new Float64Array(F * T), I = new Float64Array(F * T);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < N; i++) { re[i] = x[t * HOP + i] * win[i]; im[i] = 0; }
    fft(re, im, false);
    for (let f = 0; f < F; f++) { R[f * T + t] = re[f]; I[f * T + t] = im[f]; }
  }
  return { R, I, T };
}

// Complex Gaussian elimination with partial pivoting: solves A X = B (A n x n, B n x m), in place.
function solve(Ar, Ai, Br, Bi, n, m) {
  for (let c = 0; c < n; c++) {
    let p = c, best = 0;
    for (let r = c; r < n; r++) { const v = Ar[r * n + c] ** 2 + Ai[r * n + c] ** 2; if (v > best) { best = v; p = r; } }
    if (p !== c) {
      for (let k = 0; k < n; k++) { let t = Ar[c * n + k]; Ar[c * n + k] = Ar[p * n + k]; Ar[p * n + k] = t; t = Ai[c * n + k]; Ai[c * n + k] = Ai[p * n + k]; Ai[p * n + k] = t; }
      for (let k = 0; k < m; k++) { let t = Br[c * m + k]; Br[c * m + k] = Br[p * m + k]; Br[p * m + k] = t; t = Bi[c * m + k]; Bi[c * m + k] = Bi[p * m + k]; Bi[p * m + k] = t; }
    }
    const dr = Ar[c * n + c], di = Ai[c * n + c], dd = dr * dr + di * di;
    const ir = dr / dd, ii = -di / dd;
    for (let r = c + 1; r < n; r++) {
      const fr = Ar[r * n + c] * ir - Ai[r * n + c] * ii, fi = Ar[r * n + c] * ii + Ai[r * n + c] * ir;
      for (let k = c; k < n; k++) { Ar[r * n + k] -= fr * Ar[c * n + k] - fi * Ai[c * n + k]; Ai[r * n + k] -= fr * Ai[c * n + k] + fi * Ar[c * n + k]; }
      for (let k = 0; k < m; k++) { Br[r * m + k] -= fr * Br[c * m + k] - fi * Bi[c * m + k]; Bi[r * m + k] -= fr * Bi[c * m + k] + fi * Br[c * m + k]; }
    }
  }
  for (let c = n - 1; c >= 0; c--) {
    const dr = Ar[c * n + c], di = Ai[c * n + c], dd = dr * dr + di * di;
    for (let k = 0; k < m; k++) {
      let sr = Br[c * m + k], si = Bi[c * m + k];
      for (let j = c + 1; j < n; j++) { sr -= Ar[c * n + j] * Br[j * m + k] - Ai[c * n + j] * Bi[j * m + k]; si -= Ar[c * n + j] * Bi[j * m + k] + Ai[c * n + j] * Br[j * m + k]; }
      Br[c * m + k] = (sr * dr + si * di) / dd; Bi[c * m + k] = (si * dr - sr * di) / dd;
    }
  }
}

// WPE as in nara_wpe: taps 12, delay 3, 3 iterations, psd_context 1, two channels.
function wpe(S, K = 12, DL = 3, IT = 3) {
  const D = 2, T = S[0].T, DK = D * K;
  const Ar = new Float64Array(DK * DK), Ai = new Float64Array(DK * DK), Pr = new Float64Array(DK * D), Pi = new Float64Array(DK * D);
  const yr = new Float64Array(DK), yi = new Float64Array(DK), p = new Float64Array(T), ip = new Float64Array(T);
  const Zr = [new Float64Array(T), new Float64Array(T)], Zi = [new Float64Array(T), new Float64Array(T)];
  for (let f = 0; f < F; f++) {
    const o = f * T;
    for (let d = 0; d < D; d++) { Zr[d].set(S[d].R.subarray(o, o + T)); Zi[d].set(S[d].I.subarray(o, o + T)); }
    for (let it = 0; it < IT; it++) {
      for (let t = 0; t < T; t++) p[t] = (Zr[0][t] ** 2 + Zi[0][t] ** 2 + Zr[1][t] ** 2 + Zi[1][t] ** 2) / 2;
      for (let t = 0; t < T; t++) { const a = p[Math.max(0, t - 1)], c = p[Math.min(T - 1, t + 1)]; ip[t] = 1 / Math.max((a + p[t] + c) / 3, 1e-10); }
      Ar.fill(0); Ai.fill(0); Pr.fill(0); Pi.fill(0);
      for (let t = DL; t < T; t++) {
        for (let k = 0; k < K; k++) for (let d = 0; d < D; d++) {
          const s = t - DL - k, j = k * D + d;
          yr[j] = s >= 0 ? S[d].R[o + s] : 0; yi[j] = s >= 0 ? S[d].I[o + s] : 0;
        }
        const w = ip[t];
        for (let a = 0; a < DK; a++) {
          const ar = yr[a] * w, ai = yi[a] * w;
          for (let b = a; b < DK; b++) { Ar[a * DK + b] += ar * yr[b] + ai * yi[b]; Ai[a * DK + b] += ai * yr[b] - ar * yi[b]; }
          for (let d = 0; d < D; d++) { const xr = S[d].R[o + t], xi = S[d].I[o + t]; Pr[a * D + d] += ar * xr + ai * xi; Pi[a * D + d] += ai * xr - ar * xi; }
        }
      }
      for (let a = 0; a < DK; a++) { Ar[a * DK + a] += 1e-10; for (let b = 0; b < a; b++) { Ar[a * DK + b] = Ar[b * DK + a]; Ai[a * DK + b] = -Ai[b * DK + a]; } }
      solve(Ar, Ai, Pr, Pi, DK, D);
      for (let t = 0; t < T; t++) {
        for (let d = 0; d < D; d++) { Zr[d][t] = S[d].R[o + t]; Zi[d][t] = S[d].I[o + t]; }
        if (t < DL) continue;
        for (let k = 0; k < K; k++) for (let dd = 0; dd < D; dd++) {
          const s = t - DL - k; if (s < 0) continue;
          const j = k * D + dd, xr = S[dd].R[o + s], xi = S[dd].I[o + s];
          for (let d = 0; d < D; d++) { const gr = Pr[j * D + d], gi = -Pi[j * D + d]; Zr[d][t] -= gr * xr - gi * xi; Zi[d][t] -= gr * xi + gi * xr; }
        }
      }
    }
    for (let d = 0; d < D; d++) { S[d].R.set(Zr[d], o); S[d].I.set(Zi[d], o); }
  }
}

async function dfn(frames) {
  const t = (d, s) => new ort.Tensor('float32', new Float32Array(s.reduce((a, b) => a * b, 1)).map(() => (Math.random() - .5) * .1), s);
  const e = await sessions.enc.run({ feat_erb: t(0, [1, 1, frames, 32]), feat_spec: t(0, [1, 2, frames, 96]) });
  await sessions.erb.run({ emb: e.emb, e3: e.e3, e2: e.e2, e1: e.e1, e0: e.e0 });
  await sessions.df.run({ emb: e.emb, c0: e.c0 });
}

onmessage = async ({ data: m }) => {
  try {
    const t0 = performance.now();
    await initOrt(m);
    const tInit = performance.now() - t0;
    const fft = makeFft(N), win = new Float64Array(N).map((_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
    let t = performance.now();
    const S = [stft(m.left, fft, win), stft(m.right, fft, win)];
    const tStft = performance.now() - t;
    t = performance.now(); wpe(S); const tWpe = performance.now() - t;
    t = performance.now();
    const frames = Math.floor(m.left.length / 480);
    for (let c = 0; c < 2; c++) for (let s = 0; s < frames; s += 1000) await dfn(Math.min(1000, frames - s));
    const tDfn = performance.now() - t;
    postMessage({ ok: true, seconds: m.left.length / 48000, init: tInit, stft: tStft, wpe: tWpe, dfn: tDfn });
  } catch (err) {
    postMessage({ ok: false, error: String(err && err.stack || err) });
  }
};
