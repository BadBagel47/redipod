// The edit list: start, end, cuts, silences, sound settings and local adjustments, with undo and redo.
// Nothing touches the audio itself.

import { DEFAULTS } from './engine/mix.js';

const MIN_KEEP = 0.5;
const MIN_CUT = 0.02;

export class Edits {
  constructor(duration) {
    this.duration = duration;
    // cuts: [from, to, tag] (tag 'pause' = made by Shorten pauses). gaps: silence put in at time t.
    // moves: section [a, b] played right before what is at recording time `to`, in the order they were made.
    // tail: seconds of silence at the end in all, or null to follow the export preset.
    this.state = { start: 0, end: duration, cuts: [], sound: { ...DEFAULTS }, adj: [], gaps: [], tail: null, moves: [] };
    this.defaultTail = 2;
    this.soundEnd = (before) => before;   // where the last sound before a time ends, set by the app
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
      .map(([a, b, tag]) => [Math.max(0, Math.min(a, b)), Math.min(d, Math.max(a, b)), tag])
      .filter(([a, b]) => b - a >= MIN_CUT)
      .sort((x, y) => x[0] - y[0]);
    const merged = [];
    for (const c of cuts) {
      const last = merged[merged.length - 1];
      if (last && c[0] <= last[1] + 0.01) { last[1] = Math.max(last[1], c[1]); if (last[2] !== c[2]) last.length = 2; }
      else merged.push(c[2] ? [c[0], c[1], c[2]] : [c[0], c[1]]);
    }
    s.cuts = merged;
    s.sound.echo = Math.max(0, Math.min(100, s.sound.echo));
    s.sound.balance = Math.max(-6, Math.min(6, s.sound.balance));
    s.sound.keep = Math.max(0, Math.min(50, s.sound.keep));
    s.sound.method = s.sound.method === 'previous' ? 'previous' : 'new';
    s.tail = s.tail == null ? null : Math.round(Math.max(0, Math.min(30, s.tail)) * 10) / 10;
    s.gaps = (s.gaps || []).map((g) => ({ ...g, t: Math.max(0, Math.min(d, g.t)), len: Math.round(Math.max(0.1, Math.min(60, g.len)) * 10) / 10 })).sort((x, y) => x.t - y.t);
    s.moves = (s.moves || []).filter((m) => m.b - m.a >= 0.05 && (m.to <= m.a || m.to >= m.b));
    s.adj = s.adj
      .map((r) => ({ ...r, a: Math.max(0, r.a), b: Math.min(d, r.b) }))
      .filter((r) => r.b - r.a >= (r.mute ? 0.02 : 0.2))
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
  /** Silence of `len` seconds at time t; inside a cut it goes where the cut starts. */
  addGap(t, len = 1) {
    const c = this.state.cuts.find(([a, b]) => t > a && t < b), id = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    this.commit((s) => { s.gaps.push({ id, t: c ? c[0] : t, len }); });
    return id;
  }
  removeGap(id) { return this.commit((s) => { s.gaps = s.gaps.filter((g) => g.id !== id); }); }
  /** Plays [a, b] right before what is at time `to`. Returns its id, or null when it is already there. */
  addMove(a, b, to) {
    const { start, end, cuts } = this.state, c = cuts.find(([p, q]) => to > p && to < q), id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    to = Math.max(start, Math.min(end, c ? c[0] : to));
    if (to > a && to < b) return null;
    const before = JSON.stringify(this.order());
    const next = new Edits(this.duration);
    next.state = { ...this.state, moves: [...this.state.moves, { id, a, b, to }] };
    if (JSON.stringify(next.order()) === before) return null;
    this.commit((s) => { s.moves.push({ id, a, b, to }); });
    return id;
  }
  /** Puts one section back; everything done since stays. */
  removeMove(id) { return this.commit((s) => { s.moves = s.moves.filter((m) => m.id !== id); }); }
  addMute(a, b) { return this.addAdj({ a, b, mute: true }); }
  /** Replaces the cuts made by an earlier Shorten pauses. */
  setPauseCuts(list) { return this.commit((s) => { s.cuts = s.cuts.filter((c) => c[2] !== 'pause').concat(list.map(([a, b]) => [a, b, 'pause'])); }); }
  setTail(v) { return this.commit((s) => { s.tail = v; }); }
  removeAdj(id) { return this.commit((s) => { s.adj = s.adj.filter((r) => r.id !== id); }); }
  resetSound() { return this.commit((s) => { s.sound = { ...DEFAULTS }; }); }

  /** The whole recording as [from, to] in the order it is played: moved sections (F-037) are taken out and put in again. */
  order() {
    let r = [[0, this.duration]];
    for (const m of this.state.moves) {
      const sec = [], rest = [];
      for (const [s, e] of r) {
        if (s < m.a) rest.push([s, Math.min(e, m.a)]);
        if (e > m.a && s < m.b) sec.push([Math.max(s, m.a), Math.min(e, m.b)]);
        if (e > m.b) rest.push([Math.max(s, m.b), e]);
      }
      let k = rest.findIndex(([s, e]) => m.to >= s && m.to < e);
      if (k >= 0) { const [s, e] = rest[k]; if (m.to > s) { rest.splice(k, 1, [s, m.to], [m.to, e]); k++; } } else k = rest.findIndex(([, e]) => e === m.to) + 1 || -1;
      if (k < 0 || !sec.length) continue;   // the target is inside the section itself
      rest.splice(k, 0, ...sec);
      r = rest.reduce((o, x) => { const l = o[o.length - 1]; if (l && l[1] === x[0]) l[1] = x[1]; else o.push([...x]); return o; }, []);
    }
    return r;
  }
  /** The parts of the recording that are kept, in the order they are played, without the ending worked out by tailInfo(). */
  parts() {
    const { start, end, cuts } = this.state, out = [];
    for (const [s, e] of this.order()) {
      let t = Math.max(start, s);
      const stop = Math.min(end, e);
      for (const [a, b] of cuts) {
        if (b <= t) continue;
        if (a >= stop) break;
        if (a > t) out.push([t, a]);
        t = Math.max(t, b);
      }
      if (t < stop) out.push([t, stop]);
    }
    return out;
  }
  /**
   * The ending. The silence is counted from where the sound ends, so quiet already in the recording is part of
   * it: only what is missing is added, and what is too much is left out. The rest of the room fades out.
   * Returns { from: sound ends, end: recording stops, fade, add: silence put after it, total, at: the end point }.
   */
  tailInfo() {
    const p = this.parts(), last = p[p.length - 1], total = this.state.tail ?? this.defaultTail;
    if (!last) return { from: 0, end: 0, fade: 0, add: 0, total, at: 0 };
    const [a, at] = last;
    if (total <= 0) return { from: at, end: at, fade: 0.6, add: 0, total: 0, at };
    const from = Math.max(a, Math.min(at, this.soundEnd(at, a))), lead = Math.max(0.35, Math.min(0.95, total));
    const end = Math.min(at, from + lead), room = end - from;
    return { from, end, fade: room >= 0.3 ? Math.min(0.6, room * 0.65) : Math.min(0.6, end - a), add: Math.max(0, total - room), total, at };
  }
  /** Everything that is heard, in order: { a, b } from the recording, or { gap: seconds, t, id } (id 'tail' at the end). */
  timeline() {
    const p = this.parts(), out = [], tail = this.tailInfo();
    if (!p.length) return out;
    // Each silence belongs to the part that is playing at its time, or follows the last part before it
    const here = p.map(() => ({ at: [], after: [] })), first = [];
    for (const g of this.activeGaps()) {
      let n = p.findIndex(([a, b]) => g.t >= a && g.t < b);
      if (n >= 0) { here[n].at.push(g); continue; }
      p.forEach(([, b], k) => { if (b <= g.t && (n < 0 || b > p[n][1])) n = k; });
      if (n >= 0) here[n].after.push(g); else first.push(g);
    }
    const put = (g) => out.push({ gap: g.len, t: g.t, id: g.id });
    first.forEach(put);
    p.forEach(([a, b0], n) => {
      const b = n === p.length - 1 ? Math.max(a + 0.01, tail.end) : b0;
      let t = a;
      for (const g of here[n].at) { const at = Math.min(b, Math.max(t, g.t)); if (at > t) out.push({ a: t, b: at }); put(g); t = at; }
      if (b > t) out.push({ a: t, b });
      here[n].after.forEach(put);
    });
    if (tail.add > 0.005) out.push({ gap: tail.add, t: tail.at, id: 'tail' });
    return out;
  }
  /**
   * Where recording time t (off = seconds into a silence there) is in timeline(): { i, s, pos }, where s is the
   * time to play from and pos the time in the finished episode. In a removed part it is what comes after it.
   */
  locate(t, off = 0) {
    const line = this.timeline(), { start, end } = this.state;
    let pos = 0, i = -1, s = t, next = null;
    const starts = line.map((x) => { const v = pos; pos += x.gap ?? x.b - x.a; return v; });
    i = line.findIndex((x) => x.gap != null && x.t === t && (x.id !== 'tail' || off > 0));
    if (i >= 0) return { i, s, pos: starts[i] + Math.min(off, line[i].gap), line };
    i = line.findIndex((x) => x.gap == null && t >= x.a && t < x.b);
    if (i >= 0) return { i, s, pos: starts[i] + t - line[i].a, line };
    if (t < start) return { i: 0, s: line[0]?.a ?? line[0]?.t ?? 0, pos: 0, line };
    if (t < end) line.forEach((x, k) => { if (x.gap == null && x.a >= t && (next == null || x.a < line[next].a)) next = k; });
    if (next == null) { const tail = line.findIndex((x) => x.id === 'tail'); return tail >= 0 ? { i: tail, s: line[tail].t, pos: starts[tail], line } : { i: line.length, s: t, pos, line }; }
    return { i: next, s: line[next].a, pos: starts[next], line };
  }
  /** The opposite: what is heard at `pos` seconds into the finished episode, { t, off }. */
  whereIs(pos) {
    let x = null;
    for (x of this.timeline()) {
      const len = x.gap ?? x.b - x.a;
      if (pos < len) return x.gap != null ? { t: x.t, off: Math.max(0, pos) } : { t: x.a + Math.max(0, pos), off: 0 };
      pos -= len;
    }
    return x ? (x.gap != null ? { t: x.t, off: x.gap } : { t: x.b, off: 0 }) : { t: 0, off: 0 };
  }
  /** Silences put in between the start and the end point. */
  activeGaps() { return this.state.gaps.filter((g) => g.t >= this.state.start && g.t <= this.state.end); }
  /** Only the parts from the recording. */
  segments() { return this.timeline().filter((x) => x.gap == null).map((x) => [x.a, x.b]); }
  keptDuration() { return this.timeline().reduce((s, x) => s + (x.gap ?? x.b - x.a), 0); }
  /** Cuts that lie inside the kept range, i.e. that remove something. */
  activeCuts() {
    const { start, end } = this.state;
    return this.state.cuts.map((c, i) => ({ a: c[0], b: c[1], pause: c[2] === 'pause', i })).filter((c) => c.b > start && c.a < end);
  }
}

/**
 * A written time in seconds, or null: 19:43, 1:02:03 or 19:43.5. Phone keypads have no colon, so 1943 and 19.43
 * are 19:43 too, while 45 is 45 seconds and 45.5 is 45.5 seconds.
 */
export function parseTime(text) {
  let s = String(text).trim().replace(',', '.');
  if (/^\d{1,3}\.\d\d$/.test(s)) s = s.replace('.', ':');
  else if (/^\d{3,6}$/.test(s)) s = s.replace(/(\d\d)$/, ':$1').replace(/^(\d+)(\d\d):/, (m, h, mm) => (h ? `${h}:${mm}:` : m));
  const m = /^(?:(?:(\d+):)?(\d+):)?(\d+(?:\.\d*)?)$/.exec(s);
  if (!m) return null;
  const [h, min, sec] = [m[1], m[2], m[3]].map((v) => Number(v || 0));
  if ((m[2] && sec >= 60) || (m[1] && min >= 60)) return null;
  return h * 3600 + min * 60 + sec;
}

export function fmtTime(t, precise = false) {
  if (!isFinite(t)) return '–';
  t = Math.max(0, t);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60);
  const s = precise ? (t % 60).toFixed(1).padStart(4, '0') : String(Math.floor(t % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
