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

/**
 * snd: { length, x: [Int16Array, Int16Array], scale: { x, z } } — filled in with zs, z and grids.
 * d: 50 ms levels per mic in dB. Calls onProgress(fraction, secondsLeft) and resolves when done.
 */
export function processAll(snd, d, onProgress, signal) {
  const T = snd.length, nChunks = Math.ceil(T / CH);
  snd.z = [new Int16Array(T), new Int16Array(T)];
  snd.zs = [new Int16Array(T), new Int16Array(T)];
  const n10 = Math.ceil(T / 480), nV = Math.ceil(T / VAD_HOP);
  const m = new Float32Array(n10), phiMax = new Float32Array(n10), vadIn = new Float32Array(nV), vadOut = new Float32Array(nV);
  const lags = new Float32Array(Math.ceil(T / LAG_WIN) * 4);
  const P65 = Float32Array.from(d.map((c) => percentile(c, 65)));
  const iz = 1 / snd.scale.z;
  const W = Math.min(workerCount(), nChunks);
  const queue = [...Array(nChunks).keys()];
  let done = 0, failed = null;
  const t0 = performance.now();

  return new Promise((resolve, reject) => {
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
      const s0 = k * CH, s1 = Math.min(T, s0 + CH), a = Math.max(0, s0 - PAD), b = Math.min(T, s1 + PAD);
      const x0 = new Float32Array(b - a), x1 = new Float32Array(b - a);
      const [X0, X1] = snd.x, sx = snd.scale.x;
      for (let i = a; i < b; i++) { x0[i - a] = X0[i] * sx; x1[i - a] = X1[i] * sx; }
      w.job = { k, s0, s1, a, b };
      w.postMessage({ type: 'chunk', id: k, a, x0, x1, P65 }, [x0.buffer, x1.buffer]);
    };
    const receive = (w, r) => {
      const { s0, s1, a, b } = w.job;
      // Stems, with linear cross-fades over 0.5 s at chunk borders
      const r0 = Math.max(a, s0 - XF / 2), r1 = Math.min(b, s1 + XF / 2);
      const pairs = [[snd.z[0], r.z0], [snd.z[1], r.z1], [snd.zs[0], r.zs0], [snd.zs[1], r.zs1]];
      for (let t = r0; t < r1; t++) {
        let g = 1;
        if (s0 > 0) g *= clip((t - (s0 - XF / 2)) / XF, 0, 1);
        if (s1 < T) g *= clip(((s1 + XF / 2) - t) / XF, 0, 1);
        if (g <= 0) continue;
        for (const [dst, src] of pairs) {
          const v = dst[t] + Math.round(src[t - a] * g * iz);
          dst[t] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
        }
      }
      // Grids: the chunk's own part
      for (let k = s0 / 480; k < Math.ceil(s1 / 480); k++) { m[k] = r.m[k - a / 480] ?? 0; phiMax[k] = r.phiMax[k - a / 480] ?? 0; }
      for (let k = s0 / VAD_HOP; k < Math.ceil(s1 / VAD_HOP); k++) {
        vadIn[k] = r.vadIn[k - a / VAD_HOP] ?? 0; vadOut[k] = r.vadOut[k - a / VAD_HOP] ?? 0;
      }
      if (r.lags) for (let k = Math.ceil(s0 / LAG_WIN); k < Math.ceil(s1 / LAG_WIN); k++) {
        const q = k - r.lagK0;
        if (q >= 0 && q * 4 + 4 <= r.lags.length) lags.set(r.lags.subarray(q * 4, q * 4 + 4), k * 4);
      }
      done++;
      const el = (performance.now() - t0) / 1000;
      onProgress?.(done / nChunks, done ? el / done * (nChunks - done) : null);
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
    onProgress?.(0, null);
  });
}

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
