// Processing worker: runs the heavy part of the chain on one chunk at a time.
import * as ort from '../../vendor/ort/ort.wasm.bundle.min.mjs';
import { processChunk } from './chain.js';
import { vadProbs } from './vad.js';
import { lagWindows } from './lags.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL('../../vendor/ort/ort-wasm-simd-threaded.wasm', import.meta.url).href };

let ready = null;
function init() {
  if (ready) return ready;
  const load = async (name) => {
    const r = await fetch(new URL(`../../vendor/models/${name}`, import.meta.url));
    if (!r.ok) throw new Error(`Could not load ${name}`);
    return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  };
  ready = (async () => ({
    enc: await load('dfn3-enc.onnx'), erb: await load('dfn3-erb_dec.onnx'), df: await load('dfn3-df_dec.onnx'), vad: await load('silero_vad.onnx'),
  }))();
  return ready;
}

onmessage = async ({ data: m }) => {
  try {
    const s = await init();
    if (m.type === 'warmup') { postMessage({ type: 'ready' }); return; }
    const x = [m.x0, m.x1];
    const step = (name) => postMessage({ type: 'step', id: m.id, step: name });
    const r = await processChunk(ort, s, x, m.P65, step);
    step('speech');
    const v0 = await vadProbs(ort, s.vad, x[0]), v1 = await vadProbs(ort, s.vad, x[1]);
    const vadIn = v0.map((v, i) => Math.max(v, v1[i]));
    const zm = r.z[0].map((v, i) => (v + r.z[1][i]) * 0.5);
    const vadOut = await vadProbs(ort, s.vad, zm, 14);
    const { k0: lagK0, win: lags } = lagWindows(x[0], x[1], m.a);
    const msg = { type: 'done', id: m.id, z0: r.z[0], z1: r.z[1], zs0: r.zs[0], zs1: r.zs[1], m: r.m, phiMax: r.phiMax, vadIn, vadOut, lags, lagK0 };
    postMessage(msg, [msg.z0.buffer, msg.z1.buffer, msg.zs0.buffer, msg.zs1.buffer, msg.m.buffer, msg.phiMax.buffer, vadIn.buffer, vadOut.buffer, lags.buffer]);
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) });
  }
};
