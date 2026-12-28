import { RATE, decodeFile, analyse, loudness, peakDb, Player, renderTrack, finishTrack, limit, encodeWav, encodeMp3 } from './audio.js';
import { Edits, fmtTime, parseTime } from './edits.js';
import { keepRows } from './keep.js';
import { WaveView } from './wave.js';
import * as presets from './presets.js';
import { renderRange, renderOriginalStereo, MODEL_INPUT } from './engine/mix.js';
import { processAll, speechEnd, ENGINE_VERSION, chunkCount } from './engine/processing.js';
import { processEcho, echoSupport, ECHO_VERSION, FIX_VERSION } from './engine/echo.js';
import { sharedShare, earlyShare, useShared, SHARED_LINE } from './engine/shared.js';
import { judge } from './engine/judge.js';
import { talkShare } from './engine/share.js';
import { findCoughs, COUGH_VERSION } from './engine/coughs.js';
import { findCandidates, lostCandidates, pickFlags, KIND_LABEL, KIND_HELP } from './engine/flags.js';
import { findLost, LOST_VERSION } from './engine/lost.js';
import { measure, kBlocks, lufsOf, stereoLoudness } from './engine/measure.js';
import * as store from './projects.js';
import { findPauses, startCandidates, soundEnd } from './pauses.js';
import * as keys from './keys.js';

const $ = (id) => document.getElementById(id);
const nb = (s) => String(s).replace(/ /g, '\u00a0');
const minus = (n) => String(n).replace('-', '\u2212');

const app = {
  file: null, snd: null, an: null, edits: null, view: null, player: null, duration: 0,
  playhead: 0, voices: ['Voice 1', 'Voice 2'], presetId: presets.lastPresetId(), exporting: false,
  project: null, mode: 'processed', proc: { state: 'idle' }, flags: [], checked: new Set(), openKey: null, meas: null, abort: null,
  curCheck: null, markIn: null,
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
const DEFAULTS_KEY = 'redipod.defaults.v1';
function lastDefaults() {
  try { return JSON.parse(localStorage.getItem(DEFAULTS_KEY)) || {}; } catch (e) { return {}; }
}

async function openFile(file) {
  if (!file) return;
  if (/\.json$/i.test(file.name) || file.type === 'application/json') {
    const msg = await restoreSettings(file);
    toast(msg);
    return;
  }
  if (await store.isBackup(file)) {
    try {
      const p = await store.importBackup(file);
      toast(`Backup opened as ${p.name}`);
      return openProject(p);
    } catch (err) {
      console.error(err);
      toast('This backup could not be read');
      return;
    }
  }
  await load(file, null);
}

async function openProject(p) {
  const file = await store.loadFile(p.id);
  if (!file) { toast('The recording for this project is missing'); return; }
  await load(new File([file], p.fileName, { type: p.fileType || file.type }), p);
}

/** F-066: opening a file can be stopped. Every load has its own number; an older one that is still working gives up. */
let loadRun = 0;
function cancelLoad() { loadRun++; showStart(); }

async function load(file, project) {
  const run = ++loadRun, off = () => run !== loadRun;
  await leaveEditor();
  if (off()) return;
  showStart();
  $('dropZone').hidden = true;
  $('projectsBox').hidden = true;
  $('loadingCard').hidden = false;
  $('loadingError').hidden = true;
  $('loadingBack').textContent = 'Cancel';
  $('loadingFill').style.width = '0';
  $('loadingFile').textContent = project ? project.name : file.name;
  for (const s of ['read', 'draw', 'measure']) stepState(s, '');
  const bar = $('loadingBar'), fill = $('loadingFill');
  try {
    stepState('read', 'active');
    bar.classList.add('indeterminate');
    const buffer = await decodeFile(file);
    if (off()) return;
    bar.classList.remove('indeterminate');
    stepState('read', 'done');
    stepState('draw', 'active');
    const an = await analyse(buffer, (p) => {
      if (off()) throw new DOMException('Stopped', 'AbortError');
      fill.style.width = Math.round(p * 100) + '%';
      bar.setAttribute('aria-valuenow', Math.round(p * 100));
      if (p > 0.5) { stepState('draw', 'done'); stepState('measure', 'active'); }
    });
    stepState('measure', 'done');
    if (!project) {
      try { project = await store.createProject(file, { duration: buffer.duration }); } catch (e) { console.warn('Not saved', e); }
      if (off()) { if (project) { await store.deleteProject(project.id); renderProjects(); } return; }
    }
    if (off()) return;
    startEditor(file, toSound(buffer), an, project);
  } catch (err) {
    if (off()) return;
    bar.classList.remove('indeterminate');
    $('loadingError').textContent = 'This file could not be read. Try an M4A, WAV or MP3 file.';
    $('loadingError').hidden = false;
    $('loadingBack').textContent = 'Choose another file';
    console.error(err);
  }
}

/** Save and stop everything before going back to the start page or opening something else. */
async function leaveEditor() {
  stopPlayback();
  app.abort?.abort();
  await saveNow();
}

async function goHome() {
  await leaveEditor();
  app.snd = null; app.project = null;
  showStart();
}

// ------------------------------------------------------------------ saving
let saveTimer = 0, savePending = false;
function scheduleSave() {
  if (!app.project) return;
  savePending = true;
  $('saveState').textContent = '';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 800);
}
async function saveNow() {
  clearTimeout(saveTimer);
  if (!app.project || !savePending || !app.edits) return;
  savePending = false;
  const e = app.edits;
  Object.assign(app.project, {
    state: JSON.parse(e.snapshot()), voices: [...app.voices], checked: [...app.checked],
    kept: e.keptDuration(), flagsTotal: app.flags.length || app.project.flagsTotal || 0,
    checkedCount: app.flags.filter((f) => app.checked.has(f.key)).length,
  });
  try {
    await store.saveProject(app.project);
    $('saveState').textContent = '· Saved';
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify({ sound: e.state.sound, voices: app.voices }));
  } catch (err) {
    console.error(err);
    savePending = true;
    $('saveState').textContent = '· Not saved';
  }
}

