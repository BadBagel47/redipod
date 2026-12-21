import fs from 'fs';
import { curves, holdMic, renderRange } from '/home/claude/redipod/js/engine/mix.js';
import { maxFilter, clip } from '/home/claude/redipod/js/engine/dsp.js';
const rd = (f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice(); };
const dAll = rd('e1_d.f32'), K = dAll.length / 2, d = [dAll.subarray(0, K), dAll.subarray(K)];
const vad = rd('e1_vad.f32');
let t = performance.now();
const { G, diff } = curves(d, vad);
console.log('curves ms', (performance.now() - t).toFixed(0));
const pG = rd('proto_G.f32'), pd = rd('proto_diff.f32');
let e1 = 0, e2 = 0; for (let k = 0; k < K; k++) { e1 = Math.max(e1, Math.abs(G[0][k] - pG[k]), Math.abs(G[1][k] - pG[K + k])); e2 = Math.max(e2, Math.abs(diff[k] - pd[k])); }
console.log('G maxdiff dB', e1.toFixed(3), 'diff maxdiff', e2.toFixed(3));
// Chunk at 340 s
const off = 34000, m = rd('js_m.f32'), phi = rd('js_phi0.f32');
const phi1 = rd('js_phi1.f32');
const N10 = Math.ceil(K * 5) + 10;
const mG = new Float32Array(N10), pG2 = new Float32Array(N10), keep = new Float32Array(N10);
for (let k = 0; k < m.length; k++) { mG[off + k] = m[k]; pG2[off + k] = Math.max(phi[k], phi1[k]); keep[off + k] = Math.max(m[k], clip(pG2[off + k] * 1.3, 0, 1)); }
const dn = holdMic(d, diff, pG2);
const snd = { length: 2016000, ready: true, t0: 340, x: [rd('x0.f32'), rd('x1.f32')], zs: [rd('js_zs0.f32'), rd('js_zs1.f32')], z: [rd('js_z0.f32'), rd('js_z1.f32')], scale: { x: 1, z: 1 },
  grids: { G, dn, m: mG, keep, vad: maxFilter(vad, 5) } };
t = performance.now();
const y = renderRange(snd, 0, snd.length);
console.log('render 42 s ms', (performance.now() - t).toFixed(0));
fs.writeFileSync('js_y.f32', y);
