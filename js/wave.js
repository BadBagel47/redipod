// Waveform with zoom, trimming, selection and cuts, plus the whole-episode overview strip.
import { RATE, BIN } from './audio.js';
import { fmtTime } from './edits.js';
import { keepRows } from './keep.js';

const HANDLE_HIT = 12, TOUCH_HIT = 22;
const MIN_SPAN = 2;

export class WaveView {
  constructor(el, an, edits, duration, hooks) {
    Object.assign(this, el);
    this.an = an;
    this.edits = edits;
    this.duration = duration;
    this.hooks = hooks;
    this.fold = false;
    this.selection = null;
    this.drag = null;
    this.playhead = 0;
    this.viewStart = 0;
    this.viewEnd = duration;
    this.flags = [];
    this.readColors();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { this.readColors(); this.draw(); });
    new ResizeObserver(() => this.draw()).observe(this.wrap);
    this.bindMain();
    this.bindOverview();
  }

  readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    this.col = { v1: v('--voice-1'), v2: v('--voice-2'), shade: v('--shade'), accent: v('--accent'), cut: v('--cut'),
      cutSoft: v('--cut-soft'), playhead: v('--playhead'), muted: v('--muted'), line: v('--line-strong'), adj: v('--adj'), gap: v('--gap'), move: v('--move'),
      quiet: v('--flag-quiet'), loud: v('--flag-loud'), bang: v('--flag-loud'), cough: v('--flag-cough'), lost: v('--flag-lost'), laugh: v('--flag-laugh'), custom: v('--adj') };
  }

  // Axis: the source timeline, with cuts left out when folded and with room for silences that were put in.
  hidden() { return this.fold ? this.edits.state.cuts : []; }
  /** Silences on the axis: { t, len, id }, the ending last. */
  blocks() {
    const { add, at } = this.edits.tailInfo();
    const out = this.edits.activeGaps().map((g) => ({ t: g.t, len: g.len, id: g.id }));
    if (add > 0.005) out.push({ t: at, len: add, id: 'tail' });
    return out;
  }
  /**
   * The axis as pieces from left to right: { x, len, t, run } from the recording and { x, len, t, run, block } for
   * silences. A run is a stretch that is whole in the recording; there are more than one when a section was moved.
   */
  spans() {
    if (this._spans) return this._spans;
    const runs = this.edits.order(), cuts = this.hidden(), blocks = this.blocks(), out = [];
    let x = 0;
    const piece = (t, len, run) => { if (len > 1e-9) { out.push({ x, len, t, run }); x += len; } };
    runs.forEach(([s, e], run) => {
      const ev = cuts.filter(([a, b]) => b > s && a < e).map(([a, b]) => ({ t: Math.max(s, a), to: Math.min(e, b) }));
      for (const b of blocks) {
        const last = run === runs.length - 1;
        if (b.id === 'tail' ? b.t > s && b.t <= e : b.t >= s && (b.t < e || (last && b.t === e))) ev.push({ t: b.t, block: b });
      }
      ev.sort((p, q) => p.t - q.t || (p.block ? -1 : 1));
      let t = s;
      for (const v of ev) {
        if (v.t > t) { piece(t, v.t - t, run); t = v.t; }
        if (v.block) { out.push({ x, len: v.block.len, t: v.t, run, block: v.block }); x += v.block.len; } else t = Math.max(t, v.to);
      }
      piece(t, e - t, run);
    });
    if (!out.length) out.push({ x: 0, len: this.duration, t: 0, run: 0 });
    out.total = out[out.length - 1].x + out[out.length - 1].len;
    out.runs = runs;
    return (this._spans = out);
  }
  axisLength() { return this.spans().total; }
  /** Axis position of recording time t; off = seconds into a silence placed there. */
  toAxis(t, off = 0) {
    const s = this.spans();
    let next = null;
    for (const p of s) {
      if (p.block) { if (p.t === t && (p.block.id !== 'tail' || off > 0)) return p.x + Math.min(off, p.len); continue; }
      if (t >= p.t && t < p.t + p.len) return p.x + (t - p.t);
      if (p.t > t && (!next || p.t < next.t)) next = p;
    }
    if (next) return next.x;
    return this.toAxisEnd(t);
  }
  /** The same for the end of a stretch: right after the sound before t. */
  toAxisEnd(t) {
    let near = null;
    for (const p of this.spans()) {
      if (p.block) continue;
      if (t > p.t && t <= p.t + p.len) return p.x + (t - p.t);
      if (p.t + p.len <= t && (!near || p.t > near.t)) near = p;
    }
    return near ? near.x + near.len : 0;
  }
  /** Where [a, b] of the recording is on the axis: one or more [x0, x1]. */
  ranges(a, b) {
    const out = [];
    for (const p of this.spans()) {
      if (p.block || p.t >= b || p.t + p.len <= a) continue;
      const x0 = p.x + Math.max(0, a - p.t), x1 = p.x + Math.min(p.len, b - p.t), l = out[out.length - 1];
      if (l && Math.abs(l[1] - x0) < 1e-6) l[1] = x1; else out.push([x0, x1]);
    }
    return out;
  }
  /** The same in pixels, only what is in view. */
  rangesX(a, b) {
    const w = this.wrap.clientWidth;
    return this.ranges(a, b).map((r) => r.map((v) => this.axisToX(v))).filter(([p, q]) => q >= 0 && p <= w);
  }
  /** What is at an axis position: { t, off, block, run }. */
  at(x) {
    const s = this.spans();
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m].x <= x) lo = m; else hi = m - 1; }
    const p = s[lo], d = Math.max(0, Math.min(p.len, x - p.x));
    return p.block ? { t: p.t, off: d, block: p.block, run: p.run } : { t: p.t + d, off: 0, block: null, run: p.run };
  }
  toSource(x) { return Math.min(this.duration, this.at(x).t); }
  /** Pixel range of a silence. */
  blockX(b) { const p = this.spans().find((s) => s.block?.id === b.id); return p ? [this.axisToX(p.x), this.axisToX(p.x + p.len)] : [0, 0]; }

  setFold(on) {
    const mid = this.toSource((this.viewStart + this.viewEnd) / 2), span = this.viewEnd - this.viewStart;
    this.fold = on;
    this._spans = null;
    this.centerOn(mid, span);
  }
  centerOn(t, span = this.viewEnd - this.viewStart) {
    this._spans = null;
    const len = this.axisLength();
    span = Math.max(MIN_SPAN, Math.min(len, span));
    let s = this.toAxis(t) - span / 2;
    s = Math.max(0, Math.min(len - span, s));
    this.viewStart = s; this.viewEnd = s + span;
    this.draw();
  }
  zoom(factor, anchorX = null) {
    const span = this.viewEnd - this.viewStart, len = this.axisLength();
    const ns = Math.max(MIN_SPAN, Math.min(len, span / factor));
    const ax = anchorX == null ? this.toAxis(this.playhead) : anchorX;
    const rel = span ? (ax - this.viewStart) / span : 0.5;
    let s = ax - rel * ns;
    s = Math.max(0, Math.min(len - ns, s));
    this.viewStart = s; this.viewEnd = s + ns;
    this.draw();
  }
  pan(dAxis) {
    const span = this.viewEnd - this.viewStart, len = this.axisLength();
    const s = Math.max(0, Math.min(len - span, this.viewStart + dAxis));
    this.viewStart = s; this.viewEnd = s + span;
    this.draw();
  }
  follow(t, off = 0) {
    const a = this.toAxis(t, off), span = this.viewEnd - this.viewStart;
    if (a > this.viewEnd - span * 0.02 || a < this.viewStart) { const s = Math.max(0, Math.min(this.axisLength() - span, a - span * 0.05)); this.viewStart = s; this.viewEnd = s + span; }
  }

  xToAxis(x) { return this.viewStart + (x / this.wrap.clientWidth) * (this.viewEnd - this.viewStart); }
  axisToX(a) { return ((a - this.viewStart) / (this.viewEnd - this.viewStart)) * this.wrap.clientWidth; }
  xToTime(x) { return this.toSource(this.xToAxis(x)); }
  /** Pixel of recording time t, as the start of what follows. */
  timeToX(t) { return this.axisToX(this.toAxis(t)); }

  /** The next click places this part, or null to stop. */
  setPlacing(p) {
    this.placing = p; this.placeX = null;
    this.wrap.classList.toggle('placing', !!p);
    this.draw();
  }

  setSelection(sel) {
    this.selection = sel && sel[1] - sel[0] >= 0.02 ? sel : null;
    this.draw();
    this.hooks.onSelection?.(this.selection);
  }
  /** The adjusted or silenced part at recording time t; the shortest one where they overlap. */
  adjAt(t) { return this.edits.state.adj.filter((r) => t >= r.a && t < r.b).sort((p, q) => (p.b - p.a) - (q.b - q.a))[0] || null; }
  /** Pixels of the selection's two edges. */
  selX() { return [this.timeToX(this.selection[0]), this.axisToX(this.toAxisEnd(this.selection[1]))]; }
  /** The selection when one edge (0 or 1) is dragged to pixel x. It stays within a stretch that is whole in the recording. */
  dragEdge([a, b], edge, x) {
    const { runs } = this.spans(), fixed = edge ? a : b;
    const i = runs.findIndex(([s, e]) => (edge ? fixed >= s && fixed < e : fixed > s && fixed <= e)), run = runs[i];
    if (!run) return [a, b];
    const p = this.at(this.xToAxis(x)), t = p.run === i ? p.t : p.run < i ? run[0] : run[1];
    return [Math.min(fixed, t), Math.max(fixed, t)];
  }

  // ------------------------------------------------------------ drawing
  sizeCanvas(c, w, h) {
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  }

  barHeight(a) {
    if (a <= 0) return 0;
    const db = 20 * Math.log10(a);
    return Math.max(0, Math.min(1, (db + 54) / 54));
  }

  draw() {
    // A view of the whole episode keeps showing all of it when silence is added or removed
    const all = this._spans && this.viewStart < 1e-6 && this.viewEnd > this._spans.total - 1e-3 && this.drag?.kind !== 'block';
    this._spans = null;
    if (all) this.viewEnd = this.axisLength();
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => { this.pending = 0; this.paint(); });
  }
  /** The whole episode is in view. */
  showsAll() { return this.viewStart < 1e-6 && this.viewEnd > this.axisLength() - 1e-3; }

  paint() {
    const w = this.wrap.clientWidth, h = this.wrap.clientHeight;
    if (!w || !h) return;
    this.hooks.onView?.(this.showsAll());
    const g = this.sizeCanvas(this.canvas, w, h);
    g.clearRect(0, 0, w, h);
    const { peakL, peakR, voiceBias, stereo } = this.an;
    const mid = h / 2, half = h / 2 - 10;
    const spp = (this.viewEnd - this.viewStart) / w;
    const barW = spp * RATE / BIN < 1 ? Math.max(1, Math.floor((BIN / RATE) / spp) - 1) : 1;
    const step = Math.max(1, barW + (barW > 1 ? 1 : 0));
    const runs = { v1: [], v2: [] };
    for (let x = 0; x < w; x += step) {
      const p = this.at(this.xToAxis(x));
      if (p.block) continue;
      const t0 = p.t, t1 = t0 + step * spp;
      const i0 = Math.floor(t0 * RATE / BIN), i1 = Math.max(i0 + 1, Math.ceil(t1 * RATE / BIN));
      let l = 0, r = 0;
      for (let i = i0; i < i1 && i < peakL.length; i++) { if (peakL[i] > l) l = peakL[i]; if (peakR[i] > r) r = peakR[i]; }
      const amp = Math.max(l, r);
      const bh = Math.max(1, this.barHeight(amp) * half);
      (!stereo || l >= r / voiceBias ? runs.v1 : runs.v2).push(x, mid - bh, barW, bh * 2);
    }
    for (const [k, list] of Object.entries(runs)) {
      g.fillStyle = this.col[k];
      g.beginPath();
      for (let i = 0; i < list.length; i += 4) g.rect(list[i], list[i + 1], list[i + 2], list[i + 3]);
      g.fill();
    }

    const { start, end } = this.edits.state;
    const ts = this.dragValue('start') ?? start, te = this.dragValue('end') ?? end;
    // Trimmed parts
    const fill = (a, b) => { for (const [x0, x1] of this.rangesX(a, b)) g.fillRect(x0, 0, x1 - x0, h); };
    const xs = this.timeToX(ts), xe = this.axisToX(this.toAxisEnd(te)), tail = this.edits.tailInfo(), blocks = this.blocks();
    g.fillStyle = this.col.shade;
    if (ts > 0) fill(0, ts);
    if (te < this.duration) fill(te, this.duration);
    // Quiet recording after the fade-out is left out
    if (tail.end < tail.at - 0.01) fill(tail.end, tail.at);
    // Moved sections
    for (const m of this.edits.state.moves) {
      g.fillStyle = this.col.move;
      for (const [x0, x1] of this.rangesX(m.a, m.b)) { g.globalAlpha = 0.08; g.fillRect(x0, 0, x1 - x0, h); g.globalAlpha = 1; g.fillRect(x0, 0, x1 - x0, 4); g.fillRect(x0 - 0.5, 0, 1, h); g.fillRect(x1 - 0.5, 0, 1, h); }
    }
    if (this.placing) { g.fillStyle = this.col.move; g.globalAlpha = 0.25; fill(this.placing.a, this.placing.b); g.globalAlpha = 1; }
    // Silences
    for (const b of blocks) {
      const [a, e] = this.blockX(b);
      if (e < 0 || a > w) continue;
      g.fillStyle = this.col.gap; g.globalAlpha = 0.14; g.fillRect(a, 0, e - a, h); g.globalAlpha = 1;
      g.fillRect(a, mid - 0.5, e - a, 1);
      g.fillRect(e - 1.5, 0, 3, h);
      g.beginPath(); g.roundRect(e - 10, mid - 16, 10, 32, 4); g.fill();
    }
    // Cuts (shown mode)
    if (!this.fold) {
      for (const c of this.edits.activeCuts()) for (const [a, b] of this.rangesX(c.a, c.b)) {
        g.fillStyle = this.col.shade;
        g.fillRect(a, 0, b - a, h);
        g.save();
        g.beginPath(); g.rect(a, 0, b - a, h); g.clip();
        g.strokeStyle = this.col.cut; g.globalAlpha = 0.35; g.lineWidth = 2;
        for (let d = -h; d < b - a + h; d += 12) { g.beginPath(); g.moveTo(a + d, h); g.lineTo(a + d + h, 0); g.stroke(); }
        g.restore();
        g.fillStyle = this.col.cut;
        g.fillRect(a - 1, 0, 2, h); g.fillRect(b - 1, 0, 2, h);
      }
    }
    // Local adjustments
    for (const r of this.edits.state.adj) for (const [a, b] of this.rangesX(r.a, r.b)) {
      if (r.mute) { g.fillStyle = this.col.gap; g.globalAlpha = 0.3; g.fillRect(a, 0, Math.max(2, b - a), h); g.globalAlpha = 1; g.fillRect(a, h - 4, Math.max(2, b - a), 4); continue; }
      g.fillStyle = this.col.adj;
      g.globalAlpha = 0.1; g.fillRect(a, 0, b - a, h);
      g.globalAlpha = 0.9; g.fillRect(a, h - 4, b - a, 4);
      g.globalAlpha = 0.7;
      for (let y = 0; y < h; y += 8) { g.fillRect(a, y, 1, 4); g.fillRect(b - 1, y, 1, 4); }
      g.globalAlpha = 1;
    }
    // Selection
    if (this.selection) for (const [a, b] of this.rangesX(this.selection[0], this.selection[1])) {
      g.fillStyle = this.col.accent; g.globalAlpha = 0.18; g.fillRect(a, 0, b - a, h); g.globalAlpha = 1;
      g.fillRect(a - 1, 0, 2, h); g.fillRect(b - 1, 0, 2, h);
    }
    if (this.selection) for (const x of this.selX()) {
      if (x < -4 || x > w + 4) continue;
      g.fillStyle = this.col.accent;
      g.beginPath(); g.roundRect(x - 4, mid - 15, 8, 30, 4); g.fill();
    }
    // Trim handles
    g.fillStyle = this.col.accent;
    for (const x of [xs, xe]) {
      if (x < -4 || x > w + 4) continue;
      g.fillRect(x - 1.5, 0, 3, h);
      const tab = x === xs ? x : x - 10;
      g.beginPath(); g.roundRect(tab, mid - 22, 10, 44, 4); g.fill();
    }
    // Playhead
    const px = this.axisToX(this.toAxis(this.playhead, this.playheadOff || 0));
    if (px >= 0 && px <= w) { g.fillStyle = this.col.playhead; g.fillRect(px - 1, 0, 2, h); }

    if (this.placing && this.placeX != null) { g.fillStyle = this.col.move; g.fillRect(this.placeX - 1.5, 0, 3, h); }

    this.paintOverlay(w);
    this.paintRuler(w);
    this.paintOverview();
  }

  paintOverlay(w) {
    const rows = [], left = (el, x) => { const v = x + 'px'; if (el.style.left !== v) el.style.left = v; };
    const button = (cls, label, onclick) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, onclick }); b.setAttribute('aria-label', label); return b; };
    const chip = (key, cls, sig, x, minRight, fill) => rows.push({
      key, sig: `${cls}|${sig}`,
      make: () => { const el = document.createElement('div'); el.className = `chip ${cls}`; fill(el); return el; },
      set: (el) => left(el, Math.max(4, Math.min(w - minRight, x + 6))),
    });
    if (!this.fold) {
      for (const c of this.edits.activeCuts()) {
        const [a, b] = this.rangesX(c.a, c.b)[0] || [];
        if (a == null || (c.pause && b - a < 60)) continue;
        const len = fmtTime(c.b - c.a);
        chip(`cut:${c.a}`, 'chip-cut', `${c.i}|${len}`, a, 150, (el) => {
          el.innerHTML = `<span>Cut <span class="num">${len}</span></span><button type="button">Restore</button>`;
          const btn = el.querySelector('button');
          btn.onclick = () => this.hooks.onRestoreCut(c.i);
          btn.setAttribute('aria-label', `Restore cut at ${fmtTime(c.a)}`);
        });
      }
    } else {
      for (const c of this.edits.activeCuts()) {
        const x = this.timeToX(c.a);
        if (x < -20 || x > w + 20) continue;
        const len = fmtTime(c.b - c.a);
        rows.push({ key: `fold:${c.a}`, sig: len, set: (el) => left(el, x), make: () => {
          const b = button('fold-mark', `Folded cut at ${fmtTime(c.a)}, ${len} long. Show cuts`, () => this.hooks.onUnfold(c.a));
          b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1L20 20M8.1 15.9L20 4"/></svg>' + `<span class="num">${len}</span>`;
          return b;
        } });
      }
    }
    for (const b of this.blocks()) {
      const [a, e] = this.blockX(b), tail = b.id === 'tail';
      if (e < 0 || a > w || e - a < 24) continue;
      const text = `Silence ${(tail ? this.edits.tailInfo().total : b.len).toFixed(1)}\u00a0s`;
      chip(`gap:${b.id}`, 'chip-gap', `${text}|${b.t}`, a, 130, (el) => {
        el.innerHTML = '<span class="num"></span>';
        el.firstChild.textContent = text;
        if (!tail) { const x = button('x', `Remove silence at ${fmtTime(b.t)}`, () => this.hooks.onRemoveGap(b.id)); x.textContent = '×'; el.append(x); }
      });
    }
    for (const m of this.edits.state.moves) {
      const [a, b] = this.rangesX(m.a, m.b)[0] || [];
      if (a == null || b - a < 40) continue;
      chip(`move:${m.id}`, 'chip-move', `${m.a}|${m.b}`, a, 180, (el) => {
        el.innerHTML = `<span>Moved <span class="num">${fmtTime(m.b - m.a)}</span></span>`;
        const x = button('', `Put back the part from ${fmtTime(m.a)}`, () => this.hooks.onPutBack(m.id));
        x.textContent = 'Put back'; el.append(x);
      });
    }
    for (const r of this.edits.state.adj) {
      const [a, b] = this.rangesX(r.a, r.b)[0] || [];
      if (a == null || (r.mute && b - a < 30)) continue;
      const label = this.hooks.adjLabel(r), what = r.mute ? 'Silenced part' : 'Adjustment';
      chip(`adj:${r.id}`, 'chip-adj', `${label}|${r.a}`, a, 160, (el) => {
        const open = button('open num', `${what} at ${fmtTime(r.a)}: ${label}. Change it`, () => this.hooks.onOpenAdj(r.id));
        const x = button('x', `Remove ${r.mute ? 'silenced part' : 'adjustment'} at ${fmtTime(r.a)}`, () => this.hooks.onRemoveAdj(r.id));
        open.textContent = label; x.textContent = '×';
        el.append(open, x);
      });
    }
    for (const f of this.flags) {
      const x = this.timeToX(f.a + 0.3);
      if (x < -12 || x > w + 12) continue;
      rows.push({ key: `flag:${f.key}`, sig: `${f.n}|${f.kind}|${f.label}|${!!f.done}|${this.col[f.kind]}`, set: (el) => left(el, x), make: () => {
        const b = button('pin' + (f.done ? ' done' : ''), `${f.label} at ${fmtTime(f.a)}, open in the list`, () => this.hooks.onFlag(f.key));
        b.style.background = this.col[f.kind];
        b.textContent = f.n;
        return b;
      } });
    }
    if (this.selection && !this.drag) {
      chip('sel', 'chip-sel', '', this.timeToX(this.selection[0]), 340, (el) => {
        el.innerHTML = '<span class="num"></span><button type="button" class="alt">Adjust</button><button type="button" class="alt">Silence</button><button type="button" class="alt">Move</button><button type="button">Cut</button>';
        const [adj, mute, move, cut] = el.querySelectorAll('button');
        const set = (b, label, fn) => { b.setAttribute('aria-label', label); b.onclick = fn; };
        set(adj, 'Adjust the sound of the selected part', () => this.hooks.onAdjustSelection());
        set(mute, 'Make the selected part silent, same length', () => this.hooks.onMute());
        set(move, 'Move the selected part', () => this.hooks.onMove());
        set(cut, 'Cut the selected part', () => this.hooks.onCut());
      });
      const row = rows[rows.length - 1], len = this.selection[1] - this.selection[0], text = fmtTime(len, len < 60), place = row.set;
      row.set = (el) => { place(el); if (el.firstChild.textContent !== text) el.firstChild.textContent = text; };
    }
    // Only what is new fades in, not what comes into view when zooming or playing (B-064)
    const { state } = this.edits, all = new Set([...state.cuts.flatMap(([t]) => [`cut:${t}`, `fold:${t}`]), ...this.blocks().map((b) => `gap:${b.id}`),
      ...state.moves.map((m) => `move:${m.id}`), ...state.adj.map((r) => `adj:${r.id}`), ...this.flags.map((f) => `flag:${f.key}`), ...(this.selection ? ['sel'] : [])]);
    for (const r of rows) r.still = !!this.known?.has(r.key);
    this.known = all;
    keepRows(this.overlay, rows);
  }

  paintRuler(w) {
    const span = this.viewEnd - this.viewStart;
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800];
    const stepS = steps.find((s) => span / s <= Math.max(3, Math.floor(w / 90))) || 3600;
    const first = Math.ceil(this.viewStart / stepS) * stepS;
    const frag = [];
    for (let a = first; a <= this.viewEnd + 1e-6; a += stepS) {
      const x = this.axisToX(a);
      if (x < 16 || x > w - 16 || this.at(a).block) continue;
      frag.push(`<span style="left:${x}px">${fmtTime(this.toSource(a))}</span>`);
    }
    const html = frag.join('');
    if (html !== this._ruler) { this._ruler = html; this.ruler.innerHTML = html; }
  }

  paintOverview() {
    const w = this.overviewWrap.clientWidth, h = this.overviewWrap.clientHeight;
    if (!w) return;
    const g = this.sizeCanvas(this.overview, w, h);
    g.clearRect(0, 0, w, h);
    // The strip follows the same order as the waveform, with moved parts and silences where they are heard
    const { peakL, peakR, voiceBias, stereo } = this.an, total = this.axisLength(), per = total / w;
    g.globalAlpha = 0.6;
    for (let x = 0; x < w; x++) {
      const p = this.at(x * per);
      if (p.block) continue;
      let l = 0, r = 0;
      for (let i = Math.floor(p.t * RATE / BIN), e = Math.ceil((p.t + per) * RATE / BIN); i < e; i++) { if (peakL[i] > l) l = peakL[i]; if (peakR[i] > r) r = peakR[i]; }
      const bh = Math.max(1, this.barHeight(Math.max(l, r)) * (h / 2 - 4));
      g.fillStyle = !stereo || l >= r / voiceBias ? this.col.v1 : this.col.v2;
      g.fillRect(x, h / 2 - bh, 1, bh * 2);
    }
    g.globalAlpha = 1;
    const { start, end } = this.edits.state, px = (a) => (a / total) * w;
    const fill = (a, b, min = 0, y = 0, hh = h) => { for (const [p, q] of this.ranges(a, b)) g.fillRect(px(p), y, Math.max(min, px(q) - px(p)), hh); };
    g.fillStyle = this.col.shade;
    if (start > 0) fill(0, start);
    if (end < this.duration) fill(end, this.duration);
    g.fillStyle = this.col.accent;
    g.fillRect(px(this.toAxis(start)) - 1, 0, 2, h); g.fillRect(px(this.toAxisEnd(end)) - 1, 0, 2, h);
    g.fillStyle = this.col.gap;
    for (const p of this.spans()) if (p.block) { g.globalAlpha = 0.35; g.fillRect(px(p.x), 0, Math.max(2, px(p.len)), h); g.globalAlpha = 1; }
    g.fillStyle = this.col.move;
    for (const m of this.edits.state.moves) fill(m.a, m.b, 3, h - 4, 4);
    g.fillStyle = this.col.cut;
    for (const c of this.edits.activeCuts()) fill(c.a, c.b, 3);
    for (const f of this.flags) {
      g.fillStyle = this.col[f.kind];
      g.globalAlpha = f.done ? 0.4 : 1;
      g.beginPath(); g.arc(px(this.toAxis(f.a + 0.3)), 6, 4, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = this.col.playhead;
    g.fillRect(px(this.toAxis(this.playhead, this.playheadOff || 0)) - 1, 0, 2, h);
    this.overviewBox.style.left = (this.viewStart / total) * 100 + '%';
    this.overviewBox.style.width = Math.max(1.2, ((this.viewEnd - this.viewStart) / total) * 100) + '%';
  }

  // ------------------------------------------------------------ interaction
  dragValue(kind) { return this.drag && this.drag.kind === kind ? this.drag.value : null; }

  hitHandle(x, touch = false) {
    const xs = this.timeToX(this.edits.state.start), xe = this.axisToX(this.toAxisEnd(this.edits.state.end));
    for (const b of this.blocks()) {
      const [a, e] = this.blockX(b);
      if (x >= Math.max(a + 2, e - HANDLE_HIT) && x <= e + (b.id === 'tail' ? HANDLE_HIT : 4)) return `block:${b.id}`;
    }
    const trim = Math.min(Math.abs(x - xs), Math.abs(x - xe));
    if (this.selection) {
      const [a, b] = this.selX(), da = Math.abs(x - a), db = Math.abs(x - b), d = Math.min(da, db);
      // Where a trim handle is in the same place, the side inside the selection is the selection's
      if (d <= (touch ? TOUCH_HIT : HANDLE_HIT) && (d < trim || (d === trim && x > a && x < b))) return da < db || (da === db && x < a) ? 'sel:0' : 'sel:1';
    }
    if (Math.abs(x - xe) <= HANDLE_HIT) return 'end';
    if (Math.abs(x - xs) <= HANDLE_HIT) return 'start';
    return null;
  }

  bindMain() {
    const el = this.wrap;
    const localX = (e) => e.clientX - el.getBoundingClientRect().left;
    el.addEventListener('pointermove', (e) => {
      if (this.drag) return;
      if (this.placing) { this.placeX = localX(e); el.style.cursor = ''; this.draw(); return; }
      const x = localX(e);
      el.style.cursor = this.hitHandle(x) ? 'ew-resize' : this.adjAt(this.xToTime(x)) ? 'pointer' : '';
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      if (this.placing) { e.preventDefault(); const p = this.at(this.xToAxis(localX(e))); this.hooks.onPlace(p.t); return; }
      const x = localX(e), handle = this.hitHandle(x, e.pointerType === 'touch');
      el.setPointerCapture(e.pointerId);
      if (handle?.startsWith('block:')) {
        const id = handle.slice(6), p = this.spans().find((s) => s.block?.id === id);
        this.drag = { kind: 'block', id, x0: x, len0: p.len, all: this.viewStart < 1e-6 && this.viewEnd > this.spans().total - 1e-3, scale: (this.viewEnd - this.viewStart) / el.clientWidth };
      } else if (handle?.startsWith('sel:')) {
        const edge = Number(handle.slice(4));
        this.drag = { kind: 'edge', edge, sel0: this.selection, grab: x - this.selX()[edge], x0: x, moved: false };
      } else {
        this.drag = handle
          ? { kind: handle, value: this.xToTime(x), x0: x }
          : { kind: 'select', anchor: this.xToTime(x), place: this.at(this.xToAxis(x)), x0: x, moved: false };
      }
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d) return;
      const x = Math.max(0, Math.min(el.clientWidth, localX(e)));
      if (d.kind === 'select') {
        if (!d.moved && Math.abs(x - d.x0) < 4) return;
        d.moved = true;
        // A selection stays within a stretch that is whole in the recording
        const p = this.at(this.xToAxis(x)), run = this.spans().runs[d.place.run];
        const t = p.run === d.place.run ? p.t : p.run < d.place.run ? run[0] : run[1];
        this.selection = [Math.min(d.anchor, t), Math.max(d.anchor, t)];
      } else if (d.kind === 'edge') {
        if (!d.moved && Math.abs(x - d.x0) < 2) return;
        d.moved = true;
        this.selection = this.dragEdge(d.sel0, d.edge, x - d.grab);
      } else if (d.kind === 'block') {
        if (Math.abs(x - d.x0) < 2 && !d.moved) return;
        d.moved = true;
        this.hooks.onGapLength(d.id, Math.max(0.1, d.len0 + (x - d.x0) * d.scale));
      } else {
        d.value = this.xToTime(x);
      }
      this.draw();
    });
    const end = (e) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      if (d.kind === 'select') {
        if (!d.moved) {
          if (!this.hooks.keepSelection?.()) this.setSelection(null);
          this.hooks.onSeek(d.anchor, d.place.off);
          // F-055: a click on an adjusted or silenced part opens it
          const r = d.place.block ? null : this.adjAt(d.anchor);
          if (r) this.hooks.onOpenAdj(r.id);
        }
        else this.setSelection(this.selection);
      } else if (d.kind === 'edge') {
        if (!d.moved) { const p = this.at(this.xToAxis(d.x0)); this.hooks.onSeek(p.t, p.off); }
        else {
          this.setSelection(this.hooks.onSelectionEdge?.(d.sel0, this.selection) ?? this.selection);
        }
      } else if (d.kind === 'block') { this.hooks.onGapDone(); if (d.all) this.centerOn(0, Infinity); }
      else if (d.kind === 'start') this.hooks.onTrim('start', d.value);
      else if (d.kind === 'end') this.hooks.onTrim('end', d.value);
      this.draw();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', () => { this.drag = null; this.draw(); });
    el.addEventListener('wheel', (e) => {
      const span = this.viewEnd - this.viewStart;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * 0.01), this.xToAxis(localX(e)));
      } else if (span < this.axisLength() - 1e-6) {
        const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!dx) return;
        e.preventDefault();
        this.pan((dx / el.clientWidth) * span);
      }
    }, { passive: false });
  }

  bindOverview() {
    const el = this.overviewWrap;
    // Position on the axis under the pointer
    const t = (e) => ((e.clientX - el.getBoundingClientRect().left) / el.clientWidth) * this.axisLength();
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      const edge = e.target.closest?.('.ov-edge')?.dataset.edge;
      if (edge) {
        // F-024: drag an edge to zoom; the other edge stays put
        drag = { edge };
        this.overviewBox.classList.add('resizing');
      } else if (e.target === this.overviewBox) {
        drag = { t0: t(e), a0: this.viewStart };
        this.overviewBox.style.cursor = 'grabbing';
      } else {
        const len = this.axisLength(), x = Math.max(0, Math.min(len, t(e))), span = this.viewEnd - this.viewStart, p = this.at(x);
        this.viewStart = Math.max(0, Math.min(len - span, x - span / 2)); this.viewEnd = this.viewStart + span;
        this.hooks.onSeek(p.t, p.off);
        drag = { t0: x, a0: this.viewStart };
      }
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (drag.edge) {
        const len = this.axisLength(), at = Math.max(0, Math.min(len, t(e)));
        if (drag.edge === 'start') this.viewStart = Math.max(0, Math.min(this.viewEnd - MIN_SPAN, at));
        else this.viewEnd = Math.min(len, Math.max(this.viewStart + MIN_SPAN, at));
        this.draw();
        return;
      }
      const dt = t(e) - drag.t0;
      const span = this.viewEnd - this.viewStart, len = this.axisLength();
      const s = Math.max(0, Math.min(len - span, drag.a0 + dt));
      this.viewStart = s; this.viewEnd = s + span;
      this.draw();
    });
    const up = () => { drag = null; this.overviewBox.style.cursor = ''; this.overviewBox.classList.remove('resizing'); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
}
