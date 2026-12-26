// F-032: runs NVIDIA RE-USE on the graphics chip (WebGPU) on one part of the mix at a time.
import * as ort from '../../vendor/ort/ort.wasm.bundle.min.mjs';
import { ReuseGPU } from '../../vendor/reuse/model.js';
import { enhance } from '../../vendor/reuse/enhance.js';
import { vadProbs } from './vad.js';
import { down3, up3, addTreble, level10, swallowed } from './echo-dsp.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL('../../vendor/ort/ort-wasm-simd-threaded.wasm', import.meta.url).href };

const IN = 0.045;       // working level (normal speech near 0 dB) to the level the model is given
const KEEP_MIX = 0.1;   // a little of the mix stays underneath, so pauses do not go completely dead

let ready = null;
function init() {
  ready ??= (async () => {
    const get = async (name) => {
      const r = await fetch(new URL(`../../vendor/models/${name}`, import.meta.url));
      if (!r.ok) throw new Error(`Could not load ${name}`);
      return r.arrayBuffer();
    };
    const [w, v] = await Promise.all([get('reuse.safetensors'), get('silero_vad.onnx')]);
    const vad = await ort.InferenceSession.create(new Uint8Array(v), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    const model = await ReuseGPU.create(w);
    model.device.lost.then((info) => { if (info.reason !== 'destroyed') postMessage({ type: 'error', message: `Graphics chip lost: ${info.message || info.reason}` }); });
    return { model, vad };
  })();
  return ready;
}

onmessage = async ({ data: m }) => {
  try {
    const { model, vad } = await init();
    if (m.type === 'init') { postMessage({ type: 'ready' }); return; }
    const x = m.x, y = down3(x);
    for (let i = 0; i < y.length; i++) { const v = y[i] * IN; y[i] = v > 1 ? 1 : v < -1 ? -1 : v; }
    const r = await enhance(model, y, 16000, { chunkSeconds: 4, onProgress: (p) => postMessage({ type: 'progress', id: m.id, p }) });
    const low = up3(r.wav, x.length);
    for (let i = 0; i < low.length; i++) low[i] /= IN;
    const n = addTreble(low, x);
    for (let i = 0; i < n.length; i++) n[i] = (1 - KEEP_MIX) * n[i] + KEEP_MIX * x[i];
    const msg = { type: 'done', id: m.id, n, lb: level10(x), ln: level10(n), sw: swallowed(n, x), vadIn: await vadProbs(ort, vad, x, -20), vadN: await vadProbs(ort, vad, n, -20) };
    postMessage(msg, [n, msg.lb, msg.ln, msg.sw, msg.vadIn, msg.vadN].map((v) => v.buffer));
  } catch (err) {
    postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
