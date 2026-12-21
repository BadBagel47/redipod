// Decoding, analysis, playback and rendering of the recording.

export const RATE = 48000;
export const BIN = 240;            // samples per waveform bin (5 ms)
export const BLOCK = 4800;         // samples per loudness block (100 ms)

const yieldToUI = () => new Promise((r) => setTimeout(r, 0));

/** Decode any audio file the browser understands, resampled to 48 kHz. */
export async function decodeFile(file) {
  const data = await file.arrayBuffer();
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Ctx(2, RATE, RATE);
  return await ctx.decodeAudioData(data);
}

// ITU-R BS.1770 K-weighting at 48 kHz, two biquads.
const K1 = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] };
const K2 = { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] };

/**
 * One pass over the audio: waveform peaks per channel and for the mono mix,
 * plus K-weighted mean square per 100 ms block of the mono mix.
 */
export async function analyse(buffer, onProgress) {
  const n = buffer.length;
  const L = buffer.getChannelData(0);
  const R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
  const bins = Math.ceil(n / BIN);
  const peakL = new Float32Array(bins), peakR = new Float32Array(bins), peakM = new Float32Array(bins);
  const blocks = new Float32Array(Math.ceil(n / BLOCK));
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, acc = 0;
  const step = BIN * 4000;
  for (let start = 0; start < n; start += step) {
    const end = Math.min(n, start + step);
    for (let i = start; i < end; i++) {
      const l = L[i], r = R[i], m = (l + r) * 0.5;
      const b = (i / BIN) | 0;
      const al = l < 0 ? -l : l, ar = r < 0 ? -r : r, am = m < 0 ? -m : m;
      if (al > peakL[b]) peakL[b] = al;
      if (ar > peakR[b]) peakR[b] = ar;
      if (am > peakM[b]) peakM[b] = am;
      // K-weighting, direct form I
      const y = K1.b[0] * m + K1.b[1] * x1 + K1.b[2] * x2 - K1.a[0] * y1 - K1.a[1] * y2;
      x2 = x1; x1 = m;
      const z = y - 2 * y1 + y2 - K2.a[0] * z1 - K2.a[1] * z2;
      y2 = y1; y1 = y; z2 = z1; z1 = z;
      acc += z * z;
      if ((i + 1) % BLOCK === 0 || i === n - 1) {
        const k = (i / BLOCK) | 0;
        blocks[k] = acc / ((i % BLOCK) + 1);
        acc = 0;
      }
    }
    onProgress?.(end / n);
    await yieldToUI();
  }
  return { bins, peakL, peakR, peakM, blocks, stereo: buffer.numberOfChannels > 1, voiceBias: voiceBias(peakL, peakR) };
}

/** How much louder mic 2 is than mic 1 overall, so colouring by voice is fair. */
function voiceBias(pl, pr) {
  const ratios = [];
  for (let i = 0; i < pl.length; i += 7) {
    if (pl[i] > 0.003 && pr[i] > 0.003) ratios.push(Math.log(pr[i] / pl[i]));
  }
  if (!ratios.length) return 1;
  ratios.sort((a, b) => a - b);
  return Math.exp(ratios[ratios.length >> 1]);
}

/** Integrated loudness (LUFS, mono mix) over the kept segments, gated per BS.1770. */
export function loudness(blocks, segments) {
  const windows = [];
  for (const [a, b] of segments) {
    const k0 = Math.ceil(a * RATE / BLOCK), k1 = Math.floor(b * RATE / BLOCK);
    for (let k = k0; k + 4 <= k1; k++) {
      windows.push((blocks[k] + blocks[k + 1] + blocks[k + 2] + blocks[k + 3]) / 4);
    }
  }
  const lufs = (ms) => -0.691 + 10 * Math.log10(ms);
  let kept = windows.filter((w) => w > 0 && lufs(w) > -70);
  if (!kept.length) return null;
  const rel = lufs(kept.reduce((s, w) => s + w, 0) / kept.length) - 10;
  kept = kept.filter((w) => lufs(w) > rel);
  if (!kept.length) return null;
  return lufs(kept.reduce((s, w) => s + w, 0) / kept.length);
}