// ------------------------------------------------------------------ start page
function when(ts) {
  const d = new Date(ts), now = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `today ${time}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

async function renderProjects() {
  const list = await store.listProjects();
  const metas = new Map((await store.allProcMeta()).map((m) => [m.id, m]));
  $('projectsBox').hidden = !list.length || !$('loadingCard').hidden;
  const ul = $('projectList');
  ul.replaceChildren(...list.map((p) => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="what"><b></b><small class="num"></small></span><span class="tag"></span>';
    li.querySelector('b').textContent = p.name;
    const pm = metas.get(p.id), saved = pm?.have?.length ? Math.min(100, Math.floor((pm.echo ? (pm.have.length / pm.total + pm.echo.have.length / pm.echo.total) / 2 : pm.have.length / pm.total) * 100)) : 0;
    const procText = !pm || !saved ? '' : saved >= 100 ? ' · studio sound saved' : ` · studio sound ${saved} %`;
    li.querySelector('small').textContent = nb(`Edited ${when(p.updated)} · ${fmtTime(p.kept ?? p.duration ?? 0)}`) + procText.replace(/(\d+) %/, '$1\u00a0%');
    const tag = li.querySelector('.tag');
    if (p.exported) { tag.textContent = 'Exported'; tag.classList.add('ok'); }
    else if (p.flagsTotal) { tag.textContent = `${p.checkedCount || 0} of ${p.flagsTotal} checked`; tag.classList.add('todo'); }
    else tag.textContent = p.state ? 'Edited' : 'New';
    const open = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-small', textContent: 'Open' });
    open.setAttribute('aria-label', `Open ${p.name}`);
    open.onclick = () => openProject(p);
    const more = document.createElement('button');
    more.type = 'button'; more.className = 'btn btn-icon btn-quiet';
    more.setAttribute('aria-label', `More for ${p.name}`); more.setAttribute('aria-haspopup', 'menu');
    more.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>';
    more.onclick = (e) => { e.stopPropagation(); openMenu(more, p, pm); };
    li.append(open, more);
    return li;
  }));
  const info = await store.storageInfo();
  $('storageNote').textContent = info && info.used > 0 ? nb(`Saved in this browser · ${fmtBytes(info.used)}`) : 'Saved in this browser';
}

function openMenu(anchor, p, pm) {
  const m = $('projectMenu');
  const clear = m.querySelector('[data-act=clearproc]');
  clear.hidden = !pm?.have?.length;
  clear.textContent = pm?.bytes ? nb(`Remove saved studio sound (${fmtBytes(pm.bytes)})`) : 'Remove saved studio sound';
  m.hidden = false;
  const r = anchor.getBoundingClientRect();
  m.style.top = Math.min(window.innerHeight - m.offsetHeight - 8, r.bottom + 6) + 'px';
  m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
  m.querySelector('button').focus();
  const close = () => { m.hidden = true; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc, true); };
  const outside = (e) => { if (!m.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') { close(); anchor.focus(); } };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', esc, true);
  m.onclick = async (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (!act) return;
    close();
    if (act === 'rename') {
      const name = await ask({ title: 'Rename project', value: p.name, ok: 'Save' });
      if (name) { p.name = name.slice(0, 80); await store.saveProject(p); renderProjects(); }
    } else if (act === 'backup') {
      try { download(await store.backupBlob(p), `${safeName(p.name)}.redipod`); } catch (err) { toast('The backup could not be made'); }
    } else if (act === 'clearproc') {
      await store.clearProc(p.id);
      renderProjects();
      toast('Saved studio sound removed. It is prepared again when you open the project.');
    } else if (act === 'delete') {
      const file = await store.loadFile(p.id);
      await store.deleteProject(p.id);
      renderProjects();
      toast(`${p.name} deleted`, { label: 'Undo', run: async () => { await store.restoreProject(p, file); renderProjects(); } });
    }
  };
}

const fmtBytes = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'episode';
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** Keep the recording as 16-bit stems to save memory; the processed versions are added later. */
function toSound(buffer) {
  const n = buffer.length, L = buffer.getChannelData(0), R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
  let peak = 1e-6;
  for (let i = 0; i < n; i++) { const a = Math.abs(L[i]), b = Math.abs(R[i]); if (a > peak) peak = a; if (b > peak) peak = b; }
  const sx = peak / 32000, inv = 1 / sx;
  const x = [new Int16Array(n), new Int16Array(n)];
  for (let i = 0; i < n; i++) { x[0][i] = Math.round(L[i] * inv); x[1][i] = Math.round(R[i] * inv); }
  return { length: n, duration: n / RATE, x, scale: { x: sx, z: sx * 1.25 }, ready: false };
}

function showStart() {
  $('fileInput').value = '';      // the same file can be chosen again
  $('editorView').hidden = true;
  $('startView').hidden = false;
  $('loadingCard').hidden = true;
  $('dropZone').hidden = false;
  renderProjects();
  $('fileInfo').hidden = true;
  $('topActions').hidden = true;
}

function startEditor(file, snd, an, project) {
  app.abort?.abort();
  app.project = project;
  app.file = file;
  app.snd = snd;
  app.duration = snd.duration;
  app.an = an;
  app.playhead = 0;
  app.flags = []; app.cands = []; app.checked = new Set(); app.openKey = null; app.meas = null; app.measOrig = null; app.origLufs = undefined; app.curCheck = null; app.markIn = null;
  app.mode = 'processed';
  if (app.player) app.player.stop();
  app.player = new Player(renderForPlayback);
  app.edits = new Edits(snd.duration);
  app.edits.defaultTail = presets.findPreset(app.presetId).silence;
  app.edits.soundEnd = soundEnd(an.d, null);
  endMove();
  app.startTry = null; app.playheadOff = 0; app.coughs = null; app.lost = null;
  // F-030: judged from the loud parts right away, so it is said before the long processing
  app.bothHear = an.stereo && !an.sameChannels && earlyShare(an.d) > SHARED_LINE;
  if (app.bothHear && !project?.state) toast('Both mics hear both voices about equally. See the note under Levels.');
  const def = lastDefaults();
  if (project?.state) {
    app.edits.state = app.edits.normalize({ ...app.edits.state, ...JSON.parse(JSON.stringify(project.state)) });
    app.voices = project.voices || ['Voice 1', 'Voice 2'];
    app.checked = new Set(project.checked || []);
  } else {
    if (def.sound) app.edits.state.sound = { ...app.edits.state.sound, ...def.sound };
    app.voices = def.voices || ['Voice 1', 'Voice 2'];
  }
  $('saveState').textContent = project ? '· Saved' : '';
  app.edits.on(onEditsChanged);
  $('startView').hidden = true;
  $('loadingCard').hidden = true;
  $('dropZone').hidden = false;
  $('editorView').hidden = false;
  $('fileInfo').hidden = false;
  $('topActions').hidden = false;
  $('fileName').textContent = project?.name || file.name;
  $('fileInput').value = '';
  renderLegend();
  if (!app.view) {
    app.view = new WaveView({
      wrap: $('waveWrap'), canvas: $('waveCanvas'), overlay: $('waveOverlay'), ruler: $('ruler'),
      overviewWrap: $('overviewWrap'), overview: $('overviewCanvas'), overviewBox: $('overviewBox'),
    }, an, app.edits, snd.duration, {
      onSeek: seek,
      onTrim: (which, t) => (which === 'start' ? app.edits.setStart(t) : app.edits.setEnd(t)),
      onCut: cutSelection,
      onRestoreCut: restoreCut,
      onUnfold: (t) => { setFold(false); app.view.centerOn(t); },
      onSelection: (sel) => {
        $('adjustSelBtn').disabled = !sel || !app.snd.ready;
        const it = sel && markedItem();
        // An adjusted part is marked as long as the marking is that part; another place while the marking touches it
        if (!it || !(it.adj ? sameRange(sel, placeRange(it)) : overlaps(sel, placeRange(it)))) app.marked = null;
        if (app.openKey && app.openKey !== app.marked) { app.openKey = null; renderChecks(); }
      },
      keepSelection: () => !!app.openKey && app.openKey === app.marked,
      onOpenAdj: (id) => { const it = places().find((x) => x.adj?.id === id); if (it && it.key !== app.openKey) openCheck(it.key, false, false); },
      onSelectionEdge: resizeAdj,
      onView: (all) => { $('zoomAll').disabled = all; placeDock(); },
      onFlag: (key) => { openCheck(key, true); },
      onRemoveAdj: (id) => { const r = app.edits.state.adj.find((x) => x.id === id); if (r) removeAdjusted(r); },
      onMute: muteSelection,
      onRemoveGap: removeGap,
      onMove: startMove,
      onPlace: placeMove,
      onPutBack: putBack,
      onGapLength: (id, len) => app.edits.live((s) => {
        if (id === 'tail') { const t = app.edits.tailInfo(); s.tail = Math.max(1, len + t.total - t.add); } else { const g = s.gaps.find((x) => x.id === id); if (g) g.len = len; }
      }),
      onGapDone: () => app.edits.endLive(),
      onAdjustSelection: adjustSelection,
      adjLabel,
    });
  } else {
    app.marked = null;
    Object.assign(app.view, { an, edits: app.edits, duration: snd.duration, selection: null, fold: false, flags: [] });
  }
  app.view.playheadOff = 0;
  app.view.centerOn(0, Infinity);
  setFold(false);
  syncSound();
  renderChecks();
  onEditsChanged();
  $('playBtn').focus();
  startProcessing();
}

// ------------------------------------------------------------------ studio sound
/** F-020: save each finished part of the studio sound with the project, and use what is already saved. */
async function procCache(project, snd) {
  if (!project) return null;
  try {
    const meta = await store.startProc(project.id, { version: ENGINE_VERSION, scale: snd.scale.z, total: chunkCount(snd.length) });
    let saving = true;
    return {
      have: new Set(meta.have),
      load: (k) => store.loadChunk(project.id, k),
      save: (k, rec) => {
        if (!saving) return;
        store.saveChunk(project.id, k, rec).catch((err) => {
          saving = false;
          console.warn('Studio sound not saved', err);
          toast(err?.name === 'QuotaExceededError' ? 'Not enough space to save the studio sound, so it is prepared again next time' : 'The studio sound could not be saved, so it is prepared again next time');
        });
      },
    };
  } catch (err) {
    console.warn('Saved studio sound unavailable', err);
    return null;
  }
}

/** F-032: the same for the second step, the echo model. */
async function echoCache(project, snd) {
  if (!project) return null;
  try {
    const meta = await store.startEcho(project.id, { version: ECHO_VERSION, total: chunkCount(snd.length) });
    if (!meta) return null;
    let saving = true;
    return {
      have: new Set(meta.have),
      load: (k) => store.loadEcho(project.id, k),
      loadFix: () => store.loadEchoFix(project.id, FIX_VERSION),
      saveFix: (p) => { store.saveEchoFix(project.id, FIX_VERSION, p).catch((err) => console.warn('Echo changes not saved', err)); },
      save: (k, rec) => { if (saving) store.saveEcho(project.id, k, rec).catch((err) => { saving = false; console.warn('Echo model result not saved', err); }); },
    };
  } catch (err) {
    console.warn('Saved echo model result unavailable', err);
    return null;
  }
}

const wantsModel = () => app.edits.state.sound.method !== 'previous';

/** Step 1 is the same for every recording. Step 2, the echo model, runs when it is chosen and this computer can. */
async function startProcessing() {
  const snd = app.snd, ctl = new AbortController(), gone = () => app.snd !== snd || ctl.signal.aborted;
  app.abort?.abort();
  app.abort = ctl;
  snd.ready = false;
  app.proc = { state: 'running', frac: 0, left: null, steps: 1, step: 1 };
  renderProc();
  try {
    app.modelSupport = await echoSupport();
    if (gone()) return;
    const model = app.modelSupport && !snd.modelFailed && wantsModel(), steps = model ? 2 : 1;
    const report = (step) => (frac, left, loading) => {
      if (gone()) return;
      app.proc = { state: 'running', frac, left, loading, steps, step };
      renderProc();
    };
    if (!snd.voicesKnown) {
      if (!snd.grids) {
        const cache = await procCache(app.project, snd);
        if (gone()) return;
        await processAll(snd, app.an.d, report(1), ctl.signal, cache);
        if (gone()) return;
      }
      if (sharedShare(snd.grids.diff, snd.grids.vadIn) > SHARED_LINE && !(await useShared(snd, gone))) return;
      snd.voicesKnown = true;
      renderShares();
    }
    if (model && !snd.n) {
      report(2)(0, null, false);
      try {
        const cache = await echoCache(app.project, snd);
        if (gone()) return;
        await processEcho(snd, report(2), ctl.signal, cache);
      } catch (err) {
        if (err.name === 'AbortError' || gone()) return;
        console.error(err);
        snd.modelFailed = true;
        toast('The new echo reduction could not run here, so the previous method is used');
      }
    }
    if (gone()) return;
    snd.ready = true;
    app.proc = { state: 'done' };
    app.edits.soundEnd = soundEnd(app.an.d, snd.grids.vadIn);
    listPlaces();
    onEditsChanged();
    renderProc();
    syncSound();
    remeasure(true);
    savePending = true; scheduleSave();
    lookForCoughs(snd, ctl.signal).then(() => lookForLost(snd, ctl.signal));
    if (app.player.playing && app.mode === 'processed') resume();
  } catch (err) {
    if (err.name === 'AbortError' || app.snd !== snd) return;
    console.error(err);
    app.proc = { state: 'error', message: String(err.message || err) };
    renderProc();
  }
}

/** F-066: stops preparing the studio sound. The parts that are done are kept, and startProcessing() goes on from there. */
function stopProcessing() {
  if (app.proc.state !== 'running') return;
  app.abort?.abort();
  app.proc = { ...app.proc, state: 'stopped' };
  renderProc();
}

/** F-040: runs on its own afterwards, so nothing waits for it. What it found is saved with the project. */
async function lookForCoughs(snd, signal) {
  if (app.coughs) return;
  const saved = app.project?.coughs;
  if (saved?.version === COUGH_VERSION) { app.coughs = saved.list; listPlaces(); return; }
  try {
    const list = await findCoughs(snd, app.an.d, signal);
    if (app.snd !== snd) return;
    app.coughs = list;
    if (app.project) { app.project.coughs = { version: COUGH_VERSION, list }; savePending = true; scheduleSave(); }
    if (snd.ready) listPlaces();
  } catch (err) { if (err.name !== 'AbortError') console.warn('Coughs could not be looked for', err); }
}

/** F-054: voices the echo model turned down by mistake. Needs two voices that reach both mics with different delays. */
async function lookForLost(snd, signal) {
  const gone = () => app.snd !== snd || signal.aborted, sh = snd.grids?.shared;
  if (app.lost || !snd.n || gone()) return;
  if (!sh?.two) { app.lost = []; return; }
  const saved = app.project?.lost, key = `${LOST_VERSION}.${ECHO_VERSION}.${FIX_VERSION}`;
  if (saved?.version === key) { app.lost = saved.list; listPlaces(); return; }
  try {
    const st = { ...app.edits.state.sound, echo: 100, keep: 0, balance: 0, music: false, method: 'new' };
    const list = await findLost({
      length: snd.length, x: snd.x, vad: snd.grids.vadIn, lags: [-sh.d1, sh.d2],
      mix: (a, b) => renderRange(snd, a, b, MODEL_INPUT), fin: (a, b) => renderRange(snd, a, b, st),
    }, gone);
    if (!list || gone()) return;
    app.lost = list;
    if (app.project) { app.project.lost = { version: key, list }; savePending = true; scheduleSave(); }
    if (snd.ready) listPlaces();
  } catch (err) { console.warn('Lost voices could not be looked for', err); }
}

/** The To check list follows the method in use, and lists what stands out in the finished sound. */
let listing = 0;
async function listPlaces() {
  const { grids: g, n } = app.snd, used = !!(n && wantsModel());
  const vadOut = used ? n.vad.map((v, k) => (n.back[Math.min(n.back.length - 1, Math.floor(k * 3.2))] > 0.5 ? Math.max(v, g.vadIn[k] ?? 0) : v)) : g.vadOut;
  const run = ++listing, snd = app.snd;
  app.listing = true;
  app.listedFor = used;
  const cands = await judge(snd, findCandidates(app.an, { ...g, vadOut }, app.coughs || []), { ...app.edits.state.sound, echo: 100, keep: 0, balance: 0 }, () => run !== listing || app.snd !== snd);
  if (!cands || run !== listing || app.snd !== snd) return;
  app.cands = cands.concat(used ? lostCandidates(app.lost) : []); app.listing = false;
  app.flags = pickFlags(app.cands, checkSens());
  app.view.flags = flagViews();
  renderChecks();
}

/** Switching method: prepare the echo model's sound the first time it is needed, otherwise just use it. */
function onMethod() {
  const snd = app.snd;
  if (!snd?.ready) return;
  if (wantsModel() && !snd.n && app.modelSupport && !snd.modelFailed) { startProcessing(); return; }
  if (app.listedFor !== !!(snd.n && wantsModel())) listPlaces();
}

const timeLeft = (s) => `about ${s < 90 ? Math.max(1, Math.round(s / 10) * 10) + ' s' : Math.round(s / 60) + ' min'} left`;

function renderProc() {
  const p = app.proc, box = $('procBox');
  box.hidden = p.state === 'done';
  $('checkBody').hidden = p.state !== 'done';
  $('procBtn').textContent = p.state === 'running' ? 'Stop' : p.state === 'stopped' ? 'Continue' : 'Try again';
  $('procBar').hidden = $('procLine').hidden = p.state === 'error';
  if (p.state === 'running') {
    const pc = Math.round(p.frac * 100);
    $('procTitle').textContent = p.loading ? 'Loading saved studio sound' : 'Preparing studio sound';
    $('procStep').textContent = p.steps > 1 ? nb(`Step ${p.step} of ${p.steps}`) : '';
    $('procFill').style.width = Math.max(2, pc) + '%';
    $('procBar').setAttribute('aria-valuenow', pc);
    $('procLeft').textContent = p.left == null ? nb(`${pc} %`) : nb(`${pc} % · ${timeLeft(p.left)}`);
    $('procNote').textContent = 'Runs on this computer. You can listen and cut in the meantime.';
    $('modeProcessedText').textContent = nb(`Processed ${pc} %`);
  } else if (p.state === 'stopped') {
    const pc = Math.round(p.frac * 100);
    $('procTitle').textContent = 'Studio sound paused';
    $('procLeft').textContent = nb(`${pc} %`);
    $('procNote').textContent = app.project ? 'The finished parts are saved. You can go on editing.' : 'You can go on editing.';
    $('modeProcessedText').textContent = nb(`Processed ${pc} %`);
  } else if (p.state === 'error') {
    $('procTitle').textContent = 'Studio sound stopped';
    $('procLeft').textContent = '';
    $('procNote').textContent = 'Something went wrong while preparing the sound. Your edits are safe.';
    $('modeProcessedText').textContent = 'Processed';
  } else {
    $('modeProcessedText').textContent = 'Processed';
  }
  const ready = app.snd?.ready;
  $('modeProcessed').disabled = !ready;
  for (const id of ['echoRange', 'balRange', 'keepRange', 'musicCheck', 'resetSoundBtn', 'methodPrevious']) $(id).disabled = !ready;
  $('adjustSelBtn').disabled = !ready || !app.view?.selection;
  setMode(app.mode, false);
  syncExportWait();
}

function effectiveMode() { return app.snd?.ready ? app.mode : 'original'; }

/** F-034: jump to the talk after the clearest pause near the beginning. Pressing again tries the next one. */
function findStart() {
  if (!app.snd) return;
  const list = startCandidates(app.an.d, app.snd.grids?.vadIn, app.duration);
  if (!list.length) { toast('No clear pause near the beginning. Set the start by hand.'); return; }
  const same = app.startTry && Math.abs(app.edits.state.start - app.startTry.t) < 0.01;
  const n = same ? (app.startTry.n + 1) % list.length : 0, c = list[n];
  app.startTry = { n, t: c.t };
  if (same && list.length === 1) toast('This is the only clear pause near the beginning');
  else {
    app.edits.setStart(c.t);
    toast(nb(`Start at ${fmtTime(c.t, true)}, after ${c.pause.toFixed(1)} s of silence`) + (list.length > 1 ? `. ${nb(`${n + 1} of ${list.length}`)}, press again for the next` : ''), { label: 'Undo', run: undo });
  }
  app.view.follow(c.t);
  playFrom(c.t);
}

/** F-034: end where the talk stops. The silence after it is worked out from the sound itself. */
function findEnd() {
  if (!app.snd) return;
  const g = app.snd.grids;
  if (!g) { toast('The end can be found when the studio sound is ready'); return; }
  let t = speechEnd(g.vadIn) ?? soundEnd(app.an.d, null)(app.duration) + 0.35;
  if (app.edits.state.sound.music) for (let k = g.music.length - 1; k > 0; k--) if (g.music[k] > 0.5) { t = Math.max(t, (k + 1) * 0.01); break; }
  t = Math.min(app.duration, t + 0.6);
  if (Math.abs(app.edits.state.end - t) < 0.01) toast('The end is already where the talk stops');
  else { app.edits.setEnd(t); toast(nb(`End at ${fmtTime(t, true)}, where the talk stops`), { label: 'Undo', run: undo }); }
  const from = Math.max(app.edits.state.start, t - 4);
  app.view.follow(from);
  playFrom(from);
}

/** F-036 */
function insertSilence() {
  if (!app.snd) return;
  const { start, end } = app.edits.state, t = Math.max(start, Math.min(end, currentTime()));
  stopPlayback();
  app.edits.addGap(t, 1);
  toast('1 s of silence added. Drag its right edge to change the length.', { label: 'Undo', run: undo });
}
function removeGap(id) {
  app.edits.removeGap(id);
  toast('Silence removed', { label: 'Undo', run: undo });
}
/** F-039 */
function muteSelection() {
  const sel = app.view.selection;
  if (!sel) return;
  app.view.setSelection(null);
  app.edits.addMute(sel[0], sel[1]);
  toast(app.snd.ready ? 'Made silent, same length' : 'Made silent. You hear it when the studio sound is ready.', { label: 'Undo', run: undo });
}

/** F-037: the marked part is picked up, and the next click on the waveform says where it goes. */
function startMove() {
  const sel = app.view.selection;
  if (!sel) return;
  app.view.setSelection(null);
  app.view.setPlacing({ a: sel[0], b: sel[1] });
  $('moveText').textContent = `Click where the marked ${nb(fmtTime(sel[1] - sel[0], true))} should go.`;
  $('moveBar').hidden = false;
}
function endMove() { app.view?.setPlacing(null); $('moveBar').hidden = true; }
function placeMove(to) {
  const p = app.view.placing;
  endMove();
  if (!p) return;
  const id = app.edits.addMove(p.a, p.b, to);
  if (!id) { toast('The part is already there'); return; }
  app.view.centerOn((p.a + p.b) / 2);
  toast('Part moved', { label: 'Undo', run: undo });
}
function putBack(id) {
  app.edits.removeMove(id);
  toast('Part put back', { label: 'Undo', run: undo });
}

function setTail(v) {
  draft.silence = v;
  app.edits.setTail(v);
  renderExport();
}

// ------------------------------------------------------------------ shorten pauses (F-038)
const PAUSES_KEY = 'redipod.pauses.v1';
let pauseSet = { over: 1.5, to: 0.8 };
try { const v = JSON.parse(localStorage.getItem(PAUSES_KEY)); if (v?.over > 0 && v?.to > 0) pauseSet = v; } catch (e) { /* defaults */ }

/** What Shorten pauses would take out: the middle of every long pause between the start and the end. */
function pauseCuts() {
  const s = app.edits.state, own = s.cuts.filter((c) => c[2] !== 'pause'), tail = app.edits.tailInfo(), out = [];
  for (const [a, b] of findPauses(app.an.d, app.snd.grids?.vadIn, pauseSet.over, app.duration)) {
    if (a < s.start || b > s.end || (a <= tail.at && b > tail.from) || b - a <= pauseSet.to + 0.05) continue;
    if (own.some(([p, q]) => p < b && q > a) || s.gaps.some((g) => g.t >= a && g.t <= b)) continue;
    out.push([a + pauseSet.to / 2, b - pauseSet.to / 2]);
  }
  return out;
}
function renderPauses() {
  pauseSet.to = Math.min(pauseSet.to, pauseSet.over);
  $('pauseOver').textContent = nb(`${pauseSet.over.toFixed(1)} s`);
  $('pauseTo').textContent = nb(`${pauseSet.to.toFixed(1)} s`);
  const list = pauseCuts(), saved = list.reduce((s, [a, b]) => s + b - a, 0);
  $('pauseFound').textContent = list.length ? nb(`${list.length} ${list.length === 1 ? 'pause' : 'pauses'}, ${saved < 60 ? saved.toFixed(1) + ' s' : fmtTime(saved)} shorter`) : 'No pauses that long';
  $('pauseDo').disabled = !list.length;
}
function openPauses() {
  if (!app.snd) return;
  if (!app.snd.grids) { toast('Pauses can be found when the studio sound is ready'); return; }
  renderPauses();
  $('pausesDialog').showModal();
}
function bindPauses() {
  const step = (id, key, by, min, max) => $(id).addEventListener('click', () => {
    pauseSet[key] = Math.round(Math.max(min, Math.min(max, pauseSet[key] + by)) * 10) / 10;
    renderPauses();
  });
  step('pauseOverMinus', 'over', -0.5, 0.5, 10); step('pauseOverPlus', 'over', 0.5, 0.5, 10);
  step('pauseToMinus', 'to', -0.1, 0.2, 5); step('pauseToPlus', 'to', 0.1, 0.2, 5);
  $('pausesDialog').addEventListener('close', () => {
    if ($('pausesDialog').returnValue !== 'ok') return;
    try { localStorage.setItem(PAUSES_KEY, JSON.stringify(pauseSet)); } catch (e) { /* not remembered */ }
    const list = pauseCuts();
    app.edits.setPauseCuts(list);
    toast(`${list.length} ${list.length === 1 ? 'pause' : 'pauses'} shortened`, { label: 'Undo', run: undo });
  });
}

// ------------------------------------------------------------------ sound settings
/** app.mode is the listener's choice; until the studio sound is ready, the original plays. */
function setMode(mode, replay = true) {
  const before = effectiveMode();
  app.mode = mode;
  const now = effectiveMode();
  $('modeOriginal').setAttribute('aria-pressed', String(now === 'original'));
  $('modeProcessed').setAttribute('aria-pressed', String(now === 'processed'));
  const changed = before !== now;
  $('compareHint').hidden = !app.snd?.ready;
  if (changed && replay && app.player?.playing) resume();
}

function syncSound() {
  const s = app.edits.state.sound;
  $('echoRange').value = s.echo;
  $('echoOut').textContent = nb(`${s.echo} %`);
  $('balRange').value = s.balance;
  const [v1, v2] = app.voices;
  $('balOut').textContent = s.balance === 0 ? 'Even' : nb(s.balance > 0 ? `${v1} +${s.balance} dB` : `${v2} +${-s.balance} dB`);
  $('balLo').textContent = `${v2} louder`; $('balHi').textContent = `${v1} louder`;
  $('keepRange').value = s.keep;
  $('keepOut').textContent = nb(`${s.keep} %`);
  $('musicCheck').checked = !!s.music;
  const can = app.modelSupport !== false && !app.snd?.modelFailed, used = can && s.method !== 'previous';
  $('methodNew').disabled = !app.snd?.ready || !can;
  $('methodNew').setAttribute('aria-pressed', String(used));
  $('methodPrevious').setAttribute('aria-pressed', String(!used));
  $('methodHelp').textContent = can ? 'New removes more of the room.' : 'New needs a browser and graphics chip with WebGPU. Previous is used here.';
  $('micNote').hidden = !app.snd?.grids?.shared;
  const m = app.meas;
  if (!app.snd?.ready) $('echoHelp').textContent = 'Measured when the studio sound is ready';
  else if (m?.echoDb != null) $('echoHelp').textContent = s.echo === 0 ? 'Room sound as recorded' : `About ${nb(Math.round(m.echoDb) + ' dB')} less room sound in pauses`;
  if (m?.voiceDiff != null) {
    const d = m.voiceDiff, a = Math.abs(d);
    $('balHelp').textContent = a < 0.5 ? 'The voices end up equally loud' : `${d > 0 ? v1 : v2} ends up ${nb(a.toFixed(1) + ' dB')} louder`;
  } else $('balHelp').textContent = 'On top of the automatic levelling';
}

let measureTimer = 0, measureRun = 0;
function remeasure(now = false) {
  clearTimeout(measureTimer);
  if (!app.snd?.ready) return;
  measureTimer = setTimeout(async () => {
    const run = ++measureRun, snd = app.snd, stale = () => run !== measureRun || app.snd !== snd;
    const segs = app.edits.segments(), st = JSON.parse(app.edits.snapshot());
    const m = await measure(snd, st.sound, st.adj, segs, 'processed', stale);
    if (!m || stale()) return;
    app.meas = m;
    if (!app.measOrig) app.measOrig = await measure(snd, st.sound, [], segs, 'original', stale);
    if (stale()) return;
    syncSound();
    renderLevels(app.edits.segments());
  }, now ? 0 : 400);
}

function listenGain(mode) {
  const p = presets.findPreset(app.presetId), target = p.lufs ?? -19;
  if (mode === 'processed') return target - (app.meas?.lufs ?? -1);
  if (app.origLufs === undefined) app.origLufs = stereoLoudness(app.snd);
  return app.origLufs == null ? 0 : target - app.origLufs;
}

function renderForPlayback(a, b) {
  const st = app.edits.state, mode = effectiveMode();
  const g = Math.pow(10, listenGain(mode) / 20);
  // Original as recorded, one mic per side; mixing the mics would sound hollow (they are a few ms apart)
  const chans = mode === 'original' ? renderOriginalStereo(app.snd, a, b) : [renderRange(app.snd, a, b, st.sound, st.adj, mode)];
  for (const y of chans) { for (let i = 0; i < y.length; i++) y[i] *= g; limit(y, 0.98); }
  return chans.length > 1 ? chans : chans[0];
}

function bindSliders() {
  const live = (key, el, parse = Number) => {
    el.addEventListener('input', () => app.edits.live((s) => { s.sound[key] = parse(el.value); }));
    el.addEventListener('change', () => app.edits.endLive());
  };
  live('echo', $('echoRange'));
  live('balance', $('balRange'));
  live('keep', $('keepRange'));
  $('musicCheck').addEventListener('change', (e) => app.edits.commit((s) => { s.sound.music = e.target.checked; }));
  for (const [id, v] of [['methodNew', 'new'], ['methodPrevious', 'previous']]) $(id).addEventListener('click', () => app.edits.commit((s) => { s.sound.method = v; }));
  $('resetSoundBtn').addEventListener('click', () => { if (app.edits.resetSound()) toast('Sound settings reset', { label: 'Undo', run: undo }); });
  $('advancedBtn').addEventListener('click', () => {
    const open = $('advanced').hidden;
    $('advanced').hidden = !open;
    $('advancedBtn').setAttribute('aria-expanded', String(open));
  });
  $('modeOriginal').addEventListener('click', () => setMode('original'));
  $('modeProcessed').addEventListener('click', () => setMode('processed'));
  $('procBtn').addEventListener('click', () => (app.proc.state === 'running' ? stopProcessing() : startProcessing()));
  $('adjustSelBtn').addEventListener('click', adjustSelection);
  $('clockNow').addEventListener('click', editClock);
  $('clockInput').addEventListener('keydown', onClockKey);
  $('clockInput').addEventListener('blur', () => leaveClock(false));
  $('sensFewer').addEventListener('click', () => setCheckSens('fewer'));
  $('sensMore').addEventListener('click', () => setCheckSens('more'));
}

// ------------------------------------------------------------------ checklist and local adjustments
const CTRL = {
  lift: { key: 'level', name: 'Lift', min: 0, max: 6, step: 0.5, fmt: (v) => (v === 0 ? 'None' : `+${v} dB`), lo: '0 dB', hi: '+6 dB' },
  level: { key: 'level', name: 'Level here', min: -6, max: 6, step: 0.5, fmt: (v) => (v === 0 ? 'As rest' : `${v > 0 ? '+' : '−'}${Math.abs(v)} dB`), lo: 'Quieter', hi: 'Louder' },
  echo: { key: 'echo', name: 'Echo reduction here', min: -50, max: 50, step: 5, fmt: (v) => (v === 0 ? 'As rest' : `${v > 0 ? '+' : '−'}${Math.abs(v)} %`), lo: 'Less', hi: 'More' },
  orig: { key: 'orig', name: 'Original here', min: 0, max: 60, step: 5, fmt: (v) => `${v} %`, lo: '0 %', hi: '60 %' },
};
const KIND_CTRLS = { lost: ['echo', 'orig', 'level'], cough: ['level'], quiet: ['lift', 'echo', 'orig'], laugh: ['echo', 'orig'], loud: ['level', 'echo'], bang: ['level', 'orig'], custom: ['level', 'echo', 'orig'] };

function adjLabel(r) {
  if (r.mute) return 'Silent';
  const parts = [];
  if (r.level) parts.push(`${r.level > 0 ? '+' : '−'}${Math.abs(r.level)} dB`);
  if (r.echo) parts.push(`echo ${r.echo > 0 ? '+' : '−'}${Math.abs(r.echo)} %`);
  if (r.orig) parts.push(`original ${r.orig} %`);
  return parts.length ? parts.join(' · ') : 'No change';
}

/** The places the app found, by time. */
function checkItems() {
  const adj = app.edits.state.adj;
  return app.flags.map((f) => ({ ...f, label: KIND_LABEL[f.kind], help: KIND_HELP[f.kind], adj: adj.find((r) => r.key === f.key) })).sort((p, q) => p.a - q.a);
}
/** The adjusted parts that are not in the To check list now: made by hand, silenced, or at a place only More lists. */
function ownItems(found) {
  return app.edits.state.adj.filter((r) => !found.some((x) => x.adj === r)).map((r) => {
    const kind = r.mute ? 'mute' : r.key?.split('-')[0], known = KIND_LABEL[kind];
    return { kind: r.mute || known ? kind : 'custom', key: r.key || r.id, a: r.a, b: r.b, label: r.mute ? 'Silenced part' : known || 'Your selection', adj: r };
  });
}
/** Everything that can be opened under the waveform (F-055). */
function places() { const found = checkItems(); return found.concat(ownItems(found)); }

// F-025: how many places to list. Fewer lists only clear cases; More also the borderline ones.
const SENS_KEY = 'redipod.checkSens.v1';
function checkSens() { try { return localStorage.getItem(SENS_KEY) === 'more' ? 'more' : 'fewer'; } catch (e) { return 'fewer'; } }
function setCheckSens(sens) {
  try { localStorage.setItem(SENS_KEY, sens); } catch (e) { /* keep for this visit only */ }
  syncSensButtons();
  if (!app.snd?.ready) return;
  app.flags = pickFlags(app.cands, sens);
  if (app.curCheck && !checkItems().some((x) => x.key === app.curCheck)) app.curCheck = null;
  renderChecks();
  savePending = true; scheduleSave();
}
function syncSensButtons() {
  const s = checkSens();
  $('sensFewer').setAttribute('aria-pressed', String(s === 'fewer'));
  $('sensMore').setAttribute('aria-pressed', String(s === 'more'));
}

function flagViews() {
  return app.flags.map((f) => ({ ...f, label: KIND_LABEL[f.kind], done: app.checked.has(f.key) }));
}

function renderChecks() {
  const list = $('checkList');
  if (!app.snd?.ready) { keepRows(list, []); $('checkLeft').textContent = ''; renderDock(); return; }
  const items = checkItems();
  const flagsLeft = app.flags.filter((f) => !app.checked.has(f.key)).length;
  $('checkLeft').textContent = app.flags.length ? nb(`${flagsLeft} of ${app.flags.length} left`) : '';
  const moreCount = checkSens() === 'fewer' ? pickFlags(app.cands || [], 'more').length : 0;
  $('checkIntro').textContent = app.flags.length ? 'Places the app was unsure about. Listen, adjust if needed, and tick them off.'
    : moreCount ? `Nothing clear stood out. More lists ${moreCount} borderline ${moreCount === 1 ? 'place' : 'places'}.` : 'Nothing stood out. Select a part of the waveform to adjust it.';
  const kinds = [...new Set(app.flags.map((f) => f.kind))];
  $('checkKinds').replaceChildren(...kinds.map((k) => {
    const s = document.createElement('span');
    s.innerHTML = `<i style="background:var(--flag-${k === 'bang' ? 'loud' : k})"></i>`;
    s.append(`${KIND_LABEL[k]} ${app.flags.filter((f) => f.kind === k).length}`);
    return s;
  }));
  $('checkKinds').hidden = !kinds.length;
  syncSensButtons();
  const focused = document.activeElement?.dataset?.focusKey;
  keepRows(list, items.map((it) => ({
    key: it.key, make: () => checkRow(it),
    sig: JSON.stringify([it.n, it.kind, it.a, it.b, app.openKey === it.key, app.checked.has(it.key), app.curCheck === it.key, it.adj && adjLabel(it.adj)]),
  })));
  renderDock();
  renderEditsList();
  if (focused && document.activeElement?.dataset?.focusKey !== focused) document.querySelector(`[data-focus-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  if (app.view) { app.view.flags = flagViews(); app.view.draw(); }
}

function iconBtn(cls, label, svg, key) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = `btn btn-icon ${cls}`; b.setAttribute('aria-label', label);
  b.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`;
  if (key) b.dataset.focusKey = key;
  return b;
}

function checkRow(it) {
  const li = document.createElement('li');
  const open = app.openKey === it.key, done = app.checked.has(it.key);
  li.className = (open ? 'open ' : '') + (done ? 'done ' : '') + (app.curCheck === it.key ? 'current' : '');
  li.dataset.key = it.key;
  const row = document.createElement('div');
  row.className = 'check-row';
  const color = `var(--flag-${it.kind === 'bang' ? 'loud' : it.kind})`;
  row.innerHTML = `<span class="n" style="background:${color}"></span><span class="t num"></span><span class="k"><span></span><small></small></span>`;
  row.querySelector('.n').textContent = it.n;
  row.querySelector('.t').textContent = fmtTime(it.a + 0.3);
  row.querySelector('.k > span').textContent = it.label;
  const sub = row.querySelector('.k small');
  sub.textContent = sub.title = it.adj && adjLabel(it.adj) !== 'No change' ? adjLabel(it.adj) : it.help;
  const t = fmtTime(it.a);
  const adjB = iconBtn('', `Adjust ${it.label.toLowerCase()} at ${t}`, '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>', it.key + ':adj');
  adjB.setAttribute('aria-expanded', String(open));
  adjB.onclick = () => (open ? closeDock() : openCheck(it.key));
  const play = iconBtn('', `Listen at ${t}`, '<path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none"/>', it.key + ':play');
  play.onclick = () => listenAt(it);
  row.append(adjB, play);
  const ok = iconBtn('', `Mark ${t} as checked`, '<path d="M5 12l5 5 9-10"/>', it.key + ':ok');
  ok.setAttribute('aria-pressed', String(done));
  ok.onclick = () => { done ? app.checked.delete(it.key) : app.checked.add(it.key); renderChecks(); scheduleSave(); };
  row.append(ok);
  li.append(row);
  return li;
}

// F-057: the controls for the place that is open sit right under the waveform, level with its marking.
function renderDock() {
  const dock = $('adjDock'), it = app.openKey && app.snd?.ready ? places().find((x) => x.key === app.openKey) : null;
  if (!it) { app.openKey = null; keepRows(dock, []); dock.hidden = true; return; }
  dock.hidden = false;
  // Not made anew under the pointer while a slider is dragged
  if (!app.sliding || !dock.firstElementChild) keepRows(dock, [{ key: it.key, sig: JSON.stringify([it.kind, it.label, it.exact, it.adj?.id, it.adj && adjLabel(it.adj)]), make: () => adjPanel(it) }]);
  placeDock();
  syncPlaying();
}

/** Keeps the controls level with the marking, and its times up to date while an edge is dragged. */
function placeDock() {
  const dock = $('adjDock'), panel = dock.firstElementChild, sel = app.view?.selection;
  if (dock.hidden || !panel || !sel) return;
  const [a, b] = app.view.selX(), w = dock.clientWidth, half = panel.offsetWidth / 2, mid = Math.max(16, Math.min(w - 16, (Math.max(0, a) + Math.min(w, b)) / 2));
  const left = Math.max(0, Math.min(w - 2 * half, mid - half));
  panel.style.marginLeft = `${left}px`;
  panel.style.setProperty('--tip', `${Math.max(18, Math.min(2 * half - 18, mid - left))}px`);
  panel.querySelector('.adj-range').textContent = nb(`${fmtTime(sel[0], true)} – ${fmtTime(sel[1], true)} · ${(sel[1] - sel[0]).toFixed(1)} s`);
}

function textBtn(text, onclick, cls = '') {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: `btn btn-small ${cls}`, textContent: text });
  b.onclick = onclick;
  return b;
}

/** Takes away an adjustment, or brings back the sound of a silenced part, from the waveform or from Edits. */
function removeAdjusted(r) {
  if (app.openKey && places().find((x) => x.key === app.openKey)?.adj?.id === r.id && !checkItems().some((x) => x.key === app.openKey)) closeDock();
  app.edits.removeAdj(r.id);
  toast(r.mute ? 'Sound is back' : 'Adjustment removed', { label: 'Undo', run: undo });
}

function closeDock() {
  const key = app.openKey;
  if (app.marked === key) app.view.setSelection(null);
  app.openKey = null; app.sliding = false;
  renderChecks();
  if (key) document.querySelector(`[data-focus-key="${CSS.escape(key + ':adj')}"], [data-focus-key="${CSS.escape(key + ':edit')}"]`)?.focus({ preventScroll: true });
}

function adjPanel(it) {
  const p = document.createElement('div');
  p.className = 'adj-panel';
  p.innerHTML = '<div class="adj-head"><b></b><span class="adj-range small muted num"></span></div>';
  p.querySelector('b').textContent = it.label;
  const ctrls = KIND_CTRLS[it.kind] || [];
  if (ctrls.length) {
    // F-056: hear only this part, once or over and over
    const play = textBtn('Play this part', () => (app.range && app.player.playing ? stopPlayback() : playRange(app.view.selection)), 'adj-play');
    play.dataset.focusKey = `${it.key}:part`;
    const rep = textBtn('Repeat', () => { app.repeat = !app.repeat; rep.setAttribute('aria-pressed', String(app.repeat)); }, 'adj-repeat');
    rep.setAttribute('aria-pressed', String(!!app.repeat));
    rep.dataset.focusKey = `${it.key}:repeat`;
    p.firstElementChild.append(play, rep);
    const box = document.createElement('div');
    box.className = 'adj-sliders';
    p.append(box);
    for (const c of ctrls) box.append(adjSlider(it, c));
  }
  const act = document.createElement('div');
  act.className = 'adj-actions';
  if (it.exact) {
    // A cough or a bang: take it out, or keep the length and make it silent
    const finish = (text) => { app.checked.add(it.key); closeDock(); scheduleSave(); toast(text, { label: 'Undo', run: undo }); };
    act.append(textBtn('Cut out', () => { app.edits.addCut(...(markOf(it) || it.exact)); finish(`${it.label} cut out`); }),
      textBtn('Make silent', () => { app.edits.addMute(...(markOf(it) || it.exact)); finish(`${it.label} made silent, same length`); }));
  }
  if (!it.n) {
    act.append(textBtn(it.kind === 'mute' ? 'Restore the sound' : 'Remove', () => {
      closeDock(); app.edits.removeAdj(it.adj.id);
      $('undoBtn').focus({ preventScroll: true });
      toast(it.kind === 'mute' ? 'Sound is back' : 'Adjustment removed', { label: 'Undo', run: undo });
    }));
  } else act.append(textBtn('Reset', () => { if (it.adj) app.edits.removeAdj(it.adj.id); }));
  act.append(textBtn('Done', () => { if (it.n || KIND_LABEL[it.kind]) app.checked.add(it.key); closeDock(); scheduleSave(); }, 'btn-primary'));
  const note = document.createElement('span');
  note.className = 'small muted';
  note.textContent = it.kind === 'lost' ? 'Try less echo reduction here, and compare with Original.' : ctrls.length ? 'Drag the edges of the marking to change the length. Only this part is affected.' : 'Drag the edges of the marking to change the length.';
  act.prepend(note);
  p.append(act);
  return p;
}

function adjSlider(it, c) {
  const d = CTRL[c], v = it.adj?.[d.key] ?? 0;
  const lab = document.createElement('label');
  lab.className = 'slider';
  lab.innerHTML = `<span class="slider-head"><span></span><output class="num"></output></span><input type="range"><span class="slider-scale num"><span></span><span></span></span>`;
  lab.querySelector('.slider-head > span').textContent = d.name;
  const out = lab.querySelector('output');
  out.textContent = nb(d.fmt(v));
  const r = lab.querySelector('input');
  Object.assign(r, { min: d.min, max: d.max, step: d.step, value: Math.max(d.min, Math.min(d.max, v)) });
  r.dataset.focusKey = `${it.key}:${c}`;
  const [lo, hi] = lab.querySelectorAll('.slider-scale span');
  lo.textContent = d.lo; hi.textContent = d.hi;
  r.addEventListener('input', () => {
    const val = Number(r.value);
    app.sliding = true;      // the panel is not drawn again under the pointer
    out.textContent = nb(d.fmt(val));
    const id = ensureAdj(it);
    app.edits.live((s) => { const a = s.adj.find((x) => x.id === id); if (a) a[d.key] = val; });
  });
  r.addEventListener('change', () => { app.sliding = false; app.edits.endLive(); });
  return lab;
}

/** The adjustment region for a checklist item, created on first use. */
function ensureAdj(it) {
  const found = app.edits.state.adj.find((r) => r.key === it.key);
  if (found) return found.id;
  const [a, b] = markOf(it) || [it.a, it.b];
  app.edits.live((s) => {
    s.adj.push({ id: 'a' + Date.now().toString(36), key: it.key, a, b, level: 0, echo: 0, orig: 0 });
  });
  return app.edits.state.adj.find((r) => r.key === it.key).id;
}

// F-051: a place that is chosen in the list is zoomed in on and marked. The marking can be changed on the waveform, and
// what is done in the panel applies to it.
const overlaps = ([a, b], [p, q]) => a < q && b > p, sameRange = ([a, b], [p, q]) => Math.abs(a - p) < 0.001 && Math.abs(b - q) < 0.001;
/** The part of the recording a place in the list is about. */
function placeRange(it) { return it.adj ? [it.adj.a, it.adj.b] : it.exact ? [...it.exact] : [it.a, it.b]; }
/** The marking for this place, or null when there is none. */
function markOf(it) { return app.marked === it.key ? app.view.selection : null; }
function markedItem() { return app.marked ? places().find((x) => x.key === app.marked) : null; }
function focusPlace(it, zoom = true) {
  const [a, b] = markOf(it) || placeRange(it);
  if (zoom) app.view.centerOn((a + b) / 2, Math.max(6, 3 * (b - a)));
  app.marked = it.key;
  app.view.setSelection([a, b]);
}
/** The edges of the marking were changed: an adjusted part follows. Returns the marking to use. */
function resizeAdj(from, to) {
  const r = markedItem()?.adj;
  if (r && sameRange([r.a, r.b], from)) {
    // Not shorter than an adjustment can be
    const min = r.mute ? 0.05 : 0.2;
    if (to[1] - to[0] < min) to = Math.abs(to[0] - from[0]) > 0.001 ? [Math.max(from[0], from[1] - min), from[1]] : [from[0], Math.min(from[1], from[0] + min)];
    if (app.range) app.range = to;
    app.edits.commit((s) => { const x = s.adj.find((y) => y.id === r.id); if (x) [x.a, x.b] = to; });
  } else if (app.range) app.range = to;
  return to;
}

function openCheck(key, scroll = false, zoom = true) {
  const it = places().find((x) => x.key === key);
  if (!it) return;
  app.sliding = false;
  // Marked first, so the panel opens where the marking is
  app.openKey = null;
  focusPlace(it, zoom);
  app.openKey = key;
  renderChecks();
  // The waveform and the controls both in view, also when the list is further down the page
  $('waveWrap').scrollIntoView({ block: 'nearest', behavior: 'instant' });
  $('adjDock').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  $('adjDock').querySelector('input, button')?.focus({ preventScroll: true });
  if (!app.player.playing) seek(app.view.selection[0]);
  if (scroll) document.querySelector(`.editor-side li[data-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function listenAt(it) {
  focusPlace(it);
  // One second before, as the episode is heard: what comes before may be a silence or a moved part
  const { t, off } = app.edits.whereIs(Math.max(0, keptPosition(app.view.selection[0]) - 1));
  app.playhead = t; app.playheadOff = off;
  playFrom(t, off);
}

function adjustSelection() {
  const sel = app.view.selection;
  if (!sel || !app.snd?.ready) return;
  // The marking belongs to a place in the list: adjust that place
  if (markedItem()) { openCheck(app.marked, true, false); return; }
  const key = 'sel-' + Date.now().toString(36);
  app.edits.addAdj({ key, a: sel[0], b: sel[1] });
  openCheck(key, true, false);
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
    b.innerHTML = `<span class="voice-dot" style="background:var(--voice-${i + 1})"></span><span></span><span class="voice-share num" hidden></span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>`;
    b.children[1].textContent = app.voices[i];
    b.onclick = async () => {
      const name = await ask({ title: 'Name this voice', text: i === 0 ? 'The left microphone.' : 'The right microphone.', value: app.voices[i], ok: 'Save' });
      if (name) { app.voices[i] = name.slice(0, 40); renderLegend(); syncSound(); scheduleSave(); }
    };
    leg.append(b);
  }
  renderShares();
}

/** F-053: each voice's estimated share of the talk in the finished episode, next to its name. */
function renderShares() {
  const both = [...$('legend').children], silenced = app.edits.state.adj.filter((r) => r.mute);
  const one = both.length === 2 && app.snd?.voicesKnown ? talkShare(app.snd.grids, app.edits.segments(), silenced) : null;
  both.forEach((b, i) => {
    const el = b.querySelector('.voice-share'), pc = i ? 100 - Math.round(one * 100) : Math.round(one * 100);
    el.hidden = one == null;
    el.textContent = one == null ? '' : nb(`~${pc} % of talk`);
    b.title = one == null ? '' : 'Estimated for the finished episode, without pauses';
    b.setAttribute('aria-label', `Rename ${app.voices[i]}` + (one == null ? '' : nb(`, about ${pc} % of the talk`)));
  });
}

function onEditsChanged() {
  const e = app.edits, segs = e.segments();
  $('undoBtn').disabled = !e.undoStack.length;
  $('redoBtn').disabled = !e.redoStack.length;
  $('fileLength').textContent = nb(`${fmtTime(app.duration)} → ${fmtTime(e.keptDuration())}`);
  $('clockTotal').textContent = fmtTime(e.keptDuration());
  renderEditsList();
  renderLevels(segs);
  renderShares();
  syncSound();
  renderChecks();
  if (app.view) app.view.draw();
  remeasure();
  scheduleSave();
  if (app.player.playing) (e.liveBefore ? resumeSoon : resume)();
  onMethod();
}

/** Everything that was changed, in groups (F-061). */
function renderEditsList() {
  const { start, end, adj } = app.edits.state, d = app.duration, rows = [];
  const secs = (s) => nb(s < 60 ? `${s.toFixed(1)} s` : fmtTime(s));
  let group = null;
  const head = (title) => { group = { key: `group:${title}`, title, n: 0, make: () => {
    const li = document.createElement('li'), n = document.createElement('span'), { title: t, n: count } = rows.find((x) => x.key === `group:${title}`);
    li.className = 'group'; n.className = 'num'; n.textContent = count; li.append(t, n);
    return li;
  } }; };
  /** go = recording time to jump to, or the key of the place to open under the waveform. */
  const row = (key, color, title, sub, label, aria, fn, go, dep = '') => {
    if (!group.n++) rows.push(group);
    const open = typeof go === 'string' && app.openKey === go;
    rows.push({ key, sig: JSON.stringify([title, sub, label, go, open, dep]), make: () => {
      const li = document.createElement('li'), jump = () => { if (typeof go === 'string') { app.openKey === go ? closeDock() : openCheck(go); } else { app.view.centerOn(go); seek(go); } };
      if (open) li.className = 'open';
      if (typeof go === 'string') li.dataset.key = go;
      li.innerHTML = `<span class="kind" style="background:${color}"></span><button type="button" class="what"><span></span><small class="num"></small></button>`;
      const what = li.querySelector('.what');
      what.firstChild.textContent = title; what.lastChild.textContent = sub;
      what.onclick = jump;
      if (typeof go === 'string') { what.dataset.focusKey = `${go}:edit`; what.setAttribute('aria-expanded', String(open)); }
      const b = textBtn(label, fn);
      b.setAttribute('aria-label', aria);
      const j = iconBtn('btn-quiet', `Go to ${title.toLowerCase()}`, '<path d="M9 6l6 6-6 6"/>');
      j.onclick = jump;
      li.append(b, j);
      return li;
    } });
  };
  head('Start and end');
  if (start > 0.001) row('start', 'var(--accent)', `Start ${fmtTime(start, true)}`, nb(`First ${secs(start)} removed`), 'Reset', 'Reset the start', () => app.edits.setStart(0), start);
  if (end < d - 0.001) row('end', 'var(--accent)', `End ${fmtTime(end, true)}`, nb(`Last ${secs(d - end)} removed`), 'Reset', 'Reset the end', () => app.edits.setEnd(d), end);
  head('Cuts and silence');
  const cuts = app.edits.activeCuts(), short = cuts.filter((c) => c.pause), timed = [];
  for (const c of cuts) if (!c.pause) timed.push([c.a, () => row(`cut:${c.a}`, 'var(--cut)', `Cut ${fmtTime(c.a, true)}`, nb(`${secs(c.b - c.a)} removed`), 'Restore', `Restore cut at ${fmtTime(c.a)}`, () => restoreCut(c.i), c.a, c.i)]);
  for (const g of app.edits.activeGaps()) timed.push([g.t, () => row(`gap:${g.id}`, 'var(--gap)', `Silence ${fmtTime(g.t, true)}`, nb(`${secs(g.len)} added`), 'Remove', `Remove the silence at ${fmtTime(g.t)}`, () => removeGap(g.id), g.t)]);
  for (const r of adj) if (r.mute) timed.push([r.a, () => row(`mute:${r.id}`, 'var(--gap)', `Silenced ${fmtTime(r.a, true)}`, nb(`${secs(r.b - r.a)}, same length`), 'Restore', `Restore the sound at ${fmtTime(r.a)}`, () => removeAdjusted(r), r.key || r.id)]);
  for (const m of app.edits.state.moves) timed.push([m.a, () => row(`move:${m.id}`, 'var(--move)', `Moved ${fmtTime(m.a, true)}`, nb(`${secs(m.b - m.a)}, to before ${fmtTime(m.to, true)}`), 'Put back', `Put back the part from ${fmtTime(m.a)}`, () => putBack(m.id), m.a)]);
  for (const [, add] of timed.sort((p, q) => p[0] - q[0])) add();
  if (short.length) {
    row('pauses', 'var(--cut)', nb(`${short.length} ${short.length === 1 ? 'pause' : 'pauses'} shortened`), nb(`${secs(short.reduce((s, c) => s + c.b - c.a, 0))} removed`), 'Restore', 'Restore all shortened pauses',
      () => { app.edits.setPauseCuts([]); toast('Pauses restored', { label: 'Undo', run: undo }); }, short[0].a);
    if (short.length > 1) {
      rows.push({ key: 'more', sig: String(!!app.showPauses), make: () => {
        const li = document.createElement('li'), b = document.createElement('button');
        li.className = 'more';
        b.type = 'button'; b.className = 'link-btn'; b.textContent = app.showPauses ? 'Hide each pause' : 'Show each pause';
        b.setAttribute('aria-expanded', String(!!app.showPauses));
        b.onclick = () => { app.showPauses = !app.showPauses; renderEditsList(); };
        li.append(b);
        return li;
      } });
      const n = group.n;
      if (app.showPauses) for (const c of short) row(`cut:${c.a}`, 'var(--cut)', `Pause ${fmtTime(c.a, true)}`, nb(`${secs(c.b - c.a)} removed`), 'Restore', `Restore the pause at ${fmtTime(c.a)}`, () => restoreCut(c.i, 'Pause restored'), c.a, c.i);
      group.n = n;      // the pauses are counted as one change
    }
  }
  head('Sound adjustments');
  const all = places();
  for (const r of adj) {
    if (r.mute) continue;
    const it = all.find((x) => x.adj === r), what = adjLabel(r);
    row(`adj:${r.id}`, 'var(--adj)', nb(`${fmtTime(r.a)} · `) + what, `${it.label} · ${secs(r.b - r.a)}`, 'Remove', `Remove the adjustment at ${fmtTime(r.a)}`, () => removeAdjusted(r), it.key);
  }
  for (const x of rows) if (x.title) x.sig = String(x.n);
  if (!rows.length) rows.push({ key: 'empty', sig: '', make: () => Object.assign(document.createElement('li'), { className: 'empty', textContent: 'No edits yet' }) });
  keepRows($('editsList'), rows);
  const tail = app.edits.tailInfo(), total = app.edits.keptDuration();
  $('editsSummary').textContent = nb(`${fmtTime(total)} in total`) + (tail.total > 0 ? nb(`, ending with ${tail.total.toFixed(1)} s of silence`) : '');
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
  const notes = [];
  if (app.an.clipped > 20) notes.push('The recording clips (hits the top level) in places. That cannot be repaired afterwards; record a little lower next time.');
  if (app.an.sameChannels) notes.push('Both channels are the same, so the voices cannot be told apart. Recording one mic per channel works best.');
  if (app.an.stereo && !app.an.sameChannels && app.bothHear) notes.push('Both mics hear both voices about equally, so there was probably not one mic on each person. That gives more room echo. Clip one mic to each person next time.');
  if (!app.an.stereo) notes.push('This is a mono file, so the voices cannot be told apart.');
  const ol = loudness(app.an.blocks, segs);
  if (ol != null && ol < -45) notes.push('The recording is very quiet, so noise is raised along with the voices.');
  $('recNotes').replaceChildren(...notes.map((n) => Object.assign(document.createElement('li'), { textContent: n })));
  $('recNotes').hidden = !notes.length;
  $('lvlVoicesRow').hidden = !app.an.stereo;
  const before = app.measOrig?.voiceDiff, after = app.snd?.ready ? app.meas?.voiceDiff : null;
  const fmtD = (v) => Math.abs(v).toFixed(1);
  $('lvlVoices').textContent = before == null ? (app.snd?.ready ? '–' : 'After processing') : nb(after == null ? `${fmtD(before)} dB apart` : `${fmtD(before)} → ${fmtD(after)} dB apart`);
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
function restoreCut(i, text = 'Cut restored') {
  app.edits.removeCut(i);
  toast(text, { label: 'Undo', run: undo });
}
function undo() { if (app.edits.undo()) remark(); }
function redo() { if (app.edits.redo()) remark(); }
/** After undo or redo: the place that is open stays open with its range as it is now, any other marking goes. */
function remark() {
  const it = app.openKey && places().find((x) => x.key === app.openKey);
  if (it) app.marked = it.key;
  app.view.setSelection(it ? placeRange(it) : null);
}

// ------------------------------------------------------------------ playback
const keptPosition = (t, off = 0) => app.edits.locate(t, off).pos;
function currentTime() { return app.player.position() ?? app.playhead; }
function seek(t, off = 0) {
  setPlayhead(Math.max(0, Math.min(app.duration, t)), off);
  app.view.draw();
  if (app.player.playing) playFrom(app.playhead, off);
}
function setPlayhead(t, off = 0) {
  app.playhead = t; app.playheadOff = off;
  app.view.playhead = t; app.view.playheadOff = off;
  $('clockNow').textContent = fmtTime(keptPosition(t, off));
}
function playFrom(t, off = 0, swap = 0) {
  const tail = app.edits.tailInfo(), total = app.edits.keptDuration();
  let at = app.edits.locate(t, off);
  if (!at.line.length) return;
  // At the very end: play from the start
  if (at.pos >= total - 0.05 || at.i >= at.line.length || (at.line[at.i].id === 'tail' && !(off > 0)) || (at.line[at.i].b === tail.end && t >= tail.end - 0.05)) { const x = at.line[0]; at = { ...at, i: 0, s: x.a ?? x.t, pos: 0 }; off = 0; }
  app.range = null;
  app.player.play(at.s, at.line, () => {
    syncPlaying();
    setPlayhead(tail.at, tail.add);
    app.view.draw();
  }, { first: at.i, off: at.line[at.i].gap != null ? off : 0, tail, swap });
  syncPlaying();
  tick();
}
/** F-056: plays only this part of the recording, as it is heard in the episode, from `from` in it. Repeat starts it over. */
function playRange(range, from = null, swap = 0) {
  if (!range) return;
  const [a, b] = range, line = [];
  for (const x of app.edits.timeline()) {
    if (x.gap != null) { if (x.id !== 'tail' && x.t > a && x.t < b) line.push(x); } else if (x.b > a && x.a < b) line.push({ a: Math.max(a, x.a), b: Math.min(b, x.b) });
  }
  if (!line.some((x) => x.gap == null)) { toast('This part is cut out, so there is nothing to play'); return; }
  let first = from == null ? 0 : line.findIndex((x) => x.gap == null && from >= x.a && from < x.b - 0.02);
  if (first < 0) {
    if (swap) return;      // too close to the end for a change: what is heard plays out
    first = 0; from = null;
  }
  app.range = range;
  app.player.play(from ?? line[first].a ?? line[first].t, line, () => {
    if (app.repeat && app.range) { playRange(app.range); return; }
    const back = app.range?.[0] ?? a;
    app.range = null;
    syncPlaying();
    setPlayhead(back);
    app.view.draw();
  }, { first, tail: app.edits.tailInfo(), swap });
  syncPlaying();
  tick();
}
/** Goes on playing from the same place after the sound or the edits changed. What is heard goes on until the new sound is ready. */
let resumedAt = 0, resumeTimer = 0;
function resume() {
  clearTimeout(resumeTimer);
  resumedAt = performance.now();
  const lead = app.player.lead, p = app.player.place(lead), t = p?.t ?? app.playhead;
  if (app.range) playRange(app.range, t, lead); else playFrom(t, p?.off ?? 0, lead);
}
/** While a slider is dragged: a few times a second is enough. */
function resumeSoon() {
  clearTimeout(resumeTimer);
  const wait = 250 - (performance.now() - resumedAt);
  if (wait <= 0) resume(); else resumeTimer = setTimeout(() => { if (app.player.playing) resume(); }, wait);
}
function syncPlaying() {
  const on = !!app.player?.playing, part = on && !!app.range, b = $('adjDock').querySelector('.adj-play');
  $('playBtn').classList.toggle('playing', on);
  $('playBtn').setAttribute('aria-label', on ? 'Pause' : 'Play');
  if (b) { b.textContent = part ? 'Stop' : 'Play this part'; b.classList.toggle('on', part); }
}
function stopPlayback() {
  if (!app.player) return;
  const p = app.player.place();
  app.player.stop();
  if (p) setPlayhead(p.t, p.off);
  app.range = null;
  syncPlaying();
}
function togglePlay() {
  if (!app.snd) return;
  if (app.player.playing) stopPlayback();
  else playFrom(app.playhead, app.playheadOff);
}
let ticking = 0;
function tick() {
  cancelAnimationFrame(ticking);      // one loop, however many times playing starts over
  const p = app.player.place();
  if (!p) { app.view.draw(); return; }
  setPlayhead(p.t, p.off);
  app.view.follow(p.t, p.off);
  app.view.draw();
  ticking = requestAnimationFrame(tick);
}

// F-058: click the clock and write a time to go there. It is the time in the finished episode, like the clock itself.
function editClock() {
  const f = $('clockInput');
  f.value = $('clockNow').textContent;
  $('clockNow').style.visibility = 'hidden'; f.hidden = false; f.removeAttribute('aria-invalid');
  f.focus(); f.select();
}
function leaveClock(focus) {
  $('clockInput').hidden = true; $('clockNow').style.visibility = '';
  if (focus) $('clockNow').focus({ preventScroll: true });
}
function onClockKey(e) {
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); leaveClock(true); return; }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const pos = parseTime($('clockInput').value), total = app.edits.keptDuration();
  if (pos == null || pos > total) {
    $('clockInput').setAttribute('aria-invalid', 'true'); $('clockInput').select();
    toast(pos == null ? 'Write a time like 19:43' : nb(`The episode is ${fmtTime(total)} long`));
    return;
  }
  const { t, off } = app.edits.whereIs(pos);
  leaveClock(true);
  seek(t, off);
  const at = app.view.toAxis(t, off);
  if (at < app.view.viewStart || at > app.view.viewEnd) app.view.centerOn(t);
}

