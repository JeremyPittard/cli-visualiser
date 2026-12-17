import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyPaletteSelection, createSettingsStore, DEFAULT_SETTINGS } from '../src/settings.js';

function temporaryDirectory(t) {
  const directory = mkdtempSync(join(tmpdir(), 'tidal-spectrum-settings-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('uses ridges and enabled censorship when preferences do not exist', (t) => {
  const path = join(temporaryDirectory(t), 'settings.json');
  const store = createSettingsStore(path);

  assert.deepEqual(store.settings, DEFAULT_SETTINGS);
  assert.equal(store.loadError, null);
});

test('applies setting changes immediately and persists them for next launch', (t) => {
  const path = join(temporaryDirectory(t), 'settings.json');
  const store = createSettingsStore(path);

  assert.deepEqual(store.update('animation', 'oscilloscope'), { saved: true, error: null });
  assert.deepEqual(store.update('useCensoredWordList', false), { saved: true, error: null });
  assert.equal(store.settings.animation, 'oscilloscope');
  assert.equal(store.settings.useCensoredWordList, false);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), {
    animation: 'oscilloscope',
    useCensoredWordList: false,
    defaultPlaylist: null,
  });

  const reloaded = createSettingsStore(path);
  assert.equal(reloaded.settings.animation, 'oscilloscope');
  assert.equal(reloaded.settings.useCensoredWordList, false);
});

test('persists and restores a non-secret default playlist selection', (t) => {
  const path = join(temporaryDirectory(t), 'settings.json');
  const store = createSettingsStore(path);
  const playlist = { id: 'playlist-1', name: 'Road Trip' };

  assert.deepEqual(store.update('defaultPlaylist', playlist), { saved: true, error: null });
  assert.deepEqual(store.settings.defaultPlaylist, playlist);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).defaultPlaylist, playlist);
  assert.deepEqual(createSettingsStore(path).settings.defaultPlaylist, playlist);
});

test('rejects malformed default playlist selections', (t) => {
  const store = createSettingsStore(join(temporaryDirectory(t), 'settings.json'));

  assert.throws(() => store.update('defaultPlaylist', { id: '', name: 'Broken' }), TypeError);
  assert.throws(() => store.update('defaultPlaylist', { id: 'id', name: '' }), TypeError);
  assert.throws(() => store.update('defaultPlaylist', { id: ['bad', 'id'].join(String.fromCharCode(10)), name: 'Road Trip' }), TypeError);
  assert.throws(() => store.update('defaultPlaylist', 'playlist-1'), TypeError);
});

test('migrates a saved waveform choice to oscilloscope', (t) => {
  const path = join(temporaryDirectory(t), 'settings.json');
  writeFileSync(path, JSON.stringify({ animation: 'waveform', useCensoredWordList: true }), 'utf8');

  const store = createSettingsStore(path);
  assert.equal(store.settings.animation, 'oscilloscope');
});

test('uses defaults when saved preferences are malformed', (t) => {
  const path = join(temporaryDirectory(t), 'settings.json');
  writeFileSync(path, '{', 'utf8');

  const store = createSettingsStore(path);
  assert.deepEqual(store.settings, DEFAULT_SETTINGS);
  assert.ok(store.loadError instanceof SyntaxError);
});

test('keeps setting active for this session and reports failed persistence', (t) => {
  const directory = temporaryDirectory(t);
  const blocker = join(directory, 'not-a-directory');
  writeFileSync(blocker, 'file');
  const store = createSettingsStore(join(blocker, 'settings.json'));

  const result = store.update('animation', 'oscilloscope');
  assert.equal(result.saved, false);
  assert.ok(result.error);
  assert.equal(store.settings.animation, 'oscilloscope');
});

test('applies palette selections to live settings and saves each choice', (t) => {
  const store = createSettingsStore(join(temporaryDirectory(t), 'settings.json'));

  assert.equal(applyPaletteSelection('toggle-censorship', store).saved, true);
  assert.equal(store.settings.useCensoredWordList, false);
  assert.equal(applyPaletteSelection('animation:oscilloscope', store).saved, true);
  assert.equal(store.settings.animation, 'oscilloscope');
  assert.equal(applyPaletteSelection('animation:ridges', store).saved, true);
  assert.equal(store.settings.animation, 'ridges');
});

test('rejects unsupported settings and animation values', (t) => {
  const store = createSettingsStore(join(temporaryDirectory(t), 'settings.json'));

  assert.throws(() => store.update('animation', 'unknown'), RangeError);
  assert.throws(() => store.update('useCensoredWordList', 'off'), TypeError);
  assert.throws(() => store.update('other', true), RangeError);
});
