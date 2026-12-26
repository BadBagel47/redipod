// F-040: looks for coughs, throat clearing and sneezes with YAMNet, half a minute at a time.
import * as ort from '../../vendor/ort/ort.wasm.bundle.min.mjs';
import { down3 } from './echo-dsp.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL('../../vendor/ort/ort-wasm-simd-threaded.wasm', import.meta.url).href };

const CLASSES = 521, SOUNDS = [42, 43, 44];   // Cough, Throat clearing, Sneeze

let ready = null;
onmessage = async ({ data: m }) => {
  try {
    const s = await (ready ??= (async () => {
      const r = await fetch(new URL('../../vendor/models/yamnet.onnx', import.meta.url));
      if (!r.ok) throw new Error('Could not load yamnet.onnx');
      return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    })());
    // Highest score per 0.48 s step over both mics and two input levels: which one finds a cough varies
    let best = null;
    for (const { x, gains } of m.mics) {
      const y = down3(Float32Array.from(x));
      for (const g of gains) {
        const w = y.map((v) => { const q = v * g; return q > 1 ? 1 : q < -1 ? -1 : q; });
        const r = await s.run({ waveform: new ort.Tensor('float32', w, [w.length]) }), o = r.output_0;
        best ??= new Float32Array(o.dims[0]);
        for (let i = 0; i < best.length; i++) for (const c of SOUNDS) best[i] = Math.max(best[i], o.data[i * CLASSES + c]);
      }
    }
    postMessage({ type: 'done', id: m.id, p: best }, [best.buffer]);
  } catch (err) { postMessage({ type: 'error', message: String(err && err.message || err) }); }
};
