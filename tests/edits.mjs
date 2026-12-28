// The edit list without a browser: silences, the ending, shortened pauses, undo. Run: node tests/edits.mjs
import assert from 'node:assert/strict';
import { Edits, parseTime } from '../js/edits.js';
import { findPauses, startCandidates, soundEnd } from '../js/pauses.js';

const line = (e) => e.timeline().map((x) => (x.gap != null ? `[${+x.gap.toFixed(2)}@${x.t}]` : `${+x.a.toFixed(2)}-${+x.b.toFixed(2)}`)).join(' ');
const make = () => { const e = new Edits(100); e.soundEnd = (b) => Math.min(b, 90); return e; };

// The ending counts quiet that is already there: the sound stops at 90, 2 s of silence in all
let e = make();
for (const end of [90.95, 91.5, 100]) { e.setEnd(end); assert.equal(+e.keptDuration().toFixed(3), 92, `end ${end}`); }
e.setTail(0); assert.equal(line(e), '0-100');
e.setTail(1); assert.equal(+e.keptDuration().toFixed(3), 91);
e = make(); e.setEnd(80); assert.equal(line(e), '0-80 [2@80]');          // in the middle of talk: nothing to count
// Silence put in, also in and next to a cut; a cut can be restored alone
e = make(); e.addCut(20, 30); const g = e.addGap(25, 2); e.addGap(50, 1);
assert.equal(line(e), '0-20 [2@20] 30-50 [1@50] 50-90.95 [1.05@100]');
e.removeCut(0); assert.equal(line(e), '0-20 [2@20] 20-50 [1@50] 50-90.95 [1.05@100]');
e.removeGap(g); e.setStart(55); assert.equal(line(e), '55-90.95 [1.05@100]');
e.undo(); assert.equal(line(e), '0-50 [1@50] 50-90.95 [1.05@100]');
// Moved sections (F-037): order, restoring one of several, cuts and silences follow the recording
e = make(); const m1 = e.addMove(40, 50, 10), m2 = e.addMove(70, 80, 20);
assert.equal(line(e), '0-10 40-50 10-20 70-80 20-40 50-70 80-90.95 [1.05@100]');
assert.equal(+e.keptDuration().toFixed(3), 92);
e.addCut(44, 45); e.addGap(47, 1); e.addGap(10, 2);
assert.equal(line(e), '0-10 40-44 45-47 [1@47] 47-50 [2@10] 10-20 70-80 20-40 50-70 80-90.95 [1.05@100]');
e.removeMove(m1); assert.equal(line(e), '0-10 [2@10] 10-20 70-80 20-44 45-47 [1@47] 47-70 80-90.95 [1.05@100]', 'only that move is undone');
e.undo(); assert.equal(e.state.moves.length, 2);
for (const pos of [0, 5, 9.99, 12, 15.5, 17.5, 20, 33, 60, 93.5]) { const w = e.whereIs(pos); assert.ok(Math.abs(e.locate(w.t, w.off).pos - pos) < 1e-6, `position ${pos}: ${JSON.stringify(w)}`); }
e = make(); assert.equal(e.addMove(40, 50, 45), null); assert.equal(e.addMove(40, 50, 50), null); assert.equal(e.addMove(40, 50, 40), null); assert.equal(e.undoStack.length, 0);
e.addMove(0, 10, 100); assert.equal(line(e), '10-100 0-10 [2@10]', 'the ending follows the last part');
e = make(); e.addMove(85, 100, 0); assert.equal(line(e).split(' ')[0], '85-100');
e = make(); e.setStart(5); e.setEnd(60); e.addMove(20, 30, 5); assert.equal(line(e), '20-30 5-20 30-60 [2@60]');
e = make(); e.addMove(40, 50, 10); e.addMove(42, 44, 60); assert.equal(line(e).slice(0, 38), '0-10 40-42 44-50 10-40 50-60 42-44 60-'); // a piece of a moved part
// Shortened pauses: replaced by the next run, one can be restored, other cuts are left alone
e = make(); e.addCut(5, 6); e.setPauseCuts([[60, 61], [70, 71]]); e.setPauseCuts([[60, 61], [75, 76]]);
assert.deepEqual(e.activeCuts().map((c) => [c.a, c.pause]), [[5, false], [60, true], [75, true]]);
e.removeCut(1); assert.deepEqual(e.activeCuts().map((c) => c.a), [5, 75]);
e.undo(); assert.equal(e.activeCuts().length, 3);
// Projects saved before these features
const old = e.normalize({ start: 1, end: 50, cuts: [[2, 3]], sound: { echo: 100, balance: 0, keep: 0 }, adj: [] });
assert.deepEqual([old.gaps, old.tail, old.sound.method, old.moves], [[], null, 'new', []]);

