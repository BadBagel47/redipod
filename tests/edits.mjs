// The edit list without a browser: silences, the ending, shortened pauses, undo. Run: node tests/edits.mjs
import assert from 'node:assert/strict';
import { Edits } from '../js/edits.js';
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
// Shortened pauses: replaced by the next run, one can be restored, other cuts are left alone
e = make(); e.addCut(5, 6); e.setPauseCuts([[60, 61], [70, 71]]); e.setPauseCuts([[60, 61], [75, 76]]);
assert.deepEqual(e.activeCuts().map((c) => [c.a, c.pause]), [[5, false], [60, true], [75, true]]);
e.removeCut(1); assert.deepEqual(e.activeCuts().map((c) => c.a), [5, 75]);
e.undo(); assert.equal(e.activeCuts().length, 3);
// Projects saved before these features
const old = e.normalize({ start: 1, end: 50, cuts: [[2, 3]], sound: { echo: 100, balance: 0, keep: 0 }, adj: [] });
assert.deepEqual([old.gaps, old.tail, old.sound.method], [[], null, 'new']);

// Chat 0–8 s, silence, episode from 12 s with a 2 s pause at 30 s, sound ends at 95 s of 100
const talk = (t) => (t < 8 || (t >= 12 && t < 30) || (t >= 32 && t < 95));
const d = [0, 1].map(() => new Float32Array(2000).map((_, k) => (talk(k * 0.05) ? -30 : -70))), vad = new Float32Array(3125).map((_, k) => (talk(k * 0.032) ? 0.9 : 0.05));
assert.deepEqual(findPauses(d, vad, 1.5, 100).map(([a, b]) => [Math.round(a), Math.round(b)]), [[8, 12], [30, 32], [95, 100]]);
assert.deepEqual(startCandidates(d, vad, 100).map((c) => Math.round(c.t)), [12, 32]);
assert.ok(Math.abs(soundEnd(d, vad)(100) - 95) < 0.1);
console.log('OK');
