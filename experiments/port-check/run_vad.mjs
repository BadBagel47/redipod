import fs from 'fs';
import * as ort from '/home/claude/webtest/package/dist/ort.wasm.bundle.min.mjs';
import { vadProbs } from '/home/claude/redipod/js/engine/vad.js';
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = '/home/claude/webtest/package/dist/';
const rd = (f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice(); };
const s = await ort.InferenceSession.create(fs.readFileSync('silero_vad.onnx'), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
const x = rd('x0.f32');
const t = performance.now(); const p = await vadProbs(ort, s, x); console.log('vad 42 s ms', (performance.now() - t).toFixed(0), p.length);
fs.writeFileSync('js_vad0.f32', p);
