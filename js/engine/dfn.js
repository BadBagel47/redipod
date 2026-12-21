// DeepFilterNet3 noise and reverb reduction, run offline on one channel.
// Mirrors libDF (feature extraction, ERB gains, deep filtering, attenuation limit) around the
// three ONNX networks; matches the official deep-filter program within about 0.1 %.

import { makeFft } from './fft.js';

const SR = 48000, N = 960, H = 480, FB = N / 2 + 1, NE = 32, NDF = 96, ORD = 5, LA = 2, ALPHA = 0.99;

function erbBands() {
  const f2e = (f) => 9.265 * Math.log1p(f / (24.7 * 9.265));
  const e2f = (e) => 24.7 * 9.265 * (Math.exp(e / 9.265) - 1);
  const lo = f2e(0), hi = f2e(SR / 2), step = (hi - lo) / NE, fw = SR / N;
  const erb = []; let prev = 0, over = 0;
  for (let i = 1; i <= NE; i++) {
    const fb = Math.round(e2f(lo + i * step) / fw);
    let nb = fb - prev - over;
    if (nb < 2) { over = 2 - nb; nb = 2; } else over = 0;
    erb.push(nb); prev = fb;
  }
  erb[NE - 1] += 1;
  const tooLarge = erb.reduce((a, b) => a + b, 0) - FB;
  if (tooLarge > 0) erb[NE - 1] -= tooLarge;
  const band = new Uint8Array(FB);
  let k = 0;
  erb.forEach((w, b) => { for (let j = 0; j < w; j++) band[k++] = b; });
  return { erb, band };
}
const { erb: ERB, band: BAND } = erbBands();
const WIN = new Float64Array(N).map((_, i) => Math.sin(0.5 * Math.PI * Math.sin(0.5 * Math.PI * (i + 0.5) / (N / 2)) ** 2));
const WNORM = 1 / (N * N / (2 * H));
const fft = makeFft(N);

/**
 * Enhance a mono signal. `sessions` holds ONNX sessions enc, erb and df; `ort` is onnxruntime-web.
 * Returns a Float32Array of the same length.
 */
export async function dfnEnhance(ort, sessions, x, limDb = 24, win = 1000, warm = 300) {
  const T = Math.floor(x.length / H);
  const out = new Float32Array(x.length);
  if (T < 8) { out.set(x); return out; }
  // Analysis: frame t covers samples [(t - 1) * H, (t + 1) * H)
  const XR = new Float32Array(T * FB), XI = new Float32Array(T * FB);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < N; i++) { const j = (t - 1) * H + i; re[i] = j >= 0 ? x[j] * WIN[i] : 0; im[i] = 0; }
    fft(re, im);
    for (let f = 0; f < FB; f++) { XR[t * FB + f] = re[f] * WNORM; XI[t * FB + f] = im[f] * WNORM; }
  }
  // Features with running normalisation
  const fe = new Float32Array(T * NE), fc = new Float32Array(2 * T * NDF);
  const ms = new Float64Array(NE).map((_, b) => -60 + b * (-30 / (NE - 1)));
  const us = new Float64Array(NDF).map((_, f) => 0.001 + f * (-0.0009 / (NDF - 1)));
  const E = new Float64Array(NE);
  for (let t = 0; t < T; t++) {
    E.fill(0);
    for (let f = 0; f < FB; f++) { const a = XR[t * FB + f], b = XI[t * FB + f]; E[BAND[f]] += (a * a + b * b) / ERB[BAND[f]]; }
    for (let b = 0; b < NE; b++) {
      const v = 10 * Math.log10(E[b] + 1e-10);
      ms[b] = v * (1 - ALPHA) + ms[b] * ALPHA;
      fe[t * NE + b] = (v - ms[b]) / 40;
    }
    for (let f = 0; f < NDF; f++) {
      const a = XR[t * FB + f], b = XI[t * FB + f];
      us[f] = Math.hypot(a, b) * (1 - ALPHA) + us[f] * ALPHA;
      const s = Math.sqrt(us[f]);
      fc[t * NDF + f] = a / s; fc[T * NDF + t * NDF + f] = b / s;
    }
  }
  // Networks, in overlapping windows to keep memory low
  const M = new Float32Array(T * NE), C = new Float32Array(T * NDF * ORD * 2), L = new Float32Array(T);
  for (let s = 0; s < T; s += win) {
    const a = Math.max(0, s - warm), e = Math.min(T, s + win + 16), n = e - a;
    const ferb = new Float32Array(n * NE); ferb.set(fe.subarray(a * NE, e * NE));
    const fspec = new Float32Array(2 * n * NDF);
    fspec.set(fc.subarray(a * NDF, e * NDF), 0);
    fspec.set(fc.subarray(T * NDF + a * NDF, T * NDF + e * NDF), n * NDF);
    const enc = await sessions.enc.run({
      feat_erb: new ort.Tensor('float32', ferb, [1, 1, n, NE]),
      feat_spec: new ort.Tensor('float32', fspec, [1, 2, n, NDF]),
    });
    const m = (await sessions.erb.run({ emb: enc.emb, e3: enc.e3, e2: enc.e2, e1: enc.e1, e0: enc.e0 })).m.data;
    const c = (await sessions.df.run({ emb: enc.emb, c0: enc.c0 })).coefs.data;
    const ls = enc.lsnr.data;
    const k0 = s - a, k1 = Math.min(T, s + win) - a;
    M.set(m.subarray(k0 * NE, k1 * NE), s * NE);
    C.set(c.subarray(k0 * NDF * ORD * 2, k1 * NDF * ORD * 2), s * NDF * ORD * 2);
    L.set(ls.subarray(k0, k1), s);
    for (const v of Object.values(enc)) v.dispose?.();
  }
  // Apply gains and deep filter, then synthesis
  const lim = Math.pow(10, -limDb / 20);
  const acc = new Float64Array((T + 1) * H);
  for (let o = 0; o < T; o++) {
    const Tt = o + LA;
    for (let f = 0; f < FB; f++) { re[f] = XR[o * FB + f]; im[f] = XI[o * FB + f]; }
    if (Tt < T) {
      const l = L[Tt];
      if (l < -15) { re.fill(0, 0, FB); im.fill(0, 0, FB); }
      else if (l <= 35) {
        for (let f = 0; f < FB; f++) { const g = M[Tt * NE + BAND[f]]; re[f] *= g; im[f] *= g; }
        for (let f = 0; f < NDF; f++) {
          let ar = 0, ai = 0;
          for (let k = 0; k < ORD; k++) {
            const sIdx = o - LA + k;
            if (sIdx < 0 || sIdx >= T) continue;
            const xr = XR[sIdx * FB + f], xi = XI[sIdx * FB + f];
            const ci = ((Tt * NDF + f) * ORD + k) * 2, cr = C[ci], cim = C[ci + 1];
            ar += xr * cr - xi * cim; ai += xr * cim + xi * cr;
          }
          re[f] = ar; im[f] = ai;
        }
      }
    }
    for (let f = 0; f < FB; f++) {
      re[f] = re[f] * (1 - lim) + XR[o * FB + f] * lim;
      im[f] = im[f] * (1 - lim) + XI[o * FB + f] * lim;
    }
    for (let f = 1; f < N / 2; f++) { re[N - f] = re[f]; im[N - f] = -im[f]; }
    im[0] = 0; im[N / 2] = 0;
    fft(re, im, true);
    for (let i = 0; i < N; i++) acc[o * H + i] += re[i] * WIN[i];
  }
  for (let i = 0; i < Math.min(x.length, T * H); i++) out[i] = acc[H + i];
  return out;
}
