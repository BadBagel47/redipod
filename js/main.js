import { RATE, decodeFile, analyse, loudness, peakDb, voiceDifference, Player, renderMono, encodeWav, encodeMp3 } from './audio.js';
import { Edits, fmtTime } from './edits.js';
import { WaveView } from './wave.js';
import * as presets from './presets.js';

const $ = (id) => document.getElementById(id);
const nb = (s) => String(s).replace(/ /g, '\u00a0');
const minus = (n) => String(n).replace('-', '\u2212');

const app = {
  file: null, buffer: null, an: null, edits: null, view: null, player: null,
  playhead: 0, voices: ['Voice 1', 'Voice 2'], presetId: presets.lastPresetId(), exporting: false,
};

// ------------------------------------------------------------------ helpers
function toast(text, action) {
  const t = $('toast');
  t.replaceChildren(Object.assign(document.createElement('span'), { textContent: text }));
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action.label;
    b.onclick = () => { t.hidden = true; action.run(); };
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, action ? 7000 : 3500);
}

function ask({ title, text, value, ok = 'OK' }) {
  const d = $('promptDialog');
  $('promptTitle').textContent = title;
  $('promptText').textContent = text || '';
  $('promptText').hidden = !text;
  const input = $('promptInput');
  input.hidden = value == null;
  input.value = value ?? '';
  $('promptOk').textContent = ok;
  d.returnValue = '';
  d.showModal();
  if (value != null) { input.focus(); input.select(); }
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue === 'ok' ? (value != null ? input.value.trim() : true) : null), { once: true });
  });
}

function stepState(step, state) {
  const li = document.querySelector(`#loadingSteps [data-step="${step}"]`);
  li.classList.toggle('active', state === 'active');
  li.classList.toggle('done', state === 'done');
}

// ------------------------------------------------------------------ loading
async function openFile(file) {
  if (!file) return;
  if (app.buffer && app.edits.undoStack.length) {
    const ok = await ask({ title: 'Open another recording?', text: 'Your edits to this one will be lost.', ok: 'Open' });
    if (!ok) return;
  }
  stopPlayback();
  showStart();
  $('dropZone').hidden = true;
  $('loadingCard').hidden = false;
  $('loadingError').hidden = true;
  $('loadingBack').hidden = true;
  $('loadingFile').textContent = file.name;
  for (const s of ['read', 'draw', 'measure']) stepState(s, '');
  const bar = $('loadingBar'), fill = $('loadingFill');
  try {
    stepState('read', 'active');
    bar.classList.add('indeterminate');
    const buffer = await decodeFile(file);
    bar.classList.remove('indeterminate');
    stepState('read', 'done');
    stepState('draw', 'active');
    const an = await analyse(buffer, (p) => {
      fill.style.width = Math.round(p * 100) + '%';
      bar.setAttribute('aria-valuenow', Math.round(p * 100));
      if (p > 0.5) { stepState('draw', 'done'); stepState('measure', 'active'); }
    });
    stepState('measure', 'done');
    startEditor(file, buffer, an);
  } catch (err) {
    bar.classList.remove('indeterminate');
    $('loadingError').textContent = 'This file could not be read. Try an M4A, WAV or MP3 file.';
    $('loadingError').hidden = false;
    $('loadingBack').hidden = false;
    console.error(err);
  }
}

function showStart() {
  $('editorView').hidden = true;
  $('startView').hidden = false;
  $('fileInfo').hidden = true;
  $('topActions').hidden = true;
}

function startEditor(file, buffer, an) {
  app.file = file;
  app.buffer = buffer;
  app.an = an;
  app.playhead = 0;
  app.player = new Player(buffer);
  app.edits = new Edits(buffer.duration);
  app.edits.on(onEditsChanged);
  $('startView').hidden = true;
  $('loadingCard').hidden = true;
  $('dropZone').hidden = false;
  $('editorView').hidden = false;
  $('fileInfo').hidden = false;
  $('topActions').hidden = false;
  $('fileName').textContent = file.name;
  $('fileInput').value = '';
  renderLegend();
  if (!app.view) {
    app.view = new WaveView({
      wrap: $('waveWrap'), canvas: $('waveCanvas'), overlay: $('waveOverlay'), ruler: $('ruler'),
      overviewWrap: $('overviewWrap'), overview: $('overviewCanvas'), overviewBox: $('overviewBox'),
    }, an, app.edits, buffer.duration, {
      onSeek: seek,
      onTrim: (which, t) => (which === 'start' ? app.edits.setStart(t) : app.edits.setEnd(t)),
      onCut: cutSelection,
      onRestoreCut: restoreCut,
      onUnfold: (t) => { setFold(false); app.view.centerOn(t); },
      onSelection: () => {},
    });
  } else {
    Object.assign(app.view, { an, edits: app.edits, duration: buffer.duration, selection: null, fold: false, viewStart: 0, viewEnd: buffer.duration });
  }
  setFold(false);
  onEditsChanged();
  $('playBtn').focus();
}

