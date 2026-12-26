// The edit list: start, end, cuts, sound settings and local adjustments, with undo and redo.
// Nothing touches the audio itself.

import { DEFAULTS } from './engine/mix.js';

const MIN_KEEP = 0.5;
const MIN_CUT = 0.02;

export class Edits {
  constructor(duration) {
    this.duration = duration;
    this.state = { start: 0, end: duration, cuts: [], sound: { ...DEFAULTS }, adj: [] };
    this.liveBefore = null;
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
  }
  on(fn) { this.listeners.add(fn); }
  emit() { for (const fn of this.listeners) fn(); }
  snapshot() { return JSON.stringify(this.state); }

  normalize(s) {
    const d = this.duration;
    s.end = Math.min(d, Math.max(MIN_KEEP, s.end));
    s.start = Math.max(0, Math.min(s.start, s.end - MIN_KEEP));
    const cuts = s.cuts
      .map(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(d, Math.max(a, b))])
      .filter(([a, b]) => b - a >= MIN_CUT)
      .sort((x, y) => x[0] - y[0]);
    const merged = [];
    for (const c of cuts) {
      const last = merged[merged.length - 1];
      if (last && c[0] <= last[1] + 0.01) last[1] = Math.max(last[1], c[1]);
      else merged.push([c[0], c[1]]);
    }
    s.cuts = merged;
    s.sound.echo = Math.max(0, Math.min(100, s.sound.echo));
    s.sound.balance = Math.max(-6, Math.min(6, s.sound.balance));
    s.sound.keep = Math.max(0, Math.min(50, s.sound.keep));
    s.sound.method = s.sound.method === 'previous' ? 'previous' : 'new';
    s.adj = s.adj
      .map((r) => ({ ...r, a: Math.max(0, r.a), b: Math.min(d, r.b) }))
      .filter((r) => r.b - r.a >= 0.2)
      .sort((x, y) => x.a - y.a);
    return s;
  }

  commit(mutate) {
    this.endLive();
    const before = this.snapshot();
    const next = JSON.parse(before);
    mutate(next);
    this.normalize(next);
    if (JSON.stringify(next) === before) return false;
    this.undoStack.push(before);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.state = next;
    this.emit();
    return true;
  }
  undo() {
    this.endLive();
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    this.state = JSON.parse(this.undoStack.pop());
    this.emit();
    return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    this.state = JSON.parse(this.redoStack.pop());
    this.emit();
    return true;
  }

  /** Change something continuously (a slider being dragged); one undo step when endLive() is called. */
  live(mutate) {
    if (!this.liveBefore) this.liveBefore = this.snapshot();
    mutate(this.state);
    this.normalize(this.state);
    this.emit();
  }
  endLive() {
    if (!this.liveBefore) return;
    const before = this.liveBefore;
    this.liveBefore = null;
    if (before === this.snapshot()) return;
    this.undoStack.push(before);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.emit();
  }

  setStart(t) { return this.commit((s) => { s.start = t; }); }
  setEnd(t) { return this.commit((s) => { s.end = t; }); }
  addCut(a, b) { return this.commit((s) => { s.cuts.push([a, b]); }); }
  removeCut(i) { return this.commit((s) => { s.cuts.splice(i, 1); }); }
  addAdj(r) {
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    this.commit((s) => { s.adj.push({ level: 0, echo: 0, orig: 0, ...r, id }); });
    return id;
  }
  removeAdj(id) { return this.commit((s) => { s.adj = s.adj.filter((r) => r.id !== id); }); }
  resetSound() { return this.commit((s) => { s.sound = { ...DEFAULTS }; }); }

  /** The parts that are kept, in order. */
  segments() {
    const { start, end, cuts } = this.state;
    const out = [];
    let t = start;
    for (const [a, b] of cuts) {
      if (b <= t) continue;
      if (a >= end) break;
      if (a > t) out.push([t, Math.min(a, end)]);
      t = Math.max(t, b);
    }
    if (t < end) out.push([t, end]);
    return out;
  }
  keptDuration() { return this.segments().reduce((s, [a, b]) => s + b - a, 0); }
  /** Cuts that lie inside the kept range, i.e. that remove something. */
  activeCuts() {
    const { start, end } = this.state;
    return this.state.cuts.map((c, i) => ({ a: c[0], b: c[1], i })).filter((c) => c.b > start && c.a < end);
  }
}

export function fmtTime(t, precise = false) {
  if (!isFinite(t)) return '–';
  t = Math.max(0, t);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60);
  const s = precise ? (t % 60).toFixed(1).padStart(4, '0') : String(Math.floor(t % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