// ------------------------------------------------------------------ export dialog
let draft = null;

function openExport() {
  if (!app.snd) return;
  draft = { ...presets.findPreset(app.presetId), silence: app.edits.tailInfo().total };
  const base = app.file.name.replace(/\.[^.]+$/, '').replace(/[-_ ]*raw$/i, '').trim() || 'episode';
  $('fileNameInput').value = base;
  $('exportEnd').classList.remove('busy');
  renderExport();
  setExportBusy(false);
  $('exportDialog').showModal();
}

function renderExport() {
  // B-063: the buttons stay the same ones, so the pointer and the focus stay on the one that was pressed
  const mine = presets.myPresets(), row = (own) => (p) => ({
    key: p.id, sig: `${p.name}|${presets.describe(p)}`, make: () => presetButton(p, own),
    set: (el) => (own ? el.firstChild : el).setAttribute('aria-pressed', String(p.id === app.presetId)),
  });
  keepRows($('builtinPresets'), presets.BUILTIN.map(row(false)));
  keepRows($('myPresets'), mine.map(row(true)));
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
  syncRate();
  $('helpFmt').textContent = draft.format === 'mp3' ? 'Small, works everywhere.' : 'Uncompressed, for further editing.';
  $('helpCh').textContent = draft.channels === 1 ? 'Voices in the middle.' : 'Same sound in both channels.';
  $('silValue').textContent = nb(`${draft.silence} s`);
  renderExportNote();
  const total = app.edits.keptDuration();
  const mb = draft.format === 'mp3' ? (total * draft.kbps) / 8 / 1000 : (total * RATE * 3 * draft.channels) / 1e6;
  const ext = draft.format;
  const cuts = app.edits.activeCuts().length;
  $('exportSummary').innerHTML = `<span>Length <b>${fmtTime(total)}</b></span><span>About <b>${nb(Math.max(1, Math.round(mb)) + ' MB')}</b></span><span>${cuts} ${cuts === 1 ? 'cut' : 'cuts'}</span><span>.${ext}</span>`;
}

