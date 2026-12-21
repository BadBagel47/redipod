// MP3 encoding with lamejs (LGPL-3.0), off the main thread.
importScripts('../vendor/lame.min.js');

let enc = null, channels = 1, silence = 0, total = 1, done = 0;
const parts = [];

function toInt16(f) {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const v = f[i] < -1 ? -1 : f[i] > 1 ? 1 : f[i];
    out[i] = v < 0 ? v * 32768 : v * 32767;
  }
  return out;
}

function encode(int16) {
  const buf = channels === 2 ? enc.encodeBuffer(int16, int16) : enc.encodeBuffer(int16);
  if (buf.length) parts.push(new Uint8Array(buf));
}

onmessage = ({ data }) => {
  try {
    if (data.type === 'start') {
      channels = data.channels;
      silence = data.silence;
      total = data.total + data.silence;
      enc = new lamejs.Mp3Encoder(channels, data.rate, data.kbps);
    } else if (data.type === 'chunk') {
      const s = toInt16(data.data);
      for (let i = 0; i < s.length; i += 1152 * 20) encode(s.subarray(i, i + 1152 * 20));
      done += s.length;
      postMessage({ type: 'progress', done: done / total });
    } else if (data.type === 'end') {
      const zero = new Int16Array(1152 * 20);
      for (let left = silence; left > 0; left -= zero.length) encode(zero.subarray(0, Math.min(zero.length, left)));
      const tail = enc.flush();
      if (tail.length) parts.push(new Uint8Array(tail));
      postMessage({ type: 'done', blob: new Blob(parts, { type: 'audio/mpeg' }) });
    }
  } catch (e) {
    postMessage({ type: 'error', message: String(e && e.message || e) });
  }
};
