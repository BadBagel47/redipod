// Keyboard shortcuts (F-018): actions with default keys, the user's own keys kept in this browser,
// matching a key press to an action, and labels for showing keys.

export const GROUPS = ['Play and move', 'To check', 'Edit', 'View'];

// Plain keys where possible; Cmd+arrows are left alone, they are back/forward in Mac browsers.
export const ACTIONS = [
  { id: 'play', group: 0, label: 'Play or pause', keys: ['Space'] },
  { id: 'toStart', group: 0, label: 'Go to the start', keys: [',', 'Enter', 'Home'] },
  { id: 'toEnd', group: 0, label: 'Go to the end', keys: ['.', 'End'] },
  { id: 'back', group: 0, label: 'Back 5 seconds', keys: ['ArrowLeft'] },
  { id: 'fwd', group: 0, label: 'Forward 5 seconds', keys: ['ArrowRight'] },
  { id: 'backLong', group: 0, label: 'Back 30 seconds', keys: ['Shift+ArrowLeft'] },
  { id: 'fwdLong', group: 0, label: 'Forward 30 seconds', keys: ['Shift+ArrowRight'] },
  { id: 'compare', group: 0, label: 'Original or processed', keys: ['B'] },
  { id: 'playSel', group: 0, label: 'Play only the selection', keys: ['P'] },
  { id: 'goTo', group: 0, label: 'Go to a time', keys: ['T'] },
  { id: 'prevCheck', group: 1, label: 'Previous place', keys: ['ArrowUp'] },
  { id: 'nextCheck', group: 1, label: 'Next place', keys: ['ArrowDown'] },
  { id: 'tick', group: 1, label: 'Tick off this place', keys: ['C'] },
  { id: 'selIn', group: 2, label: 'Selection starts here', keys: ['I'] },
  { id: 'selOut', group: 2, label: 'Selection ends here', keys: ['O'] },
  { id: 'cut', group: 2, label: 'Cut the selection', keys: ['Backspace', 'Delete'] },
  { id: 'deselect', group: 2, label: 'Clear the selection', keys: ['Escape'] },
  { id: 'setStart', group: 2, label: 'Set start here', keys: ['S'] },
  { id: 'setEnd', group: 2, label: 'Set end here', keys: ['E'] },
  { id: 'findStart', group: 2, label: 'Find the start', keys: ['Shift+S'] },
  { id: 'findEnd', group: 2, label: 'Find the end', keys: ['Shift+E'] },
  { id: 'gap', group: 2, label: 'Insert silence', keys: ['G'] },
  { id: 'mute', group: 2, label: 'Silence the selection', keys: ['M'] },
  { id: 'undo', group: 2, label: 'Undo', keys: ['Mod+Z'] },
  { id: 'redo', group: 2, label: 'Redo', keys: ['Mod+Shift+Z', 'Mod+Y'] },
  { id: 'zoomIn', group: 3, label: 'Zoom in', keys: ['+', '='] },
  { id: 'zoomOut', group: 3, label: 'Zoom out', keys: ['-'] },
  { id: 'zoomAll', group: 3, label: 'Show the whole episode', keys: ['0'] },
  { id: 'help', group: 3, label: 'Keyboard shortcuts', keys: ['?'] },
];

const KEY = 'redipod.keys.v1';
const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '') || /Mac OS/.test(globalThis.navigator?.userAgent || '');

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
}
let custom = read();
const listeners = new Set();
function changed() {
  try { localStorage.setItem(KEY, JSON.stringify(custom)); } catch (e) { /* keep in memory only */ }
  for (const f of listeners) f();
}

export const onChange = (f) => listeners.add(f);
export const keysFor = (id) => custom[id] ?? ACTIONS.find((a) => a.id === id)?.keys ?? [];
export const isCustom = (id) => id in custom;
export const customKeys = () => JSON.parse(JSON.stringify(custom));

/** Replace all own keys (from a settings backup). Unknown actions and bad values are dropped. */
export function setCustom(obj) {
  const next = {};
  for (const a of ACTIONS) {
    const v = obj?.[a.id];
    if (Array.isArray(v)) next[a.id] = v.filter((k) => typeof k === 'string' && k.length < 40).slice(0, 4);
  }
  custom = next;
  changed();
}

/** Give an action one more key. Returns the actions the key was taken from. */
export function addKey(id, spec) {
  const taken = [];
  for (const a of ACTIONS) {
    if (a.id === id) continue;
    const ks = keysFor(a.id);
    if (ks.includes(spec)) { custom[a.id] = ks.filter((k) => k !== spec); taken.push(a); }
  }
  const mine = keysFor(id);
  if (!mine.includes(spec)) custom[id] = [...mine, spec].slice(-4);
  changed();
  return taken;
}
export function removeKey(id, spec) { custom[id] = keysFor(id).filter((k) => k !== spec); changed(); }
export function resetAction(id) { delete custom[id]; changed(); }
export function resetAll() { custom = {}; changed(); }

const NAMED = new Set(['Space', 'Enter', 'Escape', 'Backspace', 'Delete', 'Tab', 'Home', 'End', 'PageUp', 'PageDown', 'Insert']);
const named = (k) => NAMED.has(k) || /^Arrow|^F\d+$/.test(k);

/** The key spec for a key press, e.g. "S", ",", "Shift+ArrowLeft", "Mod+Z". Null for lone modifiers. */
export function specOf(e) {
  let k = e.key;
  if (!k || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'Dead', 'Unidentified', 'Process'].includes(k)) return null;
  if (k === ' ') k = 'Space';
  if (k.length === 1) k = k.toUpperCase();
  const letter = /^\p{L}$/u.test(k);
  const parts = [];
  if (e.metaKey || e.ctrlKey) parts.push('Mod');
  if (e.altKey && (named(k) || e.metaKey || e.ctrlKey)) parts.push('Alt');
  // Shift is part of typing ?, + and the like, so it only counts for letters and named keys
  if (e.shiftKey && (letter || named(k))) parts.push('Shift');
  parts.push(k);
  return parts.join('+');
}

/** The action for a key press, or null. */
export function actionFor(e) {
  const spec = specOf(e);
  if (!spec) return null;
  for (const a of ACTIONS) if (keysFor(a.id).includes(spec)) return a.id;
  return null;
}

const SHOW = {
  Space: 'Space', Enter: isMac ? 'Return' : 'Enter', Escape: 'Esc', Backspace: isMac ? 'Delete' : 'Backspace',
  Delete: isMac ? 'Fwd Delete' : 'Delete', Home: isMac ? 'Home (fn ←)' : 'Home', End: isMac ? 'End (fn →)' : 'End',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', PageUp: 'Page Up', PageDown: 'Page Down', '-': '−',
};

/** How a key spec is shown, e.g. "⌘Z" on a Mac and "Ctrl+Z" elsewhere. */
export function label(spec) {
  const parts = spec.split('+');
  let key = parts.pop();
  if (key === '' && spec.endsWith('+')) { parts.pop(); key = '+'; }
  const mods = parts.map((m) => (isMac ? { Mod: '⌘', Shift: '⇧', Alt: '⌥' } : { Mod: 'Ctrl+', Shift: 'Shift+', Alt: 'Alt+' })[m] || m);
  return mods.join('') + (SHOW[key] ?? key);
}

/** A short text for a button's tooltip, e.g. "Set start here (S)". */
export function hint(id, text) {
  const ks = keysFor(id);
  return ks.length ? `${text} (${label(ks[0])})` : text;
}
