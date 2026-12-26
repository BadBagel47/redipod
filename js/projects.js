// Projects saved in this browser (IndexedDB): the original file plus edits, voice names and
// checklist ticks. Nothing leaves the computer. A backup file holds the same in one download.

const DB = 'redipod', VER = 2;
let dbp = null;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
      // F-020: the heavy processing, saved chunk by chunk, and what is saved per project
      if (!d.objectStoreNames.contains('proc')) d.createObjectStore('proc');
      if (!d.objectStoreNames.contains('procmeta')) d.createObjectStore('procmeta', { keyPath: 'id' });
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; resolve(r.result); };
    r.onblocked = () => console.warn('Storage upgrade waits for another redipod tab to close');
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

async function tx(stores, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode);
    let out;
    Promise.resolve(fn(t, (v) => { out = v; })).catch(reject);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage aborted'));
  });
}
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function listProjects() {
  try {
    const all = await tx(['projects'], 'readonly', async (t, set) => set(await req(t.objectStore('projects').getAll())));
    return (all || []).sort((a, b) => b.updated - a.updated);
  } catch (e) { return []; }
}

/** Create a project from a file. Returns the project record. */
export async function createProject(file, extra) {
  const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_ ]*raw$/i, '').trim() || 'Episode';
  const p = { id, name, fileName: file.name, fileType: file.type, created: Date.now(), updated: Date.now(), ...extra };
  await tx(['projects', 'files'], 'readwrite', (t) => {
    t.objectStore('files').put(file, id);
    t.objectStore('projects').put(p);
  });
  navigator.storage?.persist?.().catch(() => {});
  return p;
}

export async function saveProject(p) {
  p.updated = Date.now();
  await tx(['projects'], 'readwrite', (t) => { t.objectStore('projects').put(p); });
}

export async function loadFile(id) {
  const f = await tx(['files'], 'readonly', async (t, set) => set(await req(t.objectStore('files').get(id))));
  return f || null;
}

export async function deleteProject(id) {
  await tx(['projects', 'files'], 'readwrite', (t) => { t.objectStore('projects').delete(id); t.objectStore('files').delete(id); });
}

/** Put a deleted project back (for Undo). */
export async function restoreProject(p, file) {
  await tx(['projects', 'files'], 'readwrite', (t) => { t.objectStore('files').put(file, p.id); t.objectStore('projects').put(p); });
}

// Backup file: "REDIPOD1", JSON length (uint32), JSON, then the original file's bytes.
const MAGIC = 'REDIPOD1';

export async function backupBlob(p) {
  const file = await loadFile(p.id);
  if (!file) throw new Error('The original file is missing');
  const json = new TextEncoder().encode(JSON.stringify({ version: 1, project: p }));
  const head = new Uint8Array(12);
  head.set(new TextEncoder().encode(MAGIC), 0);
  new DataView(head.buffer).setUint32(8, json.length, true);
  return new Blob([head, json, file], { type: 'application/octet-stream' });
}

export async function isBackup(file) {
  if (file.size < 12) return false;
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  return new TextDecoder().decode(head) === MAGIC;
}

/** Import a backup file as a new project. */
export async function importBackup(file) {
  const head = new DataView(await file.slice(8, 12).arrayBuffer());
  const len = head.getUint32(0, true);
  const meta = JSON.parse(await file.slice(12, 12 + len).text());
  const old = meta.project;
  const audio = new File([file.slice(12 + len)], old.fileName, { type: old.fileType || '' });
  const p = { ...old, id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), updated: Date.now() };
  await restoreProject(p, audio);
  return p;
}

/** Rough storage use, for the start page. */
export async function storageInfo() {
  try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch (e) { return null; }
}

// ------------------------------------------------------------------ saved processing (F-020)
const chunkKey = (id, k) => `${id}:${k}`;
const chunkRange = (id) => IDBKeyRange.bound(`${id}:`, `${id}:\uffff`);

/** What is saved for one project: { id, version, scale, total, have: [chunk numbers], bytes }, or null. */
export async function procMeta(id) {
  try { return (await tx(['procmeta'], 'readonly', async (t, set) => set(await req(t.objectStore('procmeta').get(id))))) || null; } catch (e) { return null; }
}

export async function allProcMeta() {
  try { return (await tx(['procmeta'], 'readonly', async (t, set) => set(await req(t.objectStore('procmeta').getAll())))) || []; } catch (e) { return []; }
}

