// Runs the heavy part of the chain over the whole recording in a pool of workers, then builds
// the stored versions (stems) and the analysis grids the mixer needs.

import { SR, gauss, maxFilter, percentile, clip } from './dsp.js';
import { curves, holdMic } from './mix.js';
import { LAG_WIN, lagTracks } from './lags.js';
import { VAD_HOP } from './vad.js';

export const CH = VAD_HOP * 800;   // 25.6 s per chunk (multiple of 480, 1536 and 2400)
const PAD = VAD_HOP * 125;          // 4 s of context on each side
const XF = 0.5 * SR;                // cross-fade between chunks

export function workerCount() {
  const forced = Number(new URLSearchParams(globalThis.location?.search || '').get('workers'));
  if (forced > 0) return forced;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  return Math.max(1, Math.min(cores - 2, mem >= 4 ? 5 : 2));
}

// Bump when the heavy part of the chain changes, so saved results from older versions are not used.
export const ENGINE_VERSION = 2;

/**
 * snd: { length, x: [Int16Array, Int16Array], scale: { x, z } } — filled in with zs, z and grids.
 * d: 50 ms levels per mic in dB. Calls onProgress(fraction, secondsLeft) and resolves when done.
 * cache (optional, F-020): { have: Set of chunk numbers, load(k) -> record or null, save(k, record) }.
 * Saved chunks are applied first; only the rest go to the workers.
 */
export function processAll(snd, d, onProgress, signal, cache = null) {
  const T = snd.length, nChunks = Math.ceil(T / CH);
  snd.z = [new Int16Array(T), new Int16Array(T)];
  snd.zs = [new Int16Array(T), new Int16Array(T)];
  const n10 = Math.ceil(T / 480), nV = Math.ceil(T / VAD_HOP);
  const m = new Float32Array(n10), phiMax = new Float32Array(n10), vadIn = new Float32Array(nV), vadOut = new Float32Array(nV);
  const lags = new Float32Array(Math.ceil(T / LAG_WIN) * 4);
  const P65 = Float32Array.from(d.map((c) => percentile(c, 65)));
  const iz = 1 / snd.scale.z;
  const span = (k) => {
    const s0 = k * CH, s1 = Math.min(T, s0 + CH);
    return { s0, s1, a: Math.max(0, s0 - PAD), b: Math.min(T, s1 + PAD), r0: Math.max(0, s0 - XF / 2), r1: Math.min(T, s1 + XF / 2) };
  };

  /** A worker's result as a compact record: the stems as 16-bit over the part this chunk adds to, and its grids. */
  const toRecord = (k, r) => {
    const { s0, s1, a, r0, r1 } = span(k);
    const z = [r.z0, r.z1, r.zs0, r.zs1].map((src) => {
      const out = new Int16Array(r1 - r0);
      for (let t = r0; t < r1; t++) { const v = Math.round(src[t - a] * iz); out[t - r0] = v > 32767 ? 32767 : v < -32768 ? -32768 : v; }
      return out;
    });
    const g10 = (src) => Float32Array.from({ length: Math.ceil(s1 / 480) - s0 / 480 }, (_, i) => src[s0 / 480 + i - a / 480] ?? 0);
    const gV = (src) => Float32Array.from({ length: Math.ceil(s1 / VAD_HOP) - s0 / VAD_HOP }, (_, i) => src[s0 / VAD_HOP + i - a / VAD_HOP] ?? 0);
    const l0 = Math.ceil(s0 / LAG_WIN), l1 = Math.ceil(s1 / LAG_WIN), lg = new Float32Array((l1 - l0) * 4);
    if (r.lags) for (let k2 = l0; k2 < l1; k2++) {
      const q = k2 - r.lagK0;
      if (q >= 0 && q * 4 + 4 <= r.lags.length) lg.set(r.lags.subarray(q * 4, q * 4 + 4), (k2 - l0) * 4);
    }
    return { z, m: g10(r.m), phiMax: g10(r.phiMax), vadIn: gV(r.vadIn), vadOut: gV(r.vadOut), lags: lg };
  };

  /** Add a chunk to the stems, with linear cross-fades over 0.5 s at chunk borders, and fill in its grids. */
  const apply = (k, rec) => {
    const { s0, s1, r0, r1 } = span(k);
    const dsts = [snd.z[0], snd.z[1], snd.zs[0], snd.zs[1]];
    for (let t = r0; t < r1; t++) {
      let g = 1;
      if (s0 > 0) g *= clip((t - (s0 - XF / 2)) / XF, 0, 1);
      if (s1 < T) g *= clip(((s1 + XF / 2) - t) / XF, 0, 1);
      if (g <= 0) continue;
      for (let c = 0; c < 4; c++) {
        const dst = dsts[c], v = dst[t] + Math.round(rec.z[c][t - r0] * g);
        dst[t] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
      }
    }
    m.set(rec.m, s0 / 480); phiMax.set(rec.phiMax, s0 / 480);
    vadIn.set(rec.vadIn, s0 / VAD_HOP); vadOut.set(rec.vadOut, s0 / VAD_HOP);
    lags.set(rec.lags, Math.ceil(s0 / LAG_WIN) * 4);
  };

  return (async () => {
    // Saved chunks first
    let done = 0;
    const queue = [];
    for (let k = 0; k < nChunks; k++) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      let rec = null;
      if (cache?.have.has(k)) { try { rec = await cache.load(k); } catch (e) { rec = null; } }
      if (rec && rec.z?.[0]?.length === span(k).r1 - span(k).r0) { apply(k, rec); done++; onProgress?.(done / nChunks, null, true); }
      else queue.push(k);
    }
    const fromCache = done;
    if (!queue.length) { buildGrids(snd, d, { m, phiMax, vadIn, vadOut, lags }); return; }

    const W = Math.min(workerCount(), queue.length);
    let failed = null;
    const t0 = performance.now();
    await new Promise((resolve, reject) => {
      const workers = [];
      const finish = (err) => {
        for (const w of workers) w.terminate();
        if (err) reject(err); else resolve();
      };
      signal?.addEventListener('abort', () => finish(new DOMException('Stopped', 'AbortError')));
      const send = (w) => {
        if (failed || signal?.aborted) return;
        const k = queue.shift();
        if (k == null) return;
        const { a, b } = span(k);
        const x0 = new Float32Array(b - a), x1 = new Float32Array(b - a);
        const [X0, X1] = snd.x, sx = snd.scale.x;
        for (let i = a; i < b; i++) { x0[i - a] = X0[i] * sx; x1[i - a] = X1[i] * sx; }
        w.job = k;
        w.postMessage({ type: 'chunk', id: k, a, x0, x1, P65 }, [x0.buffer, x1.buffer]);
      };
      const receive = (w, r) => {
        const k = w.job, rec = toRecord(k, r);
        apply(k, rec);
        cache?.save(k, rec);
        done++;
        const el = (performance.now() - t0) / 1000, fresh = done - fromCache;
        onProgress?.(done / nChunks, el / fresh * (nChunks - done), false);
        if (done === nChunks) {
          buildGrids(snd, d, { m, phiMax, vadIn, vadOut, lags });
          finish();
        } else send(w);
      };
      for (let i = 0; i < W; i++) {
        const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        w.onmessage = ({ data }) => {
          if (data.type === 'done') receive(w, data);
          else if (data.type === 'error') { failed = new Error(data.message); finish(failed); }
        };
        w.onerror = (e) => { failed = new Error(e.message || 'Processing failed'); finish(failed); };
        workers.push(w);
        send(w);
      }
      onProgress?.(done / nChunks, null, false);
    });
  })();
}

