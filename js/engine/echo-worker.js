// F-032: runs NVIDIA RE-USE on the graphics chip (WebGPU). It only gets and returns spectrograms; the rest is in echo-cpu.js.
import { ReuseGPU, largestBufferBytes } from '../../vendor/reuse/model.js';

const F = 321, HOP = 80, MOST = 4.25 * 16000;   // longest piece in samples at 16 kHz

let ready = null;
function init() {
  ready ??= (async () => {
    const r = await fetch(new URL('../../vendor/models/reuse.safetensors', import.meta.url));
    if (!r.ok) throw new Error('Could not load reuse.safetensors');
    const model = await ReuseGPU.create(await r.arrayBuffer());
    model.device.lost.then((info) => { if (info.reason !== 'destroyed') postMessage({ type: 'error', message: `Graphics chip lost: ${info.message || info.reason}` }); });
    let len = MOST;
    while (len >= 16000 && largestBufferBytes(F, len / HOP + 1) > model.maxBufferBytes) len -= 1600;
    if (len < 16000) throw new Error('The graphics chip has too little memory for the model');
    return { model, len };
  })();
  return ready;
}

let line = Promise.resolve();
onmessage = ({ data: m }) => {
  line = line.then(async () => {
    try {
      const { model, len } = await init();
      if (m.type === 'init') { postMessage({ type: 'ready', maxLen: len }); return; }
      const out = [], t0 = performance.now();
      for (const [i, p] of m.pieces.entries()) {
        const r = await model.run(p.mag, p.pha, p.F, p.T);
        out.push({ mag: r.mag.slice(), pha: r.pha.slice(), F: p.F, T: p.T });
        postMessage({ type: 'progress', id: m.id, p: (i + 1) / m.pieces.length });
      }
      postMessage({ type: 'model', id: m.id, pieces: out, ms: performance.now() - t0 }, out.flatMap((p) => [p.mag.buffer, p.pha.buffer]));
    } catch (err) { postMessage({ type: 'error', message: String(err && err.message || err) }); }
  });
};