/** Quality is for MP3 only. The row stays, so nothing moves when the format changes (B-063). */
function syncRate() {
  const mp3 = draft.format === 'mp3';
  $('rowRate').classList.toggle('off', !mp3);
  for (const b of $('rowRate').querySelectorAll('button')) b.disabled = !mp3 || app.exporting;
  $('helpRate').textContent = mp3 ? 'Apple recommends 96–128 for mono.' : 'Only for MP3.';
}

function renderExportNote() {
  const note = $('exportNote');
  note.hidden = !!app.snd.ready || !!exportWait;
  note.textContent = app.proc.state === 'error'
    ? 'The studio sound stopped before it was ready. Export prepares the rest first.'
    : app.proc.state === 'stopped' ? 'The studio sound is paused. Export prepares the rest first.'
    : 'The studio sound is not ready yet. The export waits for it.';
}

function presetButton(p, own) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'preset';
  b.innerHTML = '<span></span><small></small>';
  b.children[0].textContent = p.name;
  // Break between the values, never inside one (B-019)
  presets.describe(p).split(' · ').forEach((part, i) => {
    if (i) b.children[1].append(' · ');
    b.children[1].append(Object.assign(document.createElement('span'), { textContent: part }));
  });
  // A preset also says how long the silence at the end is
  b.onclick = () => { app.presetId = p.id; presets.rememberPreset(p.id); draft = { ...p }; syncPresetLabel(); app.edits.setTail(null); renderExport(); };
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
  if (app.edits) { app.edits.defaultTail = presets.findPreset(app.presetId).silence; onEditsChanged(); }
  if (app.snd) { renderLevels(app.edits.segments()); remeasure(); }
}

