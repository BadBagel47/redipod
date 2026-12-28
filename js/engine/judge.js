// B-050: judges the places to check by the finished sound. The processing levels out most of what was quiet or
// loud in the recording, so only what still stands out afterwards is worth a listen.

import { SR, percentile } from './dsp.js';
import { renderRange } from './mix.js';

const FRAME = 2400;   // 50 ms
/** Limits in dB against ordinary speech: where the "Fewer" and the "More" list begin. */
export const QUIET = { fewer: 8, more: 6 }, LOUD = { fewer: 6, more: 4 };

/** 50 ms levels (dB) of the finished sound from a to b seconds, and which of them have speech. */
function levels(snd, st, a, b) {
  const vad = snd.grids.vadIn, k0 = Math.max(0, Math.floor(a * SR / FRAME)), k1 = Math.min(Math.floor(snd.length / FRAME), Math.ceil(b * SR / FRAME));
  if (k1 <= k0) return [];
  const y = renderRange(snd, k0 * FRAME, k1 * FRAME, st), out = [];
  for (let k = k0; k < k1; k++) {
    let s = 0;
    for (let i = (k - k0) * FRAME, e = i + FRAME; i < e; i++) s += y[i] * y[i];
    out.push({ l: 10 * Math.log10(s / FRAME + 1e-9), talk: vad[Math.min(vad.length - 1, Math.floor((k + 0.5) * FRAME / 1536))] > 0.6 });
  }
  return out;
}
const upper = (v) => percentile(v.map((x) => x.l), 75);

/** How far each kind of place is past its limit: 0 where "More" starts, 1 where "Fewer" does. */
export function standOut(kind, rel) {
  const [v, lim] = kind === 'quiet' ? [-rel, QUIET] : [rel, LOUD];
  return (v - lim.more) / (lim.fewer - lim.more);
}

/** Returns the candidates with a new severity, or null when it was overtaken. st = sound settings in use. */
export async function judge(snd, cands, st, isStale = () => false) {
  const rest = () => new Promise((r) => setTimeout(r, 0)), dur = snd.length / SR, talk = [];
  // Ordinary speech: 40 samples of 3 s from the whole episode
  for (let i = 0; i < 40; i++) {
    const t = (i + 0.5) / 40 * Math.max(0, dur - 3);
    talk.push(...levels(snd, st, t, t + 3).filter((x) => x.talk));
    if (i % 4 === 3) { await rest(); if (isStale()) return null; }
  }
  if (talk.length < 20) return cands;
  const usual = upper(talk), out = [];
  for (const [i, c] of cands.entries()) {
    if (!(c.gone || ['quiet', 'loud', 'laugh'].includes(c.kind)) || c.sev < 0) { out.push(c); continue; }
    const all = levels(snd, st, c.a, c.b), said = all.filter((x) => x.talk), v = c.kind === 'laugh' || said.length < 3 ? all : said;
    const sev = v.length ? standOut(c.gone ? 'quiet' : c.kind, upper(v) - usual) : c.sev;
    out.push({ ...c, sev });
    if (i % 8 === 7) { await rest(); if (isStale()) return null; }
  }
  return out;
}
