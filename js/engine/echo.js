// F-032: the second heavy step. The levelled mix (no AI step) goes through the echo model part by part,
// and the result is kept as one mono stem (snd.n) that the mixer blends in.

import { SR, clip } from './dsp.js';
import { renderRange, MODEL_INPUT } from './mix.js';
import { guard } from './echo-dsp.js';
import { CH, workerCount } from './processing.js';
import { VAD_HOP } from './vad.js';
import { findAdapter } from '../../vendor/reuse/gpu-check.js';

const PAD = VAD_HOP * 20, XF = 0.5 * SR;   // 0.64 s of context, 0.5 s cross-fade
const FIXPAD = 2 * SR;
const SCALE = Math.pow(10, 32 / 20) / 32767;
const AHEAD = 2;   // parts prepared while the graphics chip works on one

// Bump when this step changes, so saved results from older versions are not used.
export const ECHO_VERSION = 1;
export const FIX_VERSION = 1;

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
  const queue = [], timing = { model: 0, idle: 0 };   // milliseconds the graphics chip worked and waited
  let done = 0;
  for (let k = 0; k < count; k++) {
    stopped();
    let rec = null;
    if (cache?.have.has(k)) { try { rec = await cache.load(k); } catch (e) { rec = null; } }
    if (rec?.n?.length === span(k).r1 - span(k).r0) { apply(k, rec); done++; onProgress?.(done / count, null, true); }
    else queue.push(k);
  }
  if (queue.length) await runModel(queue);
  const { g, gain, share, room, mid } = guard({ lb, ln, sw, vadIn, vadN });
  let live = g;
  if (room > 0) {
    // B-042: in an echoey recording the changes are worked into the sound itself
    const fixed = (await cache?.loadFix?.().catch(() => null)) ?? await fixAll({ g, gain, room, mid });
    for (const p of fixed) for (let i = 0; i < p.y.length; i++) data[p.at + i] = p.y[i];
    live = new Float32Array(g.length);
  }
  snd.n = { data, scale: SCALE, gain, guard: live, back: g, share, room, vad: vadN, timing };

  function cpu(onMessage, fail) {
    const w = new Worker(new URL('./echo-cpu.js', import.meta.url), { type: 'module' });
    w.onerror = (e) => fail(new Error(e.message || 'The sound could not be prepared'));
    w.onmessage = ({ data: m }) => (m.type === 'error' ? fail(new Error(m.message)) : onMessage(m, w));
    return w;
  }

  /** Parts go: mix -> a helper prepares it -> the graphics chip -> the same helper finishes it. */
  async function runModel(todo) {
    const total = todo.length, all = [];
    try {
      await new Promise((resolve, reject) => {
        const helpers = [], owner = new Map(), waiting = [];
        let maxLen = 0, fresh = 0, inside = 0, busy = false, t0 = 0, idleFrom = 0, now = 0;
        const feed = () => {
          while (maxLen && todo.length && inside < AHEAD + 2) {
            const k = todo.shift(), { a, b } = span(k), x = renderRange(snd, a, b, MODEL_INPUT);
            const h = helpers.reduce((p, q) => (q.load < p.load ? q : p));
            h.load++; inside++; owner.set(k, h);
            h.w.postMessage({ type: 'pre', id: k, x, maxLen }, [x.buffer]);
          }
        };
        const next = () => {
          if (busy || !waiting.length) return;
          busy = true;
          if (idleFrom) timing.idle += performance.now() - idleFrom;
          const p = waiting.shift();
          gpu.postMessage({ type: 'run', ...p }, p.pieces.flatMap((q) => [q.mag.buffer, q.pha.buffer]));
        };
        const show = (p) => {
          const part = fresh + p, el = (performance.now() - t0) / 1000;
          onProgress?.((done + p) / count, part > 0.1 ? el / part * (total - part) : null, false);
        };
        const heard = (m) => {
          if (m.type === 'pre') { waiting.push({ id: m.id, pieces: m.pieces }); next(); return; }
          const h = owner.get(m.id), rec = toRecord(m.id, m);
          h.load--; inside--; owner.delete(m.id);
          apply(m.id, rec);
          cache?.save(m.id, rec);
          done++; fresh++; now = 0;
          show(0);
          if (fresh === total) resolve(); else feed();
        };
        signal?.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
        if (signal?.aborted) { reject(new DOMException('Stopped', 'AbortError')); return; }
        const gpu = new Worker(new URL('./echo-worker.js', import.meta.url), { type: 'module' });
        all.push(gpu);
        for (let i = 0; i < Math.min(3, total, workerCount()); i++) { const w = cpu(heard, reject); helpers.push({ w, load: 0 }); all.push(w); }
        gpu.onerror = (e) => reject(new Error(e.message || 'The echo model stopped'));
        gpu.onmessage = ({ data: m }) => {
          if (m.type === 'error') reject(new Error(m.message));
          else if (m.type === 'ready') { maxLen = m.maxLen; t0 = performance.now(); feed(); }
          else if (m.type === 'progress') { if (m.p < 1) { now = m.p; show(now); } }
          else if (m.type === 'model') {
            busy = false; timing.model += m.ms; idleFrom = performance.now();
            owner.get(m.id).w.postMessage({ type: 'post', id: m.id, pieces: m.pieces }, m.pieces.flatMap((q) => [q.mag.buffer, q.pha.buffer]));
            next();
          }
        };
        gpu.postMessage({ type: 'init' });
      });
      onProgress?.(1, 0, false);
    } finally { for (const w of all) w.terminate(); }
  }

  async function fixAll({ g, gain, room, mid }) {
    const out = [], all = [];
    let next = 0, left = count;
    try {
      await new Promise((resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')));
        const send = (w) => {
          if (next >= count) return;
          const k = next++, s0 = k * CH, s1 = Math.min(T, s0 + CH), a = Math.max(0, s0 - FIXPAD), b = Math.min(T, s1 + FIXPAD);
          const n = Float32Array.from(data.subarray(a, b), (v) => v * SCALE), mix = renderRange(snd, a, b, MODEL_INPUT), cut = (v) => v.slice(a / 480, Math.ceil(b / 480));
          w.at = a;
          w.postMessage({ type: 'repair', id: k, n, mix, g: cut(g), lb: cut(lb), mid, room, gain, from: s0 - a, to: s1 - a }, [n.buffer, mix.buffer]);
        };
        for (let i = 0; i < Math.min(count, workerCount()); i++) {
          const w = cpu((m) => {
            for (const p of m.patches) out.push({ at: w.at + p.at, y: Int16Array.from(p.y, (v) => clip(Math.round(v / SCALE), -32768, 32767)) });
            if (--left === 0) resolve(); else send(w);
          }, reject);
          all.push(w); send(w);
        }
      });
    } finally { for (const w of all) w.terminate(); }
    cache?.saveFix?.(out);
    return out;
  }
}