/** Cancel and Close work all the time (F-067). */
function setExportBusy(busy) {
  app.exporting = busy;
  $('exportEnd').classList.toggle('busy', busy);
  for (const b of $('exportForm').querySelectorAll('button, input')) b.disabled = busy && b.value !== 'cancel';
  syncRate();
}

// B-027: only the studio sound is exported, so an early export waits until it is ready
let exportWait = null;

/** Resolves with 'ready', 'error' or 'cancelled' (the dialog was closed). */
function waitForStudioSound() {
  if (app.proc.state === 'error' || app.proc.state === 'stopped') startProcessing();
  return new Promise((resolve) => { exportWait = resolve; syncExportWait(); });
}

function endExportWait(result) {
  const resolve = exportWait;
  exportWait = null;
  resolve?.(result);
}

/** Called whenever the preparation moves on. */
function syncExportWait() {
  if (!$('exportDialog').open) return;
  renderExportNote();
  if (!exportWait) return;
  const p = app.proc;
  if (app.snd.ready) endExportWait('ready');
  else if (p.state === 'error') endExportWait('error');
  else {
    const pc = Math.round((p.frac || 0) * 100);
    $('exportFill').style.width = pc + '%';
    $('exportStatus').textContent = `Waiting for the studio sound, ${p.steps > 1 ? `step ${p.step} of ${p.steps}, ` : ''}${nb(pc + ' %')}${p.left == null ? '' : ` · ${nb(timeLeft(p.left))}`}`;
  }
}

