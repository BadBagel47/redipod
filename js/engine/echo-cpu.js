// F-033: everything around the echo model that does not run on the graphics chip, in workers of its own, so
// the chip can work on one part while the next is prepared and the previous is finished.
import * as ort from '../../vendor/ort/ort.wasm.bundle.min.mjs';
import { stft, istft, stftParams } from '../../vendor/reuse/dsp.js';
import { vadProbs } from './vad.js';
import { down3, up3, addTreble, level10, swallowed, repair } from './echo-dsp.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL('../../vendor/ort/ort-wasm-simd-threaded.wasm', import.meta.url).href };

const IN = 0.045;       // working level (normal speech near 0 dB) to the level the model is given
const KEEP_MIX = 0.1;   // a little of the mix stays underneath, so pauses do not go completely dead
const RATE16 = 16000, LAP = 0.4 * RATE16;   // cross-fade between the pieces the model gets

let vadReady = null;
const vad = () => (vadReady ??= (async () => {
  const r = await fetch(new URL('../../vendor/models/silero_vad.onnx', import.meta.url));
  if (!r.ok) throw new Error('Could not load silero_vad.onnx');
  return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
})());
const kept = new Map();

/** Pieces of equal length that cover n samples and overlap by LAP. */
function layout(n, maxLen, hop) {
  if (n <= maxLen) return { len: n, starts: [0] };
  const count = Math.ceil((n - LAP) / (maxLen - LAP)), len = Math.ceil((n + (count - 1) * LAP) / count / hop) * hop;
  return { len, starts: Array.from({ length: count }, (_, i) => Math.min(i * (len - LAP), n - len)) };
}

function pre({ id, x, maxLen }) {
  const y = down3(x), { nFft, hop } = stftParams(RATE16);
  for (let i = 0; i < y.length; i++) { const v = y[i] * IN; y[i] = v > 1 ? 1 : v < -1 ? -1 : v; }
  const plan = layout(y.length, maxLen, hop), pieces = [];
  for (const s of plan.starts) {
    const { re, im, F, T } = stft(y.subarray(s, s + plan.len), nFft, hop), mag = new Float32Array(F * T), pha = new Float32Array(F * T);
    for (let i = 0; i < mag.length; i++) { mag[i] = Math.log1p(Math.hypot(re[i], im[i])); pha[i] = Math.atan2(im[i], re[i]); }
    pieces.push({ mag, pha, F, T });
  }
  kept.set(id, { x, n16: y.length, plan });
  postMessage({ type: 'pre', id, pieces }, pieces.flatMap((p) => [p.mag.buffer, p.pha.buffer]));
}

async function post({ id, pieces }) {
  const { x, n16, plan } = kept.get(id), { nFft, hop } = stftParams(RATE16), wav = new Float32Array(n16);
  kept.delete(id);
  let prevEnd = 0;
  pieces.forEach(({ mag, pha, F, T }, i) => {
    // As in re-use-demo: a frame where most bins came out as zero is silent
    const re = new Float32Array(F * T), im = new Float32Array(F * T);
    for (let t = 0; t < T; t++) {
      let zeros = 0;
      for (let f = 0; f < F; f++) if (!(mag[f * T + t] > 0)) zeros++;
      if (zeros / F > 0.5) continue;
      for (let f = 0; f < F; f++) { const o = f * T + t, a = Math.expm1(Math.max(mag[o], 0)); re[o] = a * Math.cos(pha[o]); im[o] = a * Math.sin(pha[o]); }
    }
    const y = istft(re, im, F, T, nFft, hop), s = plan.starts[i];
    for (let j = 0; j < plan.len; j++) {
      const n = s + j, w = n < prevEnd ? Math.min(1, j / Math.max(1, prevEnd - s)) : 1;
      wav[n] = wav[n] * (1 - w) + (y[j] ?? 0) * w;
    }
    prevEnd = s + plan.len;
  });
  const low = up3(wav, x.length);
  for (let i = 0; i < low.length; i++) low[i] /= IN;
  const n = addTreble(low, x);
  for (let i = 0; i < n.length; i++) n[i] = (1 - KEEP_MIX) * n[i] + KEEP_MIX * x[i];
  const v = await vad(), msg = { type: 'done', id, n, lb: level10(x), ln: level10(n), sw: swallowed(n, x), vadIn: await vadProbs(ort, v, x, -20), vadN: await vadProbs(ort, v, n, -20) };
  postMessage(msg, [n, msg.lb, msg.ln, msg.sw, msg.vadIn, msg.vadN].map((q) => q.buffer));
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'pre') pre(m);
    else if (m.type === 'post') await post(m);
    else if (m.type === 'repair') { const patches = repair(m); postMessage({ type: 'repaired', id: m.id, patches }, patches.map((p) => p.y.buffer)); }
  } catch (err) { postMessage({ type: 'error', message: String(err && err.message || err) }); }
};
