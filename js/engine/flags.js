// Places the app was unsure about, for the "To check" list.

import { SR, gauss, clip } from './dsp.js';
import { VAD_HOP } from './vad.js';
import { LOST } from './lost.js';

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

// Each candidate gets a severity: 0 where the "More" setting starts listing it, 1 where "Fewer" does.
// There is no cap per kind: every place past the line is listed, and nothing is listed to fill the list (F-025).
const sevOf = (v, more, fewer) => (v - more) / (fewer - more);
export const SENSITIVITY = { fewer: 1, more: 0 };

/** an: waveform analysis (peakM per 5 ms), g: grids from processing. Returns every candidate place with its severity. */
export function findCandidates(an, g, coughs = []) {
  // Coughs (F-040): `exact` is the sound itself, for cutting it out or making it silent
  const c = coughs.map(({ a, b, p }) => ({ kind: 'cough', a, b, exact: [a, b], sev: sevOf(p, 0.2, 0.5) }));
  // Lost voice: speech in the recording that is hard to hear after processing
  const bad = new Float32Array(g.vadIn.length).map((v, k) => (v > 0.6 && g.vadOut[k] < 0.3 ? 1 : 0));
  // Share of speech frames lost around each moment (B-026: this is a share, 0–1; the old rule
  // counted frames and fired on a single lost 32 ms frame)
  const lostShare = gauss(bad, 5);
  for (const [a, b] of runs(lostShare.map((v) => v > 0.25), V, 0.25, 0.5)) {
    let pk = 0; for (let k = Math.floor(a / V); k < Math.ceil(b / V) && k < lostShare.length; k++) pk = Math.max(pk, lostShare[k]);
    c.push({ kind: 'lost', gone: true, a, b, sev: Math.min(sevOf(pk, 0.5, 0.8), sevOf(b - a, 0.5, 1.0)) });
  }
  // Quiet: very quiet speech in the recording (at least 10 dB under the usual speech level)
  const K0 = g.d[0].length, Lq = gauss(new Float32Array(K0).map((_, k) => Math.max(g.d[0][k], g.d[1][k])), 4);
  const vq = (k) => g.vadIn[Math.min(g.vadIn.length - 1, Math.floor(k * 0.05 / V))];
  const sp = []; for (let k = 0; k < K0; k += 4) if (vq(k) > 0.6) sp.push(Lq[k]);
  sp.sort((x, y) => x - y);
  const med = sp.length ? sp[sp.length >> 1] : -40;
  for (const [a, b] of runs(new Float32Array(K0).map((_, k) => (vq(k) > 0.8 && Lq[k] < med - 10 ? 1 : 0)), 0.05, 0.6, 1.5)) {
    let lo = Infinity; for (let k = Math.floor(a / 0.05); k < Math.ceil(b / 0.05) && k < K0; k++) lo = Math.min(lo, Lq[k]);
    c.push({ kind: 'quiet', a, b, sev: Math.min(sevOf(med - lo, 14, 18), sevOf(b - a, 1.0, 1.5)) });
  }
  // Laugh: loud sounds the AI step would have removed, kept by the protection
  for (const [a, b] of runs(g.m.map((v) => v > 0.8), 0.01, 0.8, 1.0)) c.push({ kind: 'laugh', a, b, sev: sevOf(b - a, 2, 3) });
  // Loud: speech well above its surroundings (shouting), not laughter
  const K = g.d[0].length, L = new Float32Array(K).map((_, k) => Math.max(g.d[0][k], g.d[1][k]));
  const fast = gauss(L, 4), slow = gauss(L, 120);
  const vad50 = (k) => g.vadIn[Math.min(g.vadIn.length - 1, Math.floor(k * 0.05 / V))];
  const m50 = (k) => g.m[Math.min(g.m.length - 1, k * 5)];
  const ex = new Float32Array(K).map((_, k) => (vad50(k) > 0.6 && m50(k) < 0.3 ? fast[k] - slow[k] : 0));
  for (const [a, b] of runs(ex.map((v) => v > 10), 0.05, 0.5, 1.0)) {
    let s = 0; for (let k = Math.floor(a / 0.05); k < Math.ceil(b / 0.05); k++) s = Math.max(s, ex[k]);
    c.push({ kind: 'loud', a, b, sev: sevOf(s, 13, 16) });
  }
  // Bang: short peaks far above the level around them, outside speech
  const P = an.peakM, per = 10; // 50 ms of 5 ms bins
  const pk = new Float32Array(K).map((_, k) => { let p = 0; for (let i = k * per; i < Math.min(P.length, k * per + per); i++) if (P[i] > p) p = P[i]; return 20 * Math.log10(p + 1e-9); });
  const base = gauss(L, 40);
  const over = new Float32Array(K).map((_, k) => (vad50(k) < 0.5 && m50(k) < 0.3 ? pk[k] - base[k] : 0));
  for (const [a, b] of runs(over.map((v) => v > 26), 0.05, 0, 2.0)) {
    let s = 0; for (let k = Math.floor(a / 0.05); k < Math.ceil(b / 0.05) && k < K; k++) s = Math.max(s, over[k]);
    if (coughs.some((q) => q.a < b + 0.3 && q.b > a - 0.3)) continue;
    c.push({ kind: 'bang', a: Math.max(0, a - 0.3), b: b + 0.3, exact: [a, b], sev: sevOf(s, 30, 36) });
  }
  return c;
}