/** Highest peak of the mono mix over the kept segments, in dBFS. */
export function peakDb(peakM, segments) {
  let p = 0;
  for (const [a, b] of segments) {
    for (let i = Math.floor(a * RATE / BIN), e = Math.min(peakM.length, Math.ceil(b * RATE / BIN)); i < e; i++) {
      if (peakM[i] > p) p = peakM[i];
    }
  }
  return p > 0 ? 20 * Math.log10(p) : -Infinity;
}

/** Level difference between the two voices where each one clearly leads. */
export function voiceDifference(an, segments) {
  if (!an.stereo) return null;
  const s = [[], []];
  for (const [a, b] of segments) {
    for (let i = Math.floor(a * RATE / BIN), e = Math.min(an.bins, Math.ceil(b * RATE / BIN)); i < e; i += 4) {
      const l = an.peakL[i], r = an.peakR[i] / an.voiceBias;
      if (l > 0.01 && l > r * 1.6) s[0].push(20 * Math.log10(an.peakL[i]));
      else if (r > 0.01 && r > l * 1.6) s[1].push(20 * Math.log10(an.peakR[i]));
    }
  }
  if (s[0].length < 200 || s[1].length < 200) return null;
  const med = (v) => { v.sort((x, y) => x - y); return v[v.length >> 1]; };
  return Math.abs(med(s[0]) - med(s[1]));
}

/** Plays the kept parts back to back, downmixed to the centre, with short fades at each join. */
export class Player {
  constructor(buffer) {
    this.buffer = buffer;
    this.ctx = null;
    this.items = [];
    this.token = 0;
  }
  ensure() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
    this.out = this.ctx.createGain();
    this.out.channelCount = 1;
    this.out.channelCountMode = 'explicit';
    this.out.channelInterpretation = 'speakers';
    this.out.connect(this.ctx.destination);
  }
  get playing() { return this.items.length > 0; }
  async play(from, segments, onEnd) {
    this.stop();
    this.ensure();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    const token = ++this.token;
    const fade = 0.006;
    let when = this.ctx.currentTime + 0.05;
    for (const [a, b] of segments) {
      if (b <= from) continue;
      const start = Math.max(a, from), dur = b - start;
      if (dur < 0.01) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffer;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(1, when + fade);
      g.gain.setValueAtTime(1, when + dur - fade);
      g.gain.linearRampToValueAtTime(0, when + dur);
      src.connect(g).connect(this.out);
      src.start(when, start, dur);
      this.items.push({ src, when, from: start, dur });
      when += dur;
    }
    const last = this.items[this.items.length - 1];
    if (!last) { onEnd?.(); return; }
    last.src.onended = () => { if (token === this.token) { this.items = []; onEnd?.(); } };
  }
  stop() {
    this.token++;
    for (const it of this.items) { try { it.src.onended = null; it.src.stop(); } catch (e) { /* already stopped */ } }
    this.items = [];
  }
  /** Current position in the recording (seconds), or null when not playing. */
  position() {
    if (!this.items.length) return null;
    const t = this.ctx.currentTime;
    for (const it of this.items) {
      if (t < it.when) return it.from;
      if (t < it.when + it.dur) return it.from + (t - it.when);
    }
    const l = this.items[this.items.length - 1];
    return l.from + l.dur;
  }
}

/**
 * Renders the kept parts into one mono track with short fades at the joins,
 * a fade-out at the end, level adjustment and a peak limiter at −1 dBFS.
 */
export async function renderMono(buffer, segments, gainDb, onProgress) {
  const L = buffer.getChannelData(0);
  const R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
  const parts = segments.map(([a, b]) => [Math.round(a * RATE), Math.round(b * RATE)]).filter(([a, b]) => b > a);
  const total = parts.reduce((s, [a, b]) => s + b - a, 0);
  const out = new Float32Array(total);
  const g = Math.pow(10, gainDb / 20);
  const fade = Math.round(0.006 * RATE);
  let o = 0;
  for (const [a, b] of parts) {
    const len = b - a;
    for (let s = 0; s < len; s += RATE * 30) {
      for (let i = s, e = Math.min(len, s + RATE * 30); i < e; i++) {
        let v = (L[a + i] + R[a + i]) * 0.5 * g;
        if (i < fade) v *= i / fade;
        else if (len - i < fade) v *= (len - i) / fade;
        out[o + i] = v;
      }
      onProgress?.(0.5 * (o + s) / total);
      await yieldToUI();
    }
    o += len;
  }
  // Ending: fade out over the last 0.3 s.
  const tail = Math.min(total, Math.round(0.3 * RATE));
  for (let i = 0; i < tail; i++) out[total - tail + i] *= 0.5 + 0.5 * Math.cos(Math.PI * i / tail);
  limit(out, Math.pow(10, -1 / 20));
  onProgress?.(0.6);
  return out;
}

