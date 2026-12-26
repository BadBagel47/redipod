// F-032: the second heavy step. The levelled mix (no AI step) goes through the echo model part by part,
// and the result is kept as one mono stem (snd.n) that the mixer blends in.

import { SR, clip } from './dsp.js';
import { renderRange, MODEL_INPUT } from './mix.js';
import { guard } from './echo-dsp.js';
import { CH } from './processing.js';
import { VAD_HOP } from './vad.js';
import { findAdapter } from '../../vendor/reuse/gpu-check.js';

const PAD = VAD_HOP * 30, XF = 0.5 * SR;   // 0.96 s of context, 0.5 s cross-fade
const SCALE = Math.pow(10, 32 / 20) / 32767;

// Bump when this step changes, so saved results from older versions are not used.
export const ECHO_VERSION = 1;

/** Can this browser and graphics chip run the model? A software stand-in for a graphics chip is far too slow. */
let support = null;
export function echoSupport() {
  support ??= (async () => {
    const { adapter } = await findAdapter();
    if (!adapter) return false;
    const soft = adapter.info?.isFallbackAdapter || /swiftshader|llvmpipe|basic render/i.test(`${adapter.info?.architecture} ${adapter.info?.description}`);
    return !soft || new URLSearchParams(globalThis.location?.search || '').get('gpu') === 'any';
  })().catch(() => false);
  return support;
}

/** cache: { have: Set, load(k), save(k, rec) } or null. Resolves when snd.n is ready. */
export async function processEcho(snd, onProgress, signal, cache = null) {
  const T = snd.length, count = Math.ceil(T / CH), K = Math.ceil(T / 480), nV = Math.ceil(T / VAD_HOP);
  const data = new Int16Array(T), lb = new Float32Array(K).fill(-90), ln = new Float32Array(K).fill(-90), sw = new Float32Array(K);
  const vadIn = new Float32Array(nV), vadN = new Float32Array(nV);
  const span = (k) => {
    const s0 = k * CH, s1 = Math.min(T, s0 + CH);
    return { s0, s1, a: Math.max(0, s0 - PAD), b: Math.min(T, s1 + PAD), r0: Math.max(0, s0 - XF / 2), r1: Math.min(T, s1 + XF / 2) };
  };
  const stopped = () => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };
  const toRecord = (k, r) => {
    const { s0, s1, a, r0, r1 } = span(k), n = new Int16Array(r1 - r0);
    for (let t = r0; t < r1; t++) n[t - r0] = clip(Math.round((r.n[t - a] ?? 0) / SCALE), -32768, 32767);
    const cut = (src, step) => src.slice((s0 - a) / step, (s0 - a) / step + Math.ceil((s1 - s0) / step));
    return { n, lb: cut(r.lb, 480), ln: cut(r.ln, 480), sw: cut(r.sw, 480), vadIn: cut(r.vadIn, VAD_HOP), vadN: cut(r.vadN, VAD_HOP) };
  };
  const apply = (k, rec) => {
    const { s0, s1, r0, r1 } = span(k);
    for (let t = r0; t < r1; t++) {
      let g = 1;
      if (s0 > 0) g *= clip((t - (s0 - XF / 2)) / XF, 0, 1);
      if (s1 < T) g *= clip(((s1 + XF / 2) - t) / XF, 0, 1);
      data[t] = clip(data[t] + Math.round(rec.n[t - r0] * g), -32768, 32767);
    }
    const k10 = s0 / 480, kV = s0 / VAD_HOP;
    lb.set(rec.lb, k10); ln.set(rec.ln, k10); sw.set(rec.sw, k10); vadIn.set(rec.vadIn, kV); vadN.set(rec.vadN, kV);
  };
  const queue = [];
  let done = 0;
  for (let k = 0; k < count; k++) {
    stopped();
    let rec = null;
    if (cache?.have.has(k)) { try { rec = await cache.load(k); } catch (e) { rec = null; } }
    if (rec?.n?.length === span(k).r1 - span(k).r0) { apply(k, rec); done++; onProgress?.(done / count, null, true); }
    else queue.push(k);
  }
  if (queue.length) {
    const worker = new Worker(new URL('./echo-worker.js', import.meta.url), { type: 'module' });
    let t0 = 0, fresh = 0;
    try {
      await new Promise((resolve, reject) => {
        const send = () => {
          if (!queue.length) { resolve(); return; }
          const k = queue.shift(), { a, b } = span(k), x = renderRange(snd, a, b, MODEL_INPUT);
          worker.postMessage({ type: 'part', id: k, x }, [x.buffer]);
        };
        signal?.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
        if (signal?.aborted) { reject(new DOMException('Stopped', 'AbortError')); return; }
        worker.onerror = (e) => reject(new Error(e.message || 'The echo model stopped'));
        worker.onmessage = ({ data: m }) => {
          if (m.type === 'error') reject(new Error(m.message));
          else if (m.type === 'ready') { t0 = performance.now(); send(); }
          else if (m.type === 'progress') {
            const part = fresh + m.p, all = fresh + queue.length + 1, el = (performance.now() - t0) / 1000;
            onProgress?.((done + m.p) / count, part > 0.1 ? el / part * (all - part) : null, false);
          } else if (m.type === 'done') {
            const rec = toRecord(m.id, m);
            apply(m.id, rec);
            cache?.save(m.id, rec);
            done++; fresh++;
            send();
          }
        };
        worker.postMessage({ type: 'init' });
      });
      onProgress?.(1, 0, false);
    } finally { worker.terminate(); }
  }
  const { g, gain, share } = guard({ lb, ln, sw, vadIn, vadN });
  snd.n = { data, scale: SCALE, gain, guard: g, share, vad: vadN };
}