/** Start saving for a project with these settings; anything saved with other settings is removed first. */
export async function startProc(id, info) {
  const old = await procMeta(id);
  if (old && old.version === info.version && old.scale === info.scale && old.total === info.total) return old;
  if (old) await clearProc(id);
  const meta = { id, ...info, have: [], bytes: 0 };
  await tx(['procmeta'], 'readwrite', (t) => { t.objectStore('procmeta').put(meta); });
  return meta;
}

export async function loadChunk(id, k) {
  return (await tx(['proc'], 'readonly', async (t, set) => set(await req(t.objectStore('proc').get(chunkKey(id, k)))))) || null;
}

/** Save one chunk and note it in the project's record, in one transaction. */
export async function saveChunk(id, k, rec) {
  const bytes = rec.z.reduce((s, a) => s + a.byteLength, 0) + rec.m.byteLength * 2 + rec.vadIn.byteLength * 2 + rec.lags.byteLength;
  await tx(['proc', 'procmeta'], 'readwrite', async (t) => {
    const meta = await req(t.objectStore('procmeta').get(id));
    if (!meta) return;   // removed meanwhile
    t.objectStore('proc').put(rec, chunkKey(id, k));
    if (!meta.have.includes(k)) { meta.have.push(k); meta.bytes += bytes; }
    t.objectStore('procmeta').put(meta);
  });
}

// F-032: the echo model's result, saved next to the first step. procmeta.echo = { version, have: [], total }
const echoKey = (id, k) => `${id}:echo:${k}`;

export async function startEcho(id, info) {
  let out = null;
  await tx(['proc', 'procmeta'], 'readwrite', async (t) => {
    const meta = await req(t.objectStore('procmeta').get(id));
    if (!meta) return;
    if (meta.echo?.version !== info.version || meta.echo.total !== info.total) {
      t.objectStore('proc').delete(IDBKeyRange.bound(`${id}:echo:`, `${id}:echo:\uffff`));
      if (meta.echo) meta.bytes -= meta.echo.bytes || 0;
      meta.echo = { ...info, have: [], bytes: 0 };
      t.objectStore('procmeta').put(meta);
    }
    out = meta.echo;
  });
  return out;
}

export async function loadEcho(id, k) {
  return (await tx(['proc'], 'readonly', async (t, set) => set(await req(t.objectStore('proc').get(echoKey(id, k)))))) || null;
}

/** B-042: the changed stretches in an echoey recording, [{ at, y }], or null when they are not saved. */
export async function loadEchoFix(id, version) {
  const r = await tx(['proc'], 'readonly', async (t, set) => set(await req(t.objectStore('proc').get(echoKey(id, 'fix')))));
  return r?.version === version ? r.patches : null;
}
export async function saveEchoFix(id, version, patches) {
  const bytes = patches.reduce((s, p) => s + p.y.byteLength, 0);
  await tx(['proc', 'procmeta'], 'readwrite', async (t) => {
    const meta = await req(t.objectStore('procmeta').get(id));
    if (!meta?.echo) return;
    t.objectStore('proc').put({ version, patches }, echoKey(id, 'fix'));
    const more = bytes - (meta.echo.fixBytes || 0);
    meta.echo.fixBytes = bytes; meta.echo.bytes += more; meta.bytes += more;
    t.objectStore('procmeta').put(meta);
  });
}

export async function saveEcho(id, k, rec) {
  const bytes = Object.values(rec).reduce((s, v) => s + v.byteLength, 0);
  await tx(['proc', 'procmeta'], 'readwrite', async (t) => {
    const meta = await req(t.objectStore('procmeta').get(id));
    if (!meta?.echo) return;   // removed meanwhile
    t.objectStore('proc').put(rec, echoKey(id, k));
    if (!meta.echo.have.includes(k)) { meta.echo.have.push(k); meta.echo.bytes += bytes; meta.bytes += bytes; }
    t.objectStore('procmeta').put(meta);
  });
}

export async function clearProc(id) {
  await tx(['proc', 'procmeta'], 'readwrite', (t) => { t.objectStore('proc').delete(chunkRange(id)); t.objectStore('procmeta').delete(id); });
}

/** Remove saved processing whose project is gone (after a delete that was not undone). */
export async function cleanProc() {
  try {
    const ids = new Set((await listProjects()).map((p) => p.id));
    for (const m of await allProcMeta()) if (!ids.has(m.id)) await clearProc(m.id);
  } catch (e) { /* try again next time */ }
}
