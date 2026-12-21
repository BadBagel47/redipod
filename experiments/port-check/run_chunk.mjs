import fs from 'fs';
import * as ort from '/home/claude/webtest/package/dist/ort.wasm.bundle.min.mjs';
import { processChunk } from '/home/claude/redipod/js/engine/chain.js';
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = '/home/claude/webtest/package/dist/';
const rd = (f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice(); };
const D = '/home/claude/webtest/tmp/export/';
const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
const sessions = { enc: await ort.InferenceSession.create(fs.readFileSync(D + 'enc.onnx'), opt), erb: await ort.InferenceSession.create(fs.readFileSync(D + 'erb_dec.onnx'), opt), df: await ort.InferenceSession.create(fs.readFileSync(D + 'df_dec.onnx'), opt) };
const x = [rd('x0.f32'), rd('x1.f32')], P65 = rd('P65.f32');
let t = performance.now(), last = t;
const r = await processChunk(ort, sessions, x, P65, (s) => { const n = performance.now(); console.log("step", s, ((n - last) / 1000).toFixed(1)); last = n; }, +process.argv[2] || 1000);
console.log('total', ((performance.now() - t) / 1000).toFixed(1), 's');
for (let c = 0; c < 2; c++) { fs.writeFileSync(`js_z${c}.f32`, r.z[c]); fs.writeFileSync(`js_zs${c}.f32`, r.zs[c]); }
fs.writeFileSync('js_m.f32', r.m); fs.writeFileSync('js_phi1.f32', r.phi[1]); fs.writeFileSync('js_ai0c.f32', r.ai[0]); fs.writeFileSync('js_ai1c.f32', r.ai[1]); fs.writeFileSync('js_phi0.f32', r.phi[0]);
