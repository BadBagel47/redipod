// Places the app was unsure about, for the "To check" list.

import { SR, gauss, clip } from './dsp.js';
import { VAD_HOP } from './vad.js';

const V = VAD_HOP / SR; // 32 ms

function runs(mask, step, minLen, joinGap) {
  const out = [];
  let a = -1;
  for (let k = 0; k <= mask.length; k++) {
    const on = k < mask.length && mask[k];
    if (on && a < 0) a = k;
    if (!on && a >= 0) { out.push([a * step, k * step]); a = -1; }
  }
  const merged = [];
  for (const r of out) {
    const l = merged[merged.length - 1];
    if (l && r[0] - l[1] < joinGap) l[1] = r[1]; else merged.push([...r]);
  }
  return merged.filter(([a, b]) => b - a >= minLen);
}

/** an: waveform analysis (peakM per 5 ms), g: grids from processing. Returns flags sorted by time. */
export function findFlags(an, g) {
  const flags = [];
  // Quiet: speech in the recording that is hard to hear after processing
  const bad = new Float32Array(g.vadIn.length).map((v, k) => (v > 0.6 && g.vadOut[k] < 0.3 ? 1 : 0));
  const dens = gauss(bad, 5).map((v) => v * 12.5);   // about frames lost within 0.4 s
  const lost = runs(dens.map((v) => v > 0.35), V, 0.25, 1.5);
  // and very quiet speech in the recording (at least 10 dB under the usual speech level)
  const K0 = g.d[0].length, Lq = gauss(new Float32Array(K0).map((_, k) => Math.max(g.d[0][k], g.d[1][k])), 4);
  const vq = (k) => g.vadIn[Math.min(g.vadIn.length - 1, Math.floor(k * 0.05 / V))];
  const sp = []; for (let k = 0; k < K0; k += 4) if (vq(k) > 0.6) sp.push(Lq[k]);
  sp.sort((x, y) => x - y);
  const med = sp.length ? sp[sp.length >> 1] : -40;
  const faint = runs(new Float32Array(K0).map((_, k) => (vq(k) > 0.8 && Lq[k] < med - 10 ? 1 : 0)), 0.05, 0.6, 1.5);
  const quiet = [...lost, ...faint].sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
  for (const [a, b] of quiet.slice(0, 8)) flags.push({ kind: 'quiet', a, b, score: b - a });
  // Laugh: loud sounds the AI step would have removed, kept by the protection
  const laugh = runs(g.m.map((v) => v > 0.8), 0.01, 0.8, 1.0);
  laugh.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
  for (const [a, b] of laugh.slice(0, 6)) flags.push({ kind: 'laugh', a, b, score: b - a });
  // Loud: speech well above its surroundings (shouting), not laughter
  const K = g.d[0].length, L = new Float32Array(K).map((_, k) => Math.max(g.d[0][k], g.d[1][k]));
  const fast = gauss(L, 4), slow = gauss(L, 120);
  const vad50 = (k) => g.vadIn[Math.min(g.vadIn.length - 1, Math.floor(k * 0.05 / V))];
  const m50 = (k) => g.m[Math.min(g.m.length - 1, k * 5)];
  const ex = new Float32Array(K).map((_, k) => (vad50(k) > 0.6 && m50(k) < 0.3 ? fast[k] - slow[k] : 0));
  const loud = runs(ex.map((v) => v > 10), 0.05, 0.5, 1.0)
    .map(([a, b]) => { let s = 0; for (let k = Math.floor(a / 0.05); k < Math.ceil(b / 0.05); k++) s = Math.max(s, ex[k]); return [a, b, s]; });
  loud.sort((p, q) => q[2] - p[2]);
  for (const [a, b, s] of loud.slice(0, 6)) flags.push({ kind: 'loud', a, b, score: s });
  // Bang: short peaks far above the level around them, outside speech
  const P = an.peakM, per = 10; // 50 ms of 5 ms bins
  const pk = new Float32Array(K).map((_, k) => { let p = 0; for (let i = k * per; i < Math.min(P.length, k * per + per); i++) if (P[i] > p) p = P[i]; return 20 * Math.log10(p + 1e-9); });
  const base = gauss(L, 40);
  const bangMask = new Float32Array(K).map((_, k) => (pk[k] - base[k] > 26 && vad50(k) < 0.5 && m50(k) < 0.3 ? 1 : 0));
  const bang = runs(bangMask, 0.05, 0, 2.0).map(([a, b]) => [Math.max(0, a - 0.3), b + 0.3]);
  bang.sort((p, q) => q[1] - p[1]);
  for (const [a, b] of bang.slice(0, 6)) flags.push({ kind: 'bang', a, b, score: 1 });
  // One flag per place, numbered by time
  flags.sort((p, q) => p.a - q.a);
  const out = [];
  for (const f of flags) {
    const l = out[out.length - 1];
    if (l && f.a < l.b + 1) { l.b = Math.max(l.b, f.b); continue; }
    out.push({ ...f, a: Math.max(0, f.a - 0.3), b: f.b + 0.3 });
  }
  return out.map((f, i) => ({ ...f, n: i + 1, key: `${f.kind}-${Math.round(f.a * 10)}` }));
}

export const KIND_LABEL = { quiet: 'Quiet', loud: 'Loud', bang: 'Bang', laugh: 'Laugh' };
export const KIND_HELP = {
  quiet: 'Quiet speech, check that it can be heard',
  loud: 'Much louder than around it',
  bang: 'A sudden knock or bang',
  laugh: 'Laughter or other loud sound, kept more natural',
};
