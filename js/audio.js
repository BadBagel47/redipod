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
  // 50 ms level per mic after an 80 Hz high-pass, for the voice levelling
  const D = 2400, nD = Math.ceil(n / D), d = [new Float32Array(nD), new Float32Array(nD)];
  const hp = [0.9926225427561193, -1.9852450855122385, 0.9926225427561193, -1.9851906578962617, 0.985299513128215];
  const hs = [[0, 0, 0, 0], [0, 0, 0, 0]], dacc = [0, 0];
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
      for (let c = 0; c < 2; c++) {
        const s = hs[c], v = c ? r : l;
        const o = hp[0] * v + hp[1] * s[0] + hp[2] * s[1] - hp[3] * s[2] - hp[4] * s[3];
        s[1] = s[0]; s[0] = v; s[3] = s[2]; s[2] = o;
        dacc[c] += o * o;
      }
      if ((i + 1) % D === 0 || i === n - 1) {
        const k = (i / D) | 0, len = (i % D) + 1;
        for (let c = 0; c < 2; c++) { d[c][k] = 10 * Math.log10(dacc[c] / len + 1e-14); dacc[c] = 0; }
      }
      if ((i + 1) % BLOCK === 0 || i === n - 1) {
        const k = (i / BLOCK) | 0;
        blocks[k] = acc / ((i % BLOCK) + 1);
        acc = 0;
      }
    }
    onProgress?.(end / n);
    await yieldToUI();
  }
  // Recording checks: clipping and identical channels
  let clipped = 0, diffSum = 0, sum = 0;
  for (let b = 0; b < bins; b++) { if (peakL[b] >= 0.999 || peakR[b] >= 0.999) clipped++; diffSum += Math.abs(peakL[b] - peakR[b]); sum += peakL[b]; }
  const sameChannels = buffer.numberOfChannels > 1 && diffSum < 1e-4 * (sum + 1e-9);
  return { bins, peakL, peakR, peakM, blocks, d, clipped, sameChannels, stereo: buffer.numberOfChannels > 1, voiceBias: voiceBias(peakL, peakR) };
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

/**
 * Plays the kept parts back to back. Audio is rendered in short blocks just ahead of playback by
 * `render(a, b)` (sample indices → a mono Float32Array, or [left, right], at 48 kHz), so changes
 * are heard at once.
 */
export class Player {
  constructor(render) {
    this.render = render;
    this.ctx = null;
    this.items = [];
    this.token = 0;
    this.timer = 0;
  }
  ensure() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback', sampleRate: RATE });
    this.out = this.ctx.createGain();
    this.out.connect(this.ctx.destination);
  }
  get playing() { return this.token > 0 && this.active; }
  /** pieces as in Edits.timeline(), first = the one to begin with, at `from` (off = seconds into it when it is a silence); tail = { end, fade } for the fade-out. */
  async play(from, pieces, onEnd, { first = 0, off = 0, tail = null, swap = 0 } = {}) {
    // swap: what is heard now goes on for that many seconds, while the new sound is prepared
    const old = swap && this.active ? this.items : null, at = old ? this.ctx.currentTime + swap : 0;
    if (old) this.items = [];
    this.stop();
    this.ensure();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    const token = ++this.token;
    this.active = true;
    // Plan: list of [a, b, fade in, fade out] source pieces from `from`, or { gap, t, id, off } for silence
    this.plan = [];
    this.tail = tail;
    for (const [i, x] of pieces.entries()) {
      if (i < first) continue;
      if (x.gap != null) {
        const o = i === first ? off : 0;
        if (x.gap - o > 0.005) this.plan.push({ gap: x.gap - o, t: x.t, id: x.id, off: o });
        continue;
      }
      const s = i === first ? Math.max(x.a, from) : x.a;
      if (x.b - s >= 0.01) this.plan.push([s, x.b, s === x.a, true]);
    }
    if (this.plan.length) this.plan[0][2] = false;
    this.cursor = 0; this.pos = this.plan[0]?.[0];
    this.when = at || this.ctx.currentTime + 0.06;
    this.onEnd = onEnd;
    const fill = () => {
      if (token !== this.token) return;
      while (this.when < this.ctx.currentTime + 1.2 && this.cursor < this.plan.length) this.schedule();
      const last = this.items[this.items.length - 1];
      if (this.cursor >= this.plan.length && (!last || this.ctx.currentTime >= last.when + last.dur)) {
        this.active = false; this.items = []; onEnd?.(); return;
      }
      this.timer = setTimeout(fill, 150);
    };
    if (old) {
      if (this.plan.length) this.schedule(true);
      // A crossfade of 8 ms from the old sound to the new
      const end = this.items[0]?.when ?? at;
      for (const it of old) {
        if (!it.src) continue;
        it.vol.gain.setValueAtTime(1, end); it.vol.gain.linearRampToValueAtTime(0, end + 0.008);
        try { it.src.stop(end + 0.01); } catch (e) { /* already stopped */ }
      }
    }
    fill();
  }
  schedule(fadeUp = false) {
    const p = this.plan[this.cursor];
    if (p.gap != null) {
      this.items.push({ src: null, when: this.when, from: p.t, dur: p.gap, gap: p });
      if (this.items.length > 8) this.items.shift();
      this.when += p.gap;
      this.cursor++; this.pos = this.plan[this.cursor]?.[0];
      return;
    }
    const [a, b, fadeIn, fadeOut] = p;
    const s = this.pos, e = Math.min(b, s + 1);
    const t0 = performance.now(), r = this.render(Math.round(s * RATE), Math.round(e * RATE));
    this.renderTime = (performance.now() - t0) / 1000;
    const chans = Array.isArray(r) ? r : [r], y = chans[0];
    const f = Math.round(0.006 * RATE);
    for (const c of chans) {
      if (fadeIn && s === a) for (let i = 0; i < Math.min(f, c.length); i++) c[i] *= i / f;
      if (fadeOut && e === b) for (let i = 0; i < Math.min(f, c.length); i++) c[c.length - 1 - i] *= i / f;
    }
    const tl = this.tail;
    if (tl && tl.fade > 0 && b === tl.end && e > tl.end - tl.fade) {
      for (const c of chans) for (let i = 0; i < c.length; i++) { const q = (s + i / RATE - (tl.end - tl.fade)) / tl.fade; if (q > 0) c[i] *= 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, q)); }
    }
    if (y.length) {
      const buf = this.ctx.createBuffer(chans.length, y.length, RATE);
      chans.forEach((c, i) => buf.copyToChannel(c, i));
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const vol = this.ctx.createGain();
      src.connect(vol); vol.connect(this.out);
      if (this.when < this.ctx.currentTime) this.when = this.ctx.currentTime + 0.005;      // it took longer than expected
      if (fadeUp) { vol.gain.setValueAtTime(0, this.when); vol.gain.linearRampToValueAtTime(1, this.when + 0.008); }
      src.start(this.when);
      this.items.push({ src, vol, when: this.when, from: s, dur: y.length / RATE });
      if (this.items.length > 8) this.items.shift();
      this.when += y.length / RATE;
    }
    if (e >= b) { this.cursor++; this.pos = this.plan[this.cursor]?.[0]; } else this.pos = e;
  }
  stop() {
    this.token++;
    this.active = false;
    clearTimeout(this.timer);
    for (const it of this.items) { try { it.src?.stop(); } catch (e) { /* already stopped */ } }
    this.items = [];
  }
  /** Current position in the recording (seconds), or null when not playing. */
  position() { return this.place()?.t ?? null; }
  /** Seconds needed to prepare new sound before it can take over. */
  get lead() { return Math.max(0.08, Math.min(0.5, 0.05 + 1.5 * (this.renderTime || 0.1))); }
  /** The same with how far into a silence: { t, off }. */
  place(ahead = 0) {
    if (!this.active || !this.items.length) return null;
    const now = this.ctx.currentTime + ahead;
    const at = (it, s) => (it.gap ? { t: it.from, off: it.gap.off + s } : { t: it.from + s, off: 0 });
    for (const it of this.items) {
      if (now < it.when) return at(it, 0);
      if (now < it.when + it.dur) return at(it, now - it.when);
    }
    const l = this.items[this.items.length - 1];
    return at(l, l.dur);
  }
}

