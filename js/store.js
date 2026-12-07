// store.js: saves the task and settings in this browser only (localStorage).
// Nothing is sent anywhere. If storage is blocked, the app still works.

const KEY = 'stepwise.v1';

export const DEFAULT_SETTINGS = {
  dyslexia: false, contrast: false, ruler: false, sound: false, scale: 100, rate: 1,
};

export function load(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(KEY);
    if (!raw) return { task: null, settings: { ...DEFAULT_SETTINGS } };
    const data = JSON.parse(raw);
    return { task: data.task || null, settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) } };
  } catch {
    return { task: null, settings: { ...DEFAULT_SETTINGS } };
  }
}

export function save(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify({ task: state.task, settings: state.settings }));
    return true;
  } catch {
    return false;
  }
}

export function clear(storage = globalThis.localStorage) {
  try { storage.removeItem(KEY); } catch { /* storage blocked: nothing to clear */ }
}