/**
 * F-041: ask for name and place when Export is pressed. Returns a file handle, null when the browser cannot
 * (the file is then downloaded as usual), or false when the user closed the save dialog.
 */
async function pickFile(name, format) {
  if (!window.showSaveFilePicker) return null;
  const [mime, description] = format === 'mp3' ? ['audio/mpeg', 'MP3 audio'] : ['audio/wav', 'WAV audio'];
  try {
    return await window.showSaveFilePicker({ suggestedName: `${name}.${format}`, types: [{ description, accept: { [mime]: [`.${format}`] } }] });
  } catch (err) {
    if (err.name === 'AbortError') return false;
    console.warn('Save dialog unavailable', err);
    return null;
  }
}
/** The browser creates the chosen file empty, and empties one that is replaced, as soon as it is chosen. Take it away again when nothing was exported. */
async function dropEmpty(handle) {
  try { if (handle && (await handle.getFile()).size === 0) await handle.remove?.(); } catch (e) { /* leave it */ }
}

let exportStop = null;     // stops the export that is running (F-067)

async function doExport() {
  if (app.exporting) return;
  const p = { ...draft };
  const name = ($('fileNameInput').value.trim() || 'episode').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.(mp3|wav)$/i, '');
  const fill = $('exportFill'), status = $('exportStatus');
  const handle = await pickFile(name, p.format);
  if (handle === false || app.exporting || !$('exportDialog').open) return;
  if (!app.snd.ready) {
    const paused = app.proc.state === 'stopped';
    setExportBusy(true);
    const result = await waitForStudioSound();
    setExportBusy(false);
    if (result === 'cancelled' && paused) stopProcessing();
    if (result !== 'ready') dropEmpty(handle);
    if (result === 'cancelled') return;
    renderExport();
    if (result === 'error') { exportFailed('The studio sound could not be prepared, so nothing was exported.'); return; }
  }
  const segs = app.edits.segments(), tail = app.edits.tailInfo();
  stopPlayback();
  setExportBusy(true);
  const ctl = exportStop = new AbortController(), { signal } = ctl;
  const pause = async () => { await new Promise((r) => setTimeout(r, 0)); signal.throwIfAborted(); };
  const progress = (f, text) => { if (signal.aborted) return; fill.style.width = Math.round(f * 100) + '%'; status.textContent = text; };
  let failed = '';
  try {
    const st = app.edits.state;
    progress(0, 'Making the studio sound');
    const sound = { ...st.sound, music: st.sound.music || !!p.music };
    const mono = await renderTrack((a, b) => renderRange(app.snd, a, b, sound, st.adj), app.edits.timeline(),
      (f) => progress(f * 0.45, 'Making the studio sound'), signal);
    const measured = lufsOf(kBlocks(mono));
    // Target loudness, or the recording's own loudness when the preset keeps the level
    const target = p.lufs != null ? p.lufs - (p.channels === 2 ? 3.01 : 0) : loudness(app.an.blocks, segs);
    const gainDb = measured != null && target != null ? target - measured : 0;
    progress(0.5, 'Setting the level');
    await pause();
    // B-048: MP3 encoding raises the peaks by up to about 0.8 dB, so leave room to end below -1 dB
    const ceiling = p.format === 'mp3' ? -2 : -1;
    finishTrack(mono, gainDb, tail.fade, ceiling);
    // The limiter lowers loudness a little; top up so the file lands on the target
    const topUp = async (aim) => {
      for (let i = 0; i < 3 && aim != null; i++) {
        const after = lufsOf(kBlocks(mono));
        if (after == null || aim - after < 0.1) break;
        finishTrack(mono, aim - after + 0.05, 0, ceiling);
        await pause();
      }
    };
    await topUp(target);
    // B-021: MP3 at podcast bit rates comes out a few tenths of a dB quieter; measure on a sample and make up for it
    if (p.format === 'mp3' && target != null) {
      progress(0.5, 'Checking the MP3 level');
      const loss = await mp3Loss(mono, p.channels, p.kbps);
      signal.throwIfAborted();
      if (loss > 0.05) await topUp(target + Math.min(loss, 2));
    }
    let blob;
    if (p.format === 'mp3') {
      const encode = (text, from) => encodeMp3(mono, p.channels, p.kbps, tail.add, (f) => progress(from + f * (0.95 - from), text), signal);
      blob = await encode('Making the MP3 file', 0.5);
      // An abrupt sound, such as a hard cut, can come out louder than it went in: turn those moments down and make it again
      for (let i = 0; i < 3; i++) {
        progress(0.95, 'Checking the MP3 peaks');
        const loud = await mp3Overs(blob, p.kbps, -1, signal);
        if (!loud.length) break;
        for (const x of loud) dip(mono, x.at, -1 - x.db - 0.3);
        blob = await encode('Making the MP3 file again', 0.6);
      }
    } else {
      progress(0.7, 'Making the WAV file');
      await pause();
      blob = encodeWav(mono, p.channels, tail.add);
    }
    await pause();
    progress(1, 'Done');
    let saved = false;
    exportStop = null;      // from here on the file is being saved
    if (handle) {
      try { const w = await handle.createWritable(); await w.write(blob); await w.close(); saved = true; } catch (err) { console.warn('Could not write to the chosen place', err); }
    }
    if (!saved) download(blob, `${name}.${p.format}`);
    if (app.project) { app.project.exported = Date.now(); savePending = true; saveNow(); }
    $('exportDialog').close();
    toast(handle && !saved ? `Could not save there, so ${name}.${p.format} was downloaded instead` : `Saved ${saved ? handle.name : `${name}.${p.format}`}`);
  } catch (err) {
    dropEmpty(handle);
    if (signal.aborted) { toast('Export cancelled, nothing was saved'); return; }
    console.error(err);
    failed = 'Export failed. Try again, or pick WAV.';
  } finally {
    if (exportStop === ctl) exportStop = null;
    if (!signal.aborted || !$('exportDialog').open) setExportBusy(false);
    if (failed) exportFailed(failed);
  }
}
function exportFailed(text) {
  setExportBusy(false);
  $('exportFill').style.width = '0';
  $('exportStatus').textContent = text;
  $('exportEnd').classList.add('busy');
}

