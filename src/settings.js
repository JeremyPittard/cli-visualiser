import {
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DEFAULT_SETTINGS = Object.freeze({
  animation: 'ridges',
  useCensoredWordList: true,
});

const ANIMATIONS = new Set(['ridges', 'oscilloscope']);
const APP_DIRECTORY = 'tidal-spectrum-tui';

export function getSettingsPath(env = process.env, platform = process.platform, home = homedir()) {
  const base = env.APPDATA || (platform === 'win32'
    ? join(home, 'AppData', 'Roaming')
    : join(home, '.config'));
  return join(base, APP_DIRECTORY, 'settings.json');
}

function isSettingsObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function createSettingsStore(settingsPath = getSettingsPath()) {
  const settings = { ...DEFAULT_SETTINGS };
  let loadError = null;

  try {
    const stored = JSON.parse(readFileSync(settingsPath, 'utf8'));
    if (!isSettingsObject(stored)) {
      throw new TypeError('Preferences must contain a JSON object');
    }

    const savedAnimation = stored.animation === 'waveform' ? 'oscilloscope' : stored.animation;
    if (ANIMATIONS.has(savedAnimation)) settings.animation = savedAnimation;
    else if ('animation' in stored) loadError = new TypeError('Invalid saved animation preference');

    if (typeof stored.useCensoredWordList === 'boolean') {
      settings.useCensoredWordList = stored.useCensoredWordList;
    } else if ('useCensoredWordList' in stored) {
      loadError = new TypeError('Invalid saved censorship preference');
    }
  } catch (error) {
    if (error.code !== 'ENOENT') loadError = error;
  }

  function update(key, value) {
    if (key === 'animation' && !ANIMATIONS.has(value)) {
      throw new RangeError(`Unsupported animation: ${value}`);
    }
    if (key === 'useCensoredWordList' && typeof value !== 'boolean') {
      throw new TypeError('useCensoredWordList must be true or false');
    }
    if (!(key in DEFAULT_SETTINGS)) throw new RangeError(`Unsupported setting: ${key}`);

    settings[key] = value;
    const temporaryPath = `${settingsPath}.${process.pid}.tmp`;

    try {
      mkdirSync(dirname(settingsPath), { recursive: true });
      writeFileSync(temporaryPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
      renameSync(temporaryPath, settingsPath);
      loadError = null;
      return { saved: true, error: null };
    } catch (error) {
      try {
        unlinkSync(temporaryPath);
      } catch {}
      return { saved: false, error };
    }
  }

  return {
    settings,
    get loadError() {
      return loadError;
    },
    update,
  };
}

export const settingsStore = createSettingsStore();
export const settings = settingsStore.settings;

export function applyPaletteSelection(selection, store = settingsStore) {
  if (selection === 'toggle-censorship') {
    return store.update('useCensoredWordList', !store.settings.useCensoredWordList);
  }
  if (selection === 'animation:ridges' || selection === 'animation:oscilloscope') {
    return store.update('animation', selection.slice('animation:'.length));
  }
  throw new RangeError(`Unsupported palette selection: ${selection}`);
}