/** F-054: the places from findLost() as candidates. */
export const lostCandidates = (list) => (list || []).map(({ a, b, score }) => ({ kind: 'lost', a, b, sev: sevOf(score, LOST.more, LOST.fewer) }));

// B-059: seldom anything to fix, so these are listed under "More" only
const MORE_ONLY = ['quiet', 'loud', 'laugh'];

/** The places to list for a sensitivity ('fewer' or 'more'): one flag per place, numbered by time. */
export function pickFlags(cands, sens = 'fewer') {
  const line = SENSITIVITY[sens] ?? 1, group = (f) => (f.kind === 'cough' || f.kind === 'lost' ? f.kind : '');
  const flags = cands.filter((f) => f.sev >= line && (sens !== 'fewer' || !MORE_ONLY.includes(f.kind))).sort((p, q) => p.a - q.a);
  const out = [];
  for (const f of flags) {
    // Neighbours become one place, but a cough or a lost voice stays a place of its own
    const l = out.findLast((q) => group(q) === group(f));
    if (l && f.a < l.b + 1) {
      l.b = Math.max(l.b, f.b + 0.3);
      if (f.sev > l.sev) { l.kind = f.kind; l.sev = f.sev; l.at = f.a; l.exact = f.exact; }
      continue;
    }
    out.push({ ...f, at: f.a, a: Math.max(0, f.a - 0.3), b: f.b + 0.3 });
  }
  out.sort((p, q) => p.a - q.a);
  // The key follows the most severe part, so a place keeps its tick when the sensitivity changes
  return out.map(({ at, ...f }, i) => ({ ...f, n: i + 1, key: `${f.kind}-${Math.round(at * 10)}` }));
}

/** Kept for callers that want one step: the "Fewer" list. */
export const findFlags = (an, g, sens = 'fewer') => pickFlags(findCandidates(an, g), sens);

export const KIND_LABEL = { lost: 'Lost voice', cough: 'Cough', quiet: 'Quiet', loud: 'Loud', bang: 'Bang', laugh: 'Laugh' };
export const KIND_HELP = {
  lost: 'A voice may be turned down too much',
  cough: 'A cough or throat clearing',
  quiet: 'Quiet speech, check that it can be heard',
  loud: 'Much louder than around it',
  bang: 'A sudden knock or bang',
  laugh: 'Laughter or other loud sound, kept more natural',
};