// ------------------------------------------------------------------ keyboard shortcuts (F-018)
const kbd = (spec) => `<kbd>${keys.label(spec).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</kbd>`;
const firstKey = (id) => keys.keysFor(id)[0];

/** Move the playhead by seconds of the finished episode and keep it in view. */
function jumpBy(sec) {
  const total = app.edits.keptDuration(), p = app.player.place() ?? { t: app.playhead, off: app.playheadOff };
  const pos = Math.max(0, Math.min(total, keptPosition(p.t, p.off) + sec));
  if (pos >= total - 0.05 && app.player.playing) stopPlayback();
  const at = sec === Infinity ? { t: app.edits.tailInfo().at, off: 0 } : app.edits.whereIs(pos);
  seek(at.t, at.off);
  app.view.follow(at.t, at.off);
}

/** The checklist item the listener is at: the one last stepped to, if the playhead is still near it. */
function currentCheck() {
  const items = checkItems(), t = currentTime();
  const cur = items.find((x) => x.key === app.curCheck);
  if (cur && t >= cur.a - 1.5 && t <= cur.b + 3) return { items, cur, ref: cur.a };
  const inside = items.find((x) => t >= x.a - 1.5 && t <= x.b + 0.5);
  return { items, cur: inside || null, ref: inside ? inside.a : t };
}