export const chunkCount = (length) => Math.ceil(length / CH);

/** Everything the mixer and the checklist need, from the per-chunk results. */
export function buildGrids(snd, d, { m, phiMax, vadIn, vadOut, lags }) {
  const { G, diff, meds } = curves(d, vadIn);
  const dn = holdMic(d, diff, phiMax);
  const keep = m.map((v, k) => Math.max(v, clip(phiMax[k] * 1.3, 0, 1)));
  snd.grids = { G, diff, dn, m, keep, phiMax, vadIn, vadOut, vad: maxFilter(vadIn, 5), meds, d, music: musicMask(d, vadIn, meds), lag: lags ? lagTracks(lags, dn, vadIn) : null };
  snd.ready = true;
}

/** Long stretches of loud sound without speech, likely music (10 ms grid). */
function musicMask(d, vad, meds) {
  const K = d[0].length, out = new Float32Array(K * 5);
  const lvl = Math.min(...meds) - 12;
  const raw = new Float32Array(K).map((_, k) => {
    const v = vad[Math.min(vad.length - 1, Math.floor(k * 0.05 / 0.032))];
    return v < 0.3 && Math.max(d[0][k], d[1][k]) > lvl ? 1 : 0;
  });
  // at least 2 s mostly without speech
  const share = gauss(raw, 20);
  for (let k = 0; k < K; k++) { const v = clip((share[k] - 0.7) / 0.2, 0, 1); for (let j = 0; j < 5; j++) out[k * 5 + j] = v; }
  return gauss(out, 20);
}

/** Where speech stops at the end (seconds), as in the prototype: last 5 of 6 frames above 0.6. */
export function speechEnd(vad) {
  for (let k = vad.length - 3; k >= 3; k--) {
    let c = 0;
    for (let j = k - 3; j <= k + 2; j++) if (vad[j] > 0.6) c++;
    if (c >= 5) return k * VAD_HOP / SR + 0.35;
  }
  return null;
}