// ------------------------------------------------------------------ editor
function renderLegend() {
  const leg = $('legend');
  leg.replaceChildren();
  const count = app.an.stereo ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'voice';
    b.setAttribute('aria-label', `Rename ${app.voices[i]}`);
    b.innerHTML = `<span class="voice-dot" style="background:var(--voice-${i + 1})"></span><span></span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>`;
    b.children[1].textContent = app.voices[i];
    b.onclick = async () => {
      const name = await ask({ title: 'Name this voice', text: i === 0 ? 'The left microphone.' : 'The right microphone.', value: app.voices[i], ok: 'Save' });
      if (name) { app.voices[i] = name.slice(0, 40); renderLegend(); }
    };
    leg.append(b);
  }
}

function onEditsChanged() {
  const e = app.edits, segs = e.segments();
  $('undoBtn').disabled = !e.undoStack.length;
  $('redoBtn').disabled = !e.redoStack.length;
  $('fileLength').textContent = nb(`${fmtTime(app.buffer.duration)} → ${fmtTime(e.keptDuration())}`);
  $('clockTotal').textContent = fmtTime(e.keptDuration());
  renderEditsList();
  renderLevels(segs);
  if (app.view) app.view.draw();
  if (app.player.playing) playFrom(currentTime());
}

function renderEditsList() {
  const { start, end } = app.edits.state, d = app.buffer.duration;
  const list = $('editsList');
  list.replaceChildren();
  const row = (color, title, sub, label, aria, fn, jump) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="kind" style="background:${color}"></span><span class="what"><span></span><small class="num"></small></span>`;
    li.querySelector('.what > span').textContent = title;
    li.querySelector('small').textContent = sub;
    const j = document.createElement('button');
    j.type = 'button'; j.className = 'btn btn-icon btn-quiet'; j.setAttribute('aria-label', `Go to ${title.toLowerCase()}`);
    j.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
    j.onclick = () => { app.view.centerOn(jump); seek(jump); };
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-small'; b.textContent = label; b.setAttribute('aria-label', aria);
    b.onclick = fn;
    li.querySelector('.what').after(b, j);
    list.append(li);
  };
  const secs = (s) => nb(s < 60 ? `${s.toFixed(1)} s` : fmtTime(s));
  if (start > 0.001) row('var(--accent)', `Start ${fmtTime(start, true)}`, nb(`First ${secs(start)} removed`), 'Reset', 'Reset the start', () => app.edits.setStart(0), start);
  for (const c of app.edits.activeCuts()) {
    row('var(--cut)', `Cut ${fmtTime(c.a, true)}`, nb(`${secs(c.b - c.a)} removed`), 'Restore', `Restore cut at ${fmtTime(c.a)}`, () => restoreCut(c.i), c.a);
  }
  if (end < d - 0.001) row('var(--accent)', `End ${fmtTime(end, true)}`, nb(`Last ${secs(d - end)} removed`), 'Reset', 'Reset the end', () => app.edits.setEnd(d), end);
  if (!list.children.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No edits yet';
    list.append(li);
  }
  const removed = d - app.edits.keptDuration();
  $('editsSummary').textContent = removed > 0.05 ? nb(`${fmtTime(app.edits.keptDuration())} kept, ${fmtTime(removed)} removed`) : nb(`${fmtTime(d)} in total`);
}

function renderLevels(segs) {
  const p = presets.findPreset(app.presetId);
  const lufs = loudness(app.an.blocks, segs);
  const target = p.lufs ?? -19;
  const shown = lufs == null ? null : lufs + (p.channels === 2 ? 3.01 : 0);
  $('lvlLoud').textContent = shown == null ? '–' : nb(`${minus(shown.toFixed(1))} LUFS`);
  const pos = (v) => Math.max(0, Math.min(100, ((v + 40) / 34) * 100));
  $('lvlFill').style.width = shown == null ? '0' : pos(shown) + '%';
  $('lvlTarget').style.left = pos(target) + '%';
  $('lvlNote').textContent = p.lufs == null
    ? 'This preset keeps the level as it is.'
    : nb(`Export brings it to ${minus(p.lufs)} LUFS (${p.name}).`);
  const pk = peakDb(app.an.peakM, segs);
  $('lvlPeak').textContent = isFinite(pk) ? nb(`${minus(pk.toFixed(1))} dB`) : '–';
  const vd = voiceDifference(app.an, segs);
  $('lvlVoicesRow').hidden = !app.an.stereo;
  $('lvlVoices').textContent = vd == null ? '–' : nb(`${vd.toFixed(1)} dB apart`);
}

function setFold(on) {
  $('cutsShow').setAttribute('aria-pressed', String(!on));
  $('cutsFold').setAttribute('aria-pressed', String(on));
  app.view.setFold(on);
}

function cutSelection() {
  const sel = app.view.selection;
  if (!sel) return;
  app.view.setSelection(null);
  if (app.edits.addCut(sel[0], sel[1])) toast(nb(`Cut ${fmtTime(sel[1] - sel[0], true)}`), { label: 'Undo', run: undo });
}
function restoreCut(i) {
  app.edits.removeCut(i);
  toast('Cut restored', { label: 'Undo', run: undo });
}
function undo() { if (app.edits.undo()) app.view.setSelection(null); }
function redo() { if (app.edits.redo()) app.view.setSelection(null); }

// ------------------------------------------------------------------ playback
function keptPosition(t) {
  // Playback time within the kept audio for a recording position.
  let acc = 0;
  for (const [a, b] of app.edits.segments()) {
    if (t < a) return acc;
    if (t <= b) return acc + (t - a);
    acc += b - a;
  }
  return acc;
}
function currentTime() { return app.player.position() ?? app.playhead; }
function seek(t) {
  app.playhead = Math.max(0, Math.min(app.buffer.duration, t));
  app.view.playhead = app.playhead;
  $('clockNow').textContent = fmtTime(keptPosition(app.playhead));
  app.view.draw();
  if (app.player.playing) playFrom(app.playhead);
}
function playFrom(t) {
  const segs = app.edits.segments();
  const last = segs[segs.length - 1];
  if (t >= last[1] - 0.05 || t < segs[0][0]) t = segs[0][0];
  app.player.play(t, segs, () => {
    $('playBtn').classList.remove('playing');
    $('playBtn').setAttribute('aria-label', 'Play');
    app.playhead = segs[segs.length - 1][1];
  });
  $('playBtn').classList.add('playing');
  $('playBtn').setAttribute('aria-label', 'Pause');
  tick();
}
function stopPlayback() {
  if (!app.player) return;
  const t = app.player.position();
  app.player.stop();
  if (t != null) app.playhead = t;
  $('playBtn').classList.remove('playing');
  $('playBtn').setAttribute('aria-label', 'Play');
}
function togglePlay() {
  if (!app.buffer) return;
  if (app.player.playing) stopPlayback();
  else playFrom(app.playhead);
}
function tick() {
  const t = app.player.position();
  if (t == null) { app.view.draw(); return; }
  app.playhead = t;
  app.view.playhead = t;
  app.view.follow(t);
  $('clockNow').textContent = fmtTime(keptPosition(t));
  app.view.draw();
  requestAnimationFrame(tick);
}

// ------------------------------------------------------------------ export dialog
let draft = null;

function openExport() {
  if (!app.buffer) return;
  draft = { ...presets.findPreset(app.presetId) };
  const base = app.file.name.replace(/\.[^.]+$/, '').replace(/[-_ ]*raw$/i, '').trim() || 'episode';
  $('fileNameInput').value = base;
  $('exportProgress').hidden = true;
  setExportBusy(false);
  renderExport();
  $('exportDialog').showModal();
}

function renderExport() {
  const list = $('builtinPresets');
  list.replaceChildren(...presets.BUILTIN.map((p) => presetButton(p, false)));
  const mine = presets.myPresets();
  $('myPresets').replaceChildren(...mine.map((p) => presetButton(p, true)));
  $('myPresetsTitle').hidden = !mine.length && $('presetUndo').hidden;
  const base = presets.findPreset(app.presetId);
  $('presetName').textContent = base.name;
  $('changedBadge').hidden = presets.sameSettings(base, draft);
  for (const group of document.querySelectorAll('#exportDialog .segmented[data-key]')) {
    const key = group.dataset.key;
    for (const b of group.querySelectorAll('button')) {
      const v = draft[key];
      const val = key === 'lufs' ? (v == null ? 'off' : String(v)) : String(v);
      b.setAttribute('aria-pressed', String(b.dataset.val === val));
    }
  }
  $('rowRate').hidden = draft.format !== 'mp3';
  $('helpFmt').textContent = draft.format === 'mp3' ? 'Small, works everywhere.' : 'Uncompressed, for further editing.';
  $('helpCh').textContent = draft.channels === 1 ? 'Voices in the middle.' : 'Same sound in both channels.';
  $('helpRate').textContent = 'Apple recommends 96–128 for mono.';
  $('silValue').textContent = nb(`${draft.silence} s`);
  const kept = app.edits.keptDuration(), total = kept + draft.silence;
  const mb = draft.format === 'mp3' ? (total * draft.kbps) / 8 / 1000 : (total * RATE * 3 * draft.channels) / 1e6;
  const ext = draft.format;
  const cuts = app.edits.activeCuts().length;
  $('exportSummary').innerHTML = `<span>Length <b>${fmtTime(total)}</b></span><span>About <b>${nb(Math.max(1, Math.round(mb)) + ' MB')}</b></span><span>${cuts} ${cuts === 1 ? 'cut' : 'cuts'}</span><span>.${ext}</span>`;
}

function presetButton(p, own) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'preset';
  b.setAttribute('aria-pressed', String(p.id === app.presetId));
  b.innerHTML = '<span></span><small></small>';
  b.children[0].textContent = p.name;
  b.children[1].textContent = presets.describe(p);
  b.onclick = () => { app.presetId = p.id; presets.rememberPreset(p.id); draft = { ...p }; syncPresetLabel(); renderExport(); };
  if (!own) return b;
  const row = document.createElement('div');
  row.className = 'preset-row';
  const del = document.createElement('button');
  del.type = 'button'; del.className = 'preset-del';
  del.setAttribute('aria-label', `Delete preset ${p.name}`);
  del.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  del.onclick = () => {
    const info = presets.deletePreset(p.id);
    if (!info) return;
    if (app.presetId === p.id) { app.presetId = 'speech'; presets.rememberPreset('speech'); draft = { ...presets.BUILTIN[0] }; syncPresetLabel(); }
    $('presetUndoText').textContent = `${p.name} deleted`;
    $('presetUndo').hidden = false;
    $('presetUndoBtn').onclick = () => { presets.restorePreset(info); $('presetUndo').hidden = true; renderExport(); };
    renderExport();
  };
  row.append(b, del);
  return row;
}

function syncPresetLabel() {
  $('presetLabel').textContent = presets.findPreset(app.presetId).name;
  if (app.buffer) renderLevels(app.edits.segments());
}

function setExportBusy(busy) {
  app.exporting = busy;
  for (const b of $('exportForm').querySelectorAll('button, input')) b.disabled = busy;
}

async function doExport() {
  if (app.exporting) return;
  const p = { ...draft };
  const name = ($('fileNameInput').value.trim() || 'episode').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.(mp3|wav)$/i, '');
  const segs = app.edits.segments();
  stopPlayback();
  setExportBusy(true);
  $('exportProgress').hidden = false;
  const fill = $('exportFill'), status = $('exportStatus');
  const progress = (f, text) => { fill.style.width = Math.round(f * 100) + '%'; status.textContent = text; };
  try {
    let gainDb = 0;
    if (p.lufs != null) {
      const measured = loudness(app.an.blocks, segs);
      if (measured != null) gainDb = p.lufs - (measured + (p.channels === 2 ? 3.01 : 0));
    }
    progress(0, 'Putting the parts together');
    const mono = await renderMono(app.buffer, segs, gainDb, (f) => progress(f * 0.4, 'Putting the parts together'));
    let blob;
    if (p.format === 'mp3') {
      blob = await encodeMp3(mono, p.channels, p.kbps, p.silence, (f) => progress(0.4 + f * 0.6, 'Making the MP3 file'));
    } else {
      progress(0.7, 'Making the WAV file');
      blob = encodeWav(mono, p.channels, p.silence);
    }
    progress(1, 'Done');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.${p.format}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    $('exportDialog').close();
    toast(`Saved ${name}.${p.format}`);
  } catch (err) {
    console.error(err);
    status.textContent = 'Export failed. Try again, or pick WAV.';
  } finally {
    setExportBusy(false);
  }
}

// ------------------------------------------------------------------ wiring
function bind() {
  $('fileInput').addEventListener('change', (e) => openFile(e.target.files[0]));
  $('loadingBack').addEventListener('click', () => { $('loadingCard').hidden = true; $('dropZone').hidden = false; });
  $('newFileBtn').addEventListener('click', () => $('fileInput').click());
  const dz = $('dropZone');
  window.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) dz.classList.remove('over'); });
  window.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); openFile(e.dataTransfer.files[0]); });

  $('playBtn').addEventListener('click', togglePlay);
  $('zoomIn').addEventListener('click', () => app.view.zoom(2));
  $('zoomOut').addEventListener('click', () => app.view.zoom(0.5));
  $('cutsShow').addEventListener('click', () => setFold(false));
  $('cutsFold').addEventListener('click', () => setFold(true));
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  $('setStartBtn').addEventListener('click', () => app.edits.setStart(currentTime()));
  $('setEndBtn').addEventListener('click', () => app.edits.setEnd(currentTime()));

  $('exportBtn').addEventListener('click', openExport);
  $('presetBtn').addEventListener('click', openExport);
  $('doExportBtn').addEventListener('click', doExport);
  $('exportDialog').addEventListener('cancel', (e) => { if (app.exporting) e.preventDefault(); });
  $('exportDialog').addEventListener('close', () => { $('presetUndo').hidden = true; });
  for (const group of document.querySelectorAll('#exportDialog .segmented[data-key]')) {
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const key = group.dataset.key, v = b.dataset.val;
      draft[key] = key === 'format' ? v : key === 'lufs' ? (v === 'off' ? null : Number(v)) : Number(v);
      if (key === 'format') draft.kbps = v === 'mp3' ? draft.kbps || 96 : null;
      renderExport();
    });
  }
  $('silMinus').addEventListener('click', () => { draft.silence = Math.max(0, draft.silence - 1); renderExport(); });
  $('silPlus').addEventListener('click', () => { draft.silence = Math.min(10, draft.silence + 1); renderExport(); });
  $('fileNameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doExport(); } });
  $('savePresetBtn').addEventListener('click', async () => {
    const name = await ask({ title: 'Save as preset', text: presets.describe(draft), value: 'My preset', ok: 'Save' });
    if (!name) return;
    const id = presets.savePreset({ ...draft, name: name.slice(0, 40) });
    app.presetId = id;
    presets.rememberPreset(id);
    draft = { ...presets.findPreset(id) };
    syncPresetLabel();
    renderExport();
  });

  // Space plays, except on a button reached with the keyboard, where it presses the button.
  let keyboardNav = false;
  window.addEventListener('pointerdown', () => { keyboardNav = false; }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) keyboardNav = true; }, true);
  window.addEventListener('keydown', (e) => {
    if (!app.buffer || $('editorView').hidden || document.querySelector('dialog[open]')) return;
    const typing = e.target.closest('input, textarea, [contenteditable]');
    if (typing) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === ' ' && !(keyboardNav && e.target.closest('button, a'))) { e.preventDefault(); togglePlay(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && app.view.selection) { e.preventDefault(); cutSelection(); }
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key === '+' || e.key === '=') app.view.zoom(2);
    else if (e.key === '-' || e.key === '_') app.view.zoom(0.5);
    else if (e.key === 'Escape') app.view.setSelection(null);
    else if (e.key === 'Home') seek(app.edits.state.start);
  });
  window.addEventListener('beforeunload', (e) => {
    if (app.edits && app.edits.undoStack.length) { e.preventDefault(); e.returnValue = ''; }
  });
  syncPresetLabel();
}

bind();
window.redipod = app;