// Chat 0–8 s, silence, episode from 12 s with a 2 s pause at 30 s, sound ends at 95 s of 100
const talk = (t) => (t < 8 || (t >= 12 && t < 30) || (t >= 32 && t < 95));
const d = [0, 1].map(() => new Float32Array(2000).map((_, k) => (talk(k * 0.05) ? -30 : -70))), vad = new Float32Array(3125).map((_, k) => (talk(k * 0.032) ? 0.9 : 0.05));
assert.deepEqual(findPauses(d, vad, 1.5, 100).map(([a, b]) => [Math.round(a), Math.round(b)]), [[8, 12], [30, 32], [95, 100]]);
assert.deepEqual(startCandidates(d, vad, 100).map((c) => Math.round(c.t)), [12, 32]);
assert.ok(Math.abs(soundEnd(d, vad)(100) - 95) < 0.1);
// The protection of the echo model's result (B-042): a normal recording is left alone, an echoey one gets repaired
const { guard, repair } = await import('../js/engine/echo-dsp.js');
const K = 2000, lb = new Float32Array(K).map((_, k) => (k % 100 < 70 ? 3 * Math.sin(k) : -25)), speech = new Float32Array(625).fill(0.9);
const grids = (hole, drop) => ({ lb, ln: lb.map((v) => v - drop), sw: new Float32Array(K).fill(hole), vadIn: speech, vadN: speech });
assert.equal(guard(grids(0.8, 0.8)).room, 0); assert.equal(guard(grids(3.5, 3.6)).room, 1);
assert.equal(guard(grids(3.5, 3.6)).share.loud, 0, 'an even loss is no reason to put echo back');
const laugh = { ...grids(3.5, 3.6), lb: lb.slice() }; for (let k = 500; k < 560; k++) { laugh.lb[k] = 10; laugh.ln[k] = -10; }
assert.ok(guard(laugh).g[530] > 0.9 && guard(laugh).g[300] < 0.01);
const noise = (n, a, f) => new Float32Array(n).map((_, i) => a * Math.sin(i * f) * Math.sin(i * 0.0007));
const part = { n: noise(96000, 0.1, 0.05), mix: noise(96000, 1, 0.05), g: new Float32Array(200), lb: new Float32Array(200).fill(-40), mid: 0, room: 1, gain: 1.5, from: 0, to: 96000 };
assert.deepEqual(repair(part), []);
part.g.fill(1, 80, 120); const p = repair(part);
assert.ok(p.length === 1 && p[0].at === 80 * 480 && p[0].y.length === 40 * 480);
// A cough at 10.2–10.7 s followed by a louder word at 11.2 s: the place is the cough
const { coughPlaces } = await import('../js/engine/coughs.js');
const cd = [0, 1].map(() => new Float32Array(400).map((_, k) => (k >= 204 && k < 214 ? -40 : k >= 224 && k < 240 ? -28 : -68)));
const cs = new Float32Array(42); cs[20] = 0.5; cs[21] = 0.8; cs[22] = 0.25;
const [cough, ...rest] = coughPlaces(cs, cd);
assert.ok(!rest.length && Math.abs(cough.a - 10.15) < 0.01 && Math.abs(cough.b - 10.75) < 0.01 && cough.p > 0.79, JSON.stringify(cough));
// Places to check are judged by the finished sound (B-050): quiet speech that was lifted is not listed, a part that is
// still 12 dB down is, and so is a shout; one 7 dB down only with More
const { judge } = await import('../js/engine/judge.js');
{
  const n = 48000 * 60, at = (t) => (t >= 20 && t < 22 ? 0.25 : t >= 30 && t < 32 ? 0.45 : t >= 40 && t < 41 ? 2.3 : 1), data = new Float32Array(n).map((_, i) => at(i / 48000) * Math.sin(i * 0.05));
  const snd = { length: n, grids: { vadIn: new Float32Array(1875).fill(0.9), dn: new Float32Array(1200), G: [] }, n: { data, scale: 1, gain: 1, guard: new Float32Array(6000) } };
  const c = (kind, a, b) => ({ kind, a, b, sev: 2 }), got = await judge(snd, [c('quiet', 10, 12), c('quiet', 20, 22), c('quiet', 30, 32), c('loud', 40, 41), c('laugh', 50, 52), c('cough', 5, 6)], { echo: 100, keep: 0, balance: 0, method: 'new' });
  assert.deepEqual(got.map((x) => (x.sev >= 1 ? 'fewer' : x.sev >= 0 ? 'more' : '-')), ['-', 'fewer', 'more', 'fewer', '-', 'fewer']);
}
// Written times (F-058)
for (const [text, want] of [['19:43', 1183], ['1:02:03', 3723], ['19:43.5', 1183.5], ['19:43,5', 1183.5], ['1943', 1183], ['130', 90], ['10203', 3723], ['19.43', 1183], ['45', 45], ['45.5', 45.5], [' 0:07 ', 7], ['', null], ['abc', null], ['19:75', null], ['1:99:00', null], ['-5', null]]) assert.equal(parseTime(text), want, text);
// Share of the talk per voice (F-053): voice 1 talks 0-30 s, voice 2 30-40 s, both 40-44 s, then a pause
const { talkShare } = await import('../js/engine/share.js');
{
  const vadIn = new Float32Array(1875).map((_, k) => (k * 0.032 < 44 ? 0.9 : 0.1)), dn = new Float32Array(1200).map((_, k) => (k < 600 ? 12 : k < 800 ? -12 : 0));
  const near = (v, want) => assert.ok(Math.abs(v - want) < 0.01, `${v} is not ${want}`), g = { vadIn, dn };
  near(talkShare(g, [[0, 60]]), 32 / 44);
  near(talkShare(g, [[30, 60], [0, 10]]), 12 / 24);                     // cut and moved
  near(talkShare(g, [[0, 60]], [{ a: 0, b: 30 }]), 2 / 14);             // silenced
  assert.equal(talkShare(g, [[45, 60]]), null);
  assert.equal(talkShare({ ...g, shared: { two: false } }, [[0, 60]]), null);
}
// Lost voices (F-054): two voices with their own delay between the mics. The second is gone at 20-21 s while the first
// goes on, and everything is 2 dB lower throughout, which is not a loss.
{
  const { findLost } = await import('../js/engine/lost.js'), { pickFlags, lostCandidates } = await import('../js/engine/flags.js');
  const SR = 48000, n = SR * 60, lag = [-27, 2]; let seed = 1;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const voice = (rate) => { const y = new Float32Array(n + 64); let a = 0, b = 0; for (let i = 0; i < y.length; i++) { const r = rnd(); a += 0.25 * (r - a); b += 0.03 * (a - b); y[i] = (a - b) * (0.55 + 0.45 * Math.sin(2 * Math.PI * rate * i / SR)); } return y; };
  const v = [voice(3.1), voice(4.3)], at = (y, i) => y[i + 32] ?? 0, x = [new Int16Array(n), new Int16Array(n)], mix = new Float32Array(n), fin = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR, on = [t % 6 < 4 ? 1 : 0, t % 6 >= 3 || (t >= 19.5 && t < 21.5) ? 1 : 0];
    for (let k = 0; k < 2; k++) {
      const s = on[k] * at(v[k], i); mix[i] += s; fin[i] += s * 0.8 * (k === 1 && t >= 20 && t < 21 ? 0.15 : 1);
      x[1][i] += 8000 * s; x[0][i] += 8000 * on[k] * at(v[k], i - lag[k]);
    }
  }
  const got = await findLost({ length: n, x, vad: new Float32Array(n / 1536).fill(0.9), lags: [-28.5, 0.5], mix: (a, b) => mix.subarray(a, b), fin: (a, b) => fin.subarray(a, b) });
  assert.ok(got.length === 1 && Math.abs(got[0].a - 20) < 0.25 && Math.abs(got[0].b - 21) < 0.25 && got[0].score > 0.7, JSON.stringify(got));
  // Listed under Fewer as a place of its own, while loud, quiet and laughter are under More only (B-059)
  const c = [...lostCandidates(got), { kind: 'laugh', a: 20.2, b: 21, sev: 3 }, { kind: 'quiet', a: 40, b: 41, sev: 3 }, { kind: 'cough', a: 50, b: 51, sev: 1 }];
  assert.deepEqual(pickFlags(c, 'fewer').map((f) => f.kind), ['lost', 'cough']);
  assert.deepEqual(pickFlags(c, 'more').map((f) => f.kind).sort(), ['cough', 'laugh', 'lost', 'quiet']);
}
console.log('OK');