function stepCheck(dir) {
  if (!app.snd.ready) { toast('The list is ready when the studio sound is'); return; }
  const { items, ref } = currentCheck();
  const it = dir > 0 ? items.find((x) => x.a > ref + 0.01) : [...items].reverse().find((x) => x.a < ref - 0.01);
  if (!it) { toast(dir > 0 ? 'No more places after this' : 'No places before this'); return; }
  app.curCheck = it.key;
  renderChecks();
  $('checkList').querySelector(`li[data-key="${CSS.escape(it.key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  listenAt(it);
}

function tickCheck() {
  if (!app.snd.ready) return;
  const { cur } = currentCheck();
  if (!cur) { toast('Go to a place in the list first'); return; }
  const was = app.checked.has(cur.key);
  was ? app.checked.delete(cur.key) : app.checked.add(cur.key);
  app.curCheck = cur.key;
  renderChecks(); scheduleSave();
  toast(`${was ? 'Not ticked' : 'Ticked off'}: ${cur.label} at ${nb(fmtTime(cur.a))}`);
}

function markSelection(which) {
  const t = currentTime(), sel = app.view.selection;
  if (which === 'in') {
    if (sel && t < sel[1] - 0.02) { app.view.setSelection(resizeAdj(sel, [t, sel[1]])); return; }
    app.markIn = t;
    app.view.setSelection(null);
    const out = firstKey('selOut');
    toast(nb(`Selection starts at ${fmtTime(t, true)}`) + (out ? `. Press ${keys.label(out)} where it ends.` : ''));
    return;
  }
  const a = sel ? sel[0] : app.markIn;
  if (a == null || t <= a + 0.02) { const k = firstKey('selIn'); toast(k ? `Press ${keys.label(k)} where the selection starts first` : 'Mark where the selection starts first'); return; }
  app.view.setSelection(sel ? resizeAdj(sel, [a, t]) : [a, t]);
  app.markIn = null;
}

function showAll() { app.view.centerOn(app.duration / 2, Infinity); }

/** Run a shortcut's action. Returns false when it did nothing, so the browser can use the key. */
function runAction(id) {
  const ready = app.snd?.ready;
  switch (id) {
    case 'play': togglePlay(); break;
    case 'toStart': jumpBy(-Infinity); break;
    case 'toEnd': jumpBy(Infinity); break;
    case 'back': jumpBy(-5); break;
    case 'fwd': jumpBy(5); break;
    case 'backLong': jumpBy(-30); break;
    case 'fwdLong': jumpBy(30); break;
    case 'compare': if (!ready) return false; setMode(effectiveMode() === 'processed' ? 'original' : 'processed'); break;
    case 'playSel': if (!app.view.selection) return false; app.range && app.player.playing ? stopPlayback() : playRange(app.view.selection); break;
    case 'goTo': editClock(); break;
    case 'prevCheck': stepCheck(-1); break;
    case 'nextCheck': stepCheck(1); break;
    case 'tick': tickCheck(); break;
    case 'selIn': markSelection('in'); break;
    case 'selOut': markSelection('out'); break;
    case 'cut': if (!app.view.selection) return false; cutSelection(); break;
    case 'deselect': app.markIn = null; if (app.view.placing) { endMove(); break; } if (!app.view.selection) return false; app.view.setSelection(null); break;
    case 'setStart': app.edits.setStart(currentTime()); break;
    case 'setEnd': app.edits.setEnd(currentTime()); break;
    case 'findStart': findStart(); break;
    case 'findEnd': findEnd(); break;
    case 'gap': insertSilence(); break;
    case 'mute': if (!app.view.selection) return false; muteSelection(); break;
    case 'undo': undo(); break;
    case 'redo': redo(); break;
    case 'zoomIn': app.view.zoom(2); break;
    case 'zoomOut': app.view.zoom(0.5); break;
    case 'zoomAll': showAll(); break;
    case 'help': openKeys(); break;
    default: return false;
  }
  return true;
}

const TIPS = {
  playBtn: ['play', 'Play or pause'], setStartBtn: ['setStart', 'Set start here'], setEndBtn: ['setEnd', 'Set end here'],
  findStartBtn: ['findStart', 'Find where the episode starts'], findEndBtn: ['findEnd', 'Find where the talk ends'], addGapBtn: ['gap', 'Insert silence at the playhead'],
  zoomIn: ['zoomIn', 'Zoom in'], zoomOut: ['zoomOut', 'Zoom out'], zoomAll: ['zoomAll', 'Show the whole episode'], undoBtn: ['undo', 'Undo'], redoBtn: ['redo', 'Redo'],
  modeOriginal: ['compare', 'Original'], modeProcessed: ['compare', 'Processed'],
};

/** Tooltips and hint lines follow the user's own keys. */
function syncKeyHints() {
  for (const [el, [id, text]] of Object.entries(TIPS)) $(el).title = keys.hint(id, text);
  const one = (id) => (firstKey(id) ? kbd(firstKey(id)) : '');
  $('cutKeyHint').innerHTML = one('cut') || '<kbd>–</kbd>';
  $('compareKeyHint').innerHTML = one('compare') || '<kbd>–</kbd>';
  $('compareHint').style.visibility = firstKey('compare') ? '' : 'hidden';
  const parts = [
    [one('play'), 'play'],
    [one('toStart') + one('toEnd'), 'start or end'],
    [one('back') + one('fwd'), '5 s'],
    [one('prevCheck') + one('nextCheck'), 'places to check'],
  ].filter(([k]) => k).map(([k, t]) => `${k} ${t}`);
  $('keysHint').innerHTML = parts.join(' · ') + (parts.length ? ' ·' : '');
}

let recording = null;   // { id, btn } while waiting for a key in the shortcuts dialog

function openKeys() {
  stopRecording();
  $('keysMsg').hidden = true;
  renderKeys();
  $('keysDialog').showModal();
}

function keysMsg(text) { $('keysMsg').textContent = text; $('keysMsg').hidden = !text; }

function renderKeys() {
  const box = $('keysList');
  box.replaceChildren(...keys.GROUPS.map((g, gi) => {
    const div = document.createElement('div');
    div.className = 'keys-group';
    const h = Object.assign(document.createElement('div'), { className: 'overline', textContent: g });
    div.append(h);
    for (const a of keys.ACTIONS.filter((x) => x.group === gi)) {
      const row = document.createElement('div');
      row.className = 'key-row';
      const name = Object.assign(document.createElement('span'), { textContent: a.label });
      const chips = document.createElement('span');
      chips.className = 'key-chips';
      for (const spec of keys.keysFor(a.id)) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'key-chip';
        b.setAttribute('aria-label', `Remove ${keys.label(spec)} from ${a.label}`);
        b.innerHTML = kbd(spec) + '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        b.onclick = () => { keys.removeKey(a.id, spec); keysMsg(''); renderKeys(); row.querySelector('.add')?.focus(); };
        chips.append(b);
      }
      if (!keys.keysFor(a.id).length) chips.append(Object.assign(document.createElement('span'), { className: 'small muted', textContent: 'No key' }));
      const add = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-small add', textContent: 'Add key' });
      add.setAttribute('aria-label', `Add a key for ${a.label}`);
      add.dataset.action = a.id;
      add.onclick = () => startRecording(a.id, add);
      row.append(name, chips, add);
      if (keys.isCustom(a.id)) {
        const r = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-small btn-quiet', textContent: 'Default' });
        r.setAttribute('aria-label', `Default keys for ${a.label}`);
        r.onclick = () => { keys.resetAction(a.id); keysMsg(''); renderKeys(); };
        row.append(r);
      }
      div.append(row);
    }
    return div;
  }));
}

function startRecording(id, btn) {
  stopRecording();
  recording = { id, btn };
  btn.textContent = 'Press a key…';
  btn.classList.add('recording');
  keysMsg('Press the key you want. Esc cancels.');
}
function stopRecording() {
  if (!recording) return;
  const { btn } = recording;
  recording = null;
  btn.textContent = 'Add key';
  btn.classList.remove('recording');
}

function onKeysDialogKey(e) {
  if (!recording) return;
  if (e.key === 'Tab') { stopRecording(); keysMsg(''); return; }
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'Escape') { const b = recording.btn; stopRecording(); keysMsg(''); b.focus(); return; }
  const spec = keys.specOf(e);
  if (!spec) return;
  const id = recording.id;
  stopRecording();
  const taken = keys.addKey(id, spec);
  renderKeys();
  $('keysList').querySelector(`.add[data-action="${id}"]`)?.focus();
  keysMsg(taken.length ? `${keys.label(spec)} moved here from “${taken.map((a) => a.label).join('”, “')}”.` : '');
}

// Settings backup: shortcuts, own export presets and last-used sound settings, as one small file.
function settingsBlob() {
  const data = {
    type: 'redipod-settings', version: 1, saved: new Date().toISOString(),
    keys: keys.customKeys(), presets: presets.myPresets(), lastPreset: app.presetId, defaults: lastDefaults(),
  };
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
}

async function restoreSettings(file) {
  try {
    if (file.size > 1e6) throw new Error('too big');
    const d = JSON.parse(await file.text());
    if (d?.type !== 'redipod-settings') throw new Error('not a settings file');
    keys.setCustom(d.keys || {});
    const added = presets.mergeMine(d.presets);
    if (d.defaults && typeof d.defaults === 'object' && !localStorage.getItem(DEFAULTS_KEY)) {
      try { localStorage.setItem(DEFAULTS_KEY, JSON.stringify(d.defaults)); } catch (e) { /* ignore */ }
    }
    if (typeof d.lastPreset === 'string' && presets.findPreset(d.lastPreset).id === d.lastPreset) {
      app.presetId = d.lastPreset; presets.rememberPreset(d.lastPreset); syncPresetLabel();
    }
    return `Settings restored: shortcuts${added ? ` and ${added} ${added === 1 ? 'preset' : 'presets'}` : ''}`;
  } catch (err) {
    console.error(err);
    return 'This file is not a redipod settings backup';
  }
}

function bindKeys() {
  keys.onChange(syncKeyHints);
  syncKeyHints();
  $('keysBtn').addEventListener('click', openKeys);
  const d = $('keysDialog');
  d.addEventListener('keydown', onKeysDialogKey, true);
  d.addEventListener('cancel', (e) => { if (recording) e.preventDefault(); });
  d.addEventListener('close', stopRecording);
  $('keysResetBtn').addEventListener('click', () => { keys.resetAll(); keysMsg('All shortcuts are back to the defaults.'); renderKeys(); });
  $('settingsBackupBtn').addEventListener('click', () => { download(settingsBlob(), 'redipod-settings.json'); keysMsg('Settings backup downloaded. It holds your shortcuts and your own presets.'); });
  $('settingsRestoreBtn').addEventListener('click', () => $('settingsFile').click());
  $('settingsFile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    keysMsg(await restoreSettings(f));
    renderKeys();
  });
}

/** How much quieter (dB) a 60 s sample from the middle gets as MP3 with these settings. 0 if it cannot be measured. */
/**
 * Where an MP3 made here is louder than `line` dB: [{ at: sample, db }], one per moment. It is decoded a minute at a
 * time; at 48 kHz every frame has the same size.
 */
async function mp3Overs(blob, kbps, line, signal) {
  const frame = 3 * kbps, step = 2500 * frame, lead = 12 * frame, limit = Math.pow(10, line / 20), out = [];
  try {
    for (let a = 0; a < blob.size; a += step) {
      const from = Math.max(0, a - lead), data = await blob.slice(from, Math.min(blob.size, a + step)).arrayBuffer();
      signal?.throwIfAborted();
      const y = (await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data)).getChannelData(0), t0 = from / frame * 1152;
      // The first frames of a piece lean on the ones before it, so they are only heard, not measured
      for (let i = from ? 6 * 1152 : 0; i < y.length; i++) {
        const v = y[i] < 0 ? -y[i] : y[i];
        if (v <= limit) continue;
        const at = t0 + i - 1105, db = 20 * Math.log10(v), l = out[out.length - 1];      // 1105: the delay of encoder and decoder
        if (l && at - l.at < 480) { if (db > l.db) Object.assign(l, { at, db }); } else out.push({ at, db });
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn('MP3 peak check skipped', err);
    return [];
  }
  return out;
}
/** Turns the sound down by `db` (negative) around a sample: 30 ms, with 20 ms in and out. */
function dip(y, at, db) {
  const g = Math.pow(10, db / 20) - 1, flat = 0.015 * RATE, edge = 0.02 * RATE;
  for (let i = Math.max(0, Math.round(at - flat - edge)); i < Math.min(y.length, at + flat + edge); i++) {
    const d = Math.abs(i - at) - flat;
    y[i] *= 1 + g * (d <= 0 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, d / edge)));
  }
}

async function mp3Loss(mono, channels, kbps) {
  try {
    const len = Math.min(mono.length, 60 * RATE), s0 = Math.floor((mono.length - len) / 2);
    const sample = mono.slice(s0, s0 + len);
    const before = lufsOf(kBlocks(sample));
    const blob = await encodeMp3(sample.slice(), channels, kbps, 0);
    const dec = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer());
    const after = lufsOf(kBlocks(dec.getChannelData(0)));
    return before != null && after != null ? before - after : 0;
  } catch (err) {
    console.warn('MP3 level check skipped', err);
    return 0;
  }
}

// ------------------------------------------------------------------ wiring
function bind() {
  $('fileInput').addEventListener('change', (e) => openFile(e.target.files[0]));
  $('loadingBack').addEventListener('click', cancelLoad);
  $('newFileBtn').addEventListener('click', goHome);
  $('brandLink').addEventListener('click', (e) => { e.preventDefault(); goHome(); });
  const dz = $('dropZone');
  window.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) dz.classList.remove('over'); });
  window.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); openFile(e.dataTransfer.files[0]); });

  $('playBtn').addEventListener('click', togglePlay);
  $('zoomIn').addEventListener('click', () => app.view.zoom(2));
  $('zoomOut').addEventListener('click', () => app.view.zoom(0.5));
  $('zoomAll').addEventListener('click', showAll);
  $('cutsShow').addEventListener('click', () => setFold(false));
  $('cutsFold').addEventListener('click', () => setFold(true));
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  $('setStartBtn').addEventListener('click', () => app.edits.setStart(currentTime()));
  $('setEndBtn').addEventListener('click', () => app.edits.setEnd(currentTime()));
  $('findStartBtn').addEventListener('click', findStart);
  $('findEndBtn').addEventListener('click', findEnd);
  $('addGapBtn').addEventListener('click', insertSilence);
  $('pausesBtn').addEventListener('click', openPauses);
  $('moveHere').addEventListener('click', () => placeMove(currentTime()));
  $('moveCancel').addEventListener('click', endMove);
  bindPauses();

  bindSliders();
  $('exportBtn').addEventListener('click', openExport);
  $('presetBtn').addEventListener('click', openExport);
  $('doExportBtn').addEventListener('click', doExport);
  $('exportDialog').addEventListener('cancel', (e) => { if (app.exporting && !exportWait) e.preventDefault(); });
  $('exportDialog').addEventListener('close', () => { $('presetUndo').hidden = true; exportStop?.abort(new DOMException('Cancelled', 'AbortError')); endExportWait('cancelled'); });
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
  $('silMinus').addEventListener('click', () => setTail(Math.max(0, Math.ceil(draft.silence) - 1)));
  $('silPlus').addEventListener('click', () => setTail(Math.min(30, Math.floor(draft.silence) + 1)));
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

  // Space and Return press a button reached with the keyboard; otherwise they are shortcuts.
  let keyboardNav = false;
  window.addEventListener('pointerdown', () => { keyboardNav = false; }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') keyboardNav = true; }, true);
  window.addEventListener('keydown', (e) => {
    if (!app.snd || $('editorView').hidden || document.querySelector('dialog[open]')) return;
    const typing = e.target.closest('input:not([type="range"]):not([type="checkbox"]), textarea, select, [contenteditable]');
    if (typing || e.isComposing) return;
    const id = keys.actionFor(e);
    if (!id) return;
    if ((e.key === ' ' || e.key === 'Enter') && keyboardNav && e.target.closest('button, a, input')) return;
    if (e.key.startsWith('Arrow') && e.target.closest('input[type="range"], [role="menu"]')) return;
    if (runAction(id) !== false) e.preventDefault();
  });
  bindKeys();
  window.addEventListener('beforeunload', (e) => {
    if (savePending && app.edits) { saveNow(); e.preventDefault(); e.returnValue = ''; }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  syncPresetLabel();
  store.cleanProc().finally(renderProjects);
}

bind();
window.redipod = app;