/** Look-ahead peak limiter working on 1 ms blocks. */
function limit(x, ceiling) {
  const B = 48, n = Math.ceil(x.length / B);
  const need = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let p = 0;
    for (let i = k * B, e = Math.min(x.length, i + B); i < e; i++) { const a = x[i] < 0 ? -x[i] : x[i]; if (a > p) p = a; }
    need[k] = p > ceiling ? ceiling / p : 1;
  }
  const look = 5, rel = 1 - Math.exp(-1 / 80);
  const g = new Float32Array(n);
  let prev = 1;
  for (let k = 0; k < n; k++) {
    let m = 1;
    for (let j = Math.max(0, k - 1); j <= Math.min(n - 1, k + look); j++) if (need[j] < m) m = need[j];
    prev = m < prev ? m : prev + (1 - prev) * rel;
    if (prev > m) prev = m;
    g[k] = prev;
  }
  for (let k = 0; k < n; k++) {
    const g0 = g[k], g1 = k + 1 < n ? g[k + 1] : g0;
    if (g0 === 1 && g1 === 1) continue;
    for (let i = 0; i < B; i++) {
      const idx = k * B + i;
      if (idx >= x.length) break;
      const gi = Math.min(g0, g0 + (g1 - g0) * (i / B));
      x[idx] *= gi;
    }
  }
}

/** 24-bit PCM WAV from a mono track, optionally duplicated to stereo, with trailing silence. */
export function encodeWav(mono, channels, silenceSec) {
  const n = mono.length + Math.round(silenceSec * RATE);
  const bytes = n * channels * 3;
  const head = new DataView(new ArrayBuffer(44));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) head.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); head.setUint32(4, 36 + bytes, true); w(8, 'WAVE'); w(12, 'fmt ');
  head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, channels, true);
  head.setUint32(24, RATE, true); head.setUint32(28, RATE * channels * 3, true);
  head.setUint16(32, channels * 3, true); head.setUint16(34, 24, true); w(36, 'data'); head.setUint32(40, bytes, true);
  const parts = [head.buffer];
  const CH = RATE * 10;
  for (let s = 0; s < n; s += CH) {
    const e = Math.min(n, s + CH);
    const buf = new Uint8Array((e - s) * channels * 3);
    let o = 0;
    for (let i = s; i < e; i++) {
      const v = i < mono.length ? Math.max(-1, Math.min(1, mono[i])) : 0;
      const q = Math.round(v * 8388607);
      for (let c = 0; c < channels; c++) { buf[o++] = q & 255; buf[o++] = (q >> 8) & 255; buf[o++] = (q >> 16) & 255; }
    }
    parts.push(buf);
  }
  return new Blob(parts, { type: 'audio/wav' });
}

/** MP3 through a worker running LAME (lamejs). */
export function encodeMp3(mono, channels, kbps, silenceSec, onProgress) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mp3-worker.js', import.meta.url));
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress?.(data.done);
      else if (data.type === 'done') { worker.terminate(); resolve(data.blob); }
      else if (data.type === 'error') { worker.terminate(); reject(new Error(data.message)); }
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'Encoder failed')); };
    worker.postMessage({ type: 'start', channels, kbps, rate: RATE, silence: Math.round(silenceSec * RATE), total: mono.length });
    const CH = 1152 * 400;
    for (let s = 0; s < mono.length; s += CH) {
      const chunk = mono.slice(s, Math.min(mono.length, s + CH));
      worker.postMessage({ type: 'chunk', data: chunk }, [chunk.buffer]);
    }
    worker.postMessage({ type: 'end' });
  });
}
