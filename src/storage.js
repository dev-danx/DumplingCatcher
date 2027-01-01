import { SAVE_KEY, createDefaultSave, normalizeSave } from './progression.js';

export function loadSave(storage, options = {}) {
  const defaults = {
    defaultReducedMotion: Boolean(options.defaultReducedMotion ?? false),
    defaultMuted: Boolean(options.defaultMuted ?? false),
  };
  const fallback = () => createDefaultSave({
    reducedMotion: defaults.defaultReducedMotion,
    muted: defaults.defaultMuted,
  });

  if (!storage || typeof storage.getItem !== 'function') {
    return { save: fallback(), persistent: false, loaded: false, corrupted: false };
  }

  let raw;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return { save: fallback(), persistent: false, loaded: false, corrupted: false };
  }

  if (raw === null || raw === undefined || raw === '') {
    return { save: fallback(), persistent: true, loaded: false, corrupted: false };
  }

  try {
    const parsed = JSON.parse(raw);
    return {
      save: normalizeSave(parsed, defaults),
      persistent: true,
      loaded: true,
      corrupted: false,
    };
  } catch {
    return { save: fallback(), persistent: true, loaded: false, corrupted: true };
  }
}

export function saveGame(storage, save) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage) {
  if (!storage || typeof storage.removeItem !== 'function') return false;
  try {
    storage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
