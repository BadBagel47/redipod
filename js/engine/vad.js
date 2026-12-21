// Speech detection with Silero VAD (MIT), 16 kHz, 512-sample frames (32 ms).

import { sosfilt } from './dsp.js';

export const VAD_HOP = 1536;          // samples at 48 kHz per VAD frame
const HP80 = [[0.9926225427561193, -1.9852450855122385, 0.9926225427561193, 1, -1.9851906578962617, 0.985299513128215]];

// Low-pass before taking every third sample (windowed sinc, cut-off 7.6 kHz)
const TAPS = (() => {
  const n = 97, h = new Float64Array(n), fc = 7600 / 48000;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    const sinc = k === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * k) / (Math.PI * k);
    const w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (n - 1));
    h[i] = sinc * w; s += h[i];
  }
  return h.map((v) => v / s);
})();

function to16k(x) {
  const n = Math.floor(x.length / 3), y = new Float32Array(n), h = (TAPS.length - 1) / 2;
  for (let j = 0; j < n; j++) {
    const c = 3 * j;
    let s = 0;
    for (let k = 0; k < TAPS.length; k++) {
      const i = c + k - h;
      if (i >= 0 && i < x.length) s += TAPS[k] * x[i];
    }
    y[j] = s;
  }
  return y;
}

/**
 * Speech probability per 32 ms frame for a 48 kHz mono signal. As in the prototype the signal is
 * high-passed at 80 Hz and raised 18 dB first, so quiet speech is still detected.
 */
export async function vadProbs(ort, session, x, gainDb = 18) {
  const g = Math.pow(10, gainDb / 20);
  const y = sosfilt(HP80, x);
  for (let i = 0; i < y.length; i++) { const v = y[i] * g; y[i] = v > 1 ? 1 : v < -1 ? -1 : v; }
  const s = to16k(y), F = Math.floor(s.length / 512), out = new Float32Array(F);
  let state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]);
  const sr = new ort.Tensor('int64', BigInt64Array.from([16000n]), []);
  const inp = new Float32Array(576);
  for (let f = 0; f < F; f++) {
    inp.copyWithin(0, 512, 576);
    if (f === 0) inp.fill(0, 0, 64);
    inp.set(s.subarray(f * 512, f * 512 + 512), 64);
    const r = await session.run({ input: new ort.Tensor('float32', inp.slice(), [1, 576]), state, sr });
    out[f] = r.output.data[0];
    state = r.stateN;
  }
  return out;
}
