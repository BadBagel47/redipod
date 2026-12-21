// Export presets: built-in ones plus the user's own, kept in this browser.

export const BUILTIN = [
  { id: 'speech', name: 'Speech', format: 'mp3', channels: 1, kbps: 96, lufs: -19, silence: 2 },
  { id: 'music', name: 'Speech + music', format: 'mp3', channels: 2, kbps: 192, lufs: -16, silence: 2, music: true },
  { id: 'video', name: 'For video', format: 'wav', channels: 2, kbps: null, lufs: -14, silence: 0 },
  { id: 'work', name: 'Work file', format: 'wav', channels: 1, kbps: null, lufs: null, silence: 0 },
];

const KEY = 'redipod.presets.v1';
const LAST = 'redipod.lastPreset.v1';

function read(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable: keep in memory only */ }
}

let mine = read(KEY, []);

export const myPresets = () => mine;
export function savePreset(p) {
  const id = 'my-' + Date.now().toString(36);
  mine = [...mine, { ...p, id }];
  write(KEY, mine);
  return id;
}
export function deletePreset(id) {
  const idx = mine.findIndex((p) => p.id === id);
  if (idx < 0) return null;
  const removed = mine[idx];
  mine = mine.filter((p) => p.id !== id);
  write(KEY, mine);
  return { removed, idx };
}
export function restorePreset({ removed, idx }) {
  mine = [...mine.slice(0, idx), removed, ...mine.slice(idx)];
  write(KEY, mine);
}
export const findPreset = (id) => BUILTIN.find((p) => p.id === id) || mine.find((p) => p.id === id) || BUILTIN[0];
export const lastPresetId = () => read(LAST, 'speech');
export const rememberPreset = (id) => write(LAST, id);

export function describe(p) {
  return [
    p.channels === 1 ? 'mono' : 'stereo',
    p.format.toUpperCase(),
    p.format === 'mp3' ? `${p.kbps}\u00a0kbps` : '48\u00a0kHz',
    p.lufs == null ? 'level unchanged' : `${String(p.lufs).replace('-', '\u2212')}\u00a0LUFS`,
  ].join(' · ');
}
export const sameSettings = (a, b) => ['format', 'channels', 'kbps', 'lufs', 'silence'].every((k) => a[k] === b[k]);

/** Add presets from a settings backup; ones already here (same id) are kept as they are. */
export function mergeMine(list) {
  if (!Array.isArray(list)) return 0;
  const ok = list.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && ['mp3', 'wav'].includes(p.format)
    && !mine.some((m) => m.id === p.id));
  mine = [...mine, ...ok.map((p) => ({
    id: p.id, name: p.name.slice(0, 40), format: p.format, channels: p.channels === 2 ? 2 : 1,
    kbps: p.format === 'mp3' ? ([96, 128, 192].includes(p.kbps) ? p.kbps : 96) : null,
    lufs: typeof p.lufs === 'number' ? p.lufs : null, silence: Math.max(0, Math.min(10, Number(p.silence) || 0)), music: !!p.music,
  }))];
  write(KEY, mine);
  return ok.length;
}
