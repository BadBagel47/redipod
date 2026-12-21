// Projects saved in this browser (IndexedDB): the original file plus edits, voice names and
// checklist ticks. Nothing leaves the computer. A backup file holds the same in one download.

const DB = 'redipod', VER = 1;
let dbp = null;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
    };
    r.onsuccess = () => resolve(r.result);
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