/**
 * Renders the kept parts and the silences between them into one mono track with `render(a, b)` (sample indices), with short
 * fades at the joins. No level change yet.
 */
export async function renderTrack(render, pieces, onProgress, signal) {
  // The silence at the end is written by the encoder, after the fade-out
  const parts = pieces.filter((x) => x.id !== 'tail').map((x) => (x.gap != null ? [0, Math.round(x.gap * RATE), true] : [Math.round(x.a * RATE), Math.round(x.b * RATE)])).filter(([a, b]) => b > a);
  const total = parts.reduce((s, [a, b]) => s + b - a, 0);
  const out = new Float32Array(total);
  const fade = Math.round(0.006 * RATE), STEP = RATE * 20;
  let o = 0, done = 0;
  for (const [n, [a, b, silent]] of parts.entries()) {
    if (silent) { o += b - a; done += b - a; continue; }
    for (let s = a; s < b; s += STEP) {
      const e = Math.min(b, s + STEP);
      out.set(render(s, e), o + (s - a));
      done += e - s;
      onProgress?.(done / total);
      await yieldToUI();
      signal?.throwIfAborted();
    }
    const len = b - a;
    if (o > 0) for (let i = 0; i < Math.min(fade, len); i++) out[o + i] *= i / fade;
    if (n < parts.length - 1) for (let i = 0; i < Math.min(fade, len); i++) out[o + len - 1 - i] *= i / fade;
    o += len;
  }
  return out;
}

/** Level change, fade-out over the last `fadeSec` seconds and a peak limiter (dBFS). */
export function finishTrack(out, gainDb, fadeSec = 0.6, ceilingDb = -1) {
  const g = Math.pow(10, gainDb / 20);
  for (let i = 0; i < out.length; i++) out[i] *= g;
  const tail = Math.min(out.length, Math.round(fadeSec * RATE));
  if (tail > 0) for (let i = 0; i < tail; i++) out[out.length - tail + i] *= 0.5 + 0.5 * Math.cos(Math.PI * i / tail);
  limit(out, Math.pow(10, ceilingDb / 20));
  return out;
}

/** Look-ahead peak limiter working on 1 ms blocks. */
export function limit(x, ceiling) {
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
export function encodeMp3(mono, channels, kbps, silenceSec, onProgress, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = new Worker(new URL('./mp3-worker.js', import.meta.url));
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress?.(data.done);
      else if (data.type === 'done') { worker.terminate(); resolve(data.blob); }
      else if (data.type === 'error') { worker.terminate(); reject(new Error(data.message)); }
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'Encoder failed')); };
    signal?.addEventListener('abort', () => { worker.terminate(); reject(signal.reason); }, { once: true });
    worker.postMessage({ type: 'start', channels, kbps, rate: RATE, silence: Math.round(silenceSec * RATE), total: mono.length });
    const CH = 1152 * 400;
    for (let s = 0; s < mono.length; s += CH) {
      const chunk = mono.slice(s, Math.min(mono.length, s + CH));
      worker.postMessage({ type: 'chunk', data: chunk }, [chunk.buffer]);
    }
    worker.postMessage({ type: 'end' });
  });
}
