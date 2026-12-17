import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from 'tui';
import { createPlaylistFlow, isPlaylistSendShortcut } from '../src/ui/playlist-flow.js';

const currentTrack = { title: 'Nightwalker', artist: 'Echo Division' };
const playlists = [
  { id: 'playlist-1', name: 'Road Trip' },
  { id: 'playlist-2', name: 'Late Night' },
];
const exactTrack = { id: 'track-1', title: 'Nightwalker', artists: ['Echo Division'] };

function createHarness({
  connected = true,
  defaultPlaylist = null,
  candidates = [exactTrack],
  availablePlaylists = playlists,
  addResult = { added: true, alreadyPresent: false },
  onSendComplete = () => {},
} = {}) {
  const calls = [];
  const settings = { defaultPlaylist };
  const store = {
    settings,
    update(key, value) {
      calls.push(['settings.update', key, value]);
      settings[key] = value;
      return { saved: true };
    },
  };
  const auth = {
    isConnected: () => connected,
    async connect() { calls.push(['auth.connect']); connected = true; return { connected: true }; },
    async disconnect() { calls.push(['auth.disconnect']); connected = false; return { connected: false }; },
    async cancelPending() { calls.push(['auth.cancelPending']); },
  };
  const api = {
    async listPlaylists() { calls.push(['api.listPlaylists']); return availablePlaylists; },
    async searchTracks(track) { calls.push(['api.searchTracks', track]); return candidates; },
    async addTrack(value) { calls.push(['api.addTrack', value]); return addResult; },
  };
  const flow = createPlaylistFlow({ auth, api, settingsStore: store, onSendComplete });
  return { flow, calls, settings, auth };
}

test('recognizes Alt+S as playlist-send hotkey', () => {
  let receivedKey;
  const app = createTestApp({
    columns: 20,
    rows: 8,
    view: () => {},
    keys: (key) => { receivedKey = key; return true; },
  });

  app.press('alt+s');
  assert.equal(isPlaylistSendShortcut(receivedKey), true);
  app.press('s');
  assert.equal(isPlaylistSendShortcut(receivedKey), false);
});

test('routes focused Alt+S to default playlist send and ignores it while blocked', () => {
  const { flow, calls } = createHarness({ defaultPlaylist: playlists[0] });
  let handled = false;
  const app = createTestApp({
    columns: 20,
    rows: 8,
    view: () => {},
    keys: (key) => { handled = flow.handleShortcut(key, currentTrack, false); return handled; },
  });

  app.press('alt+s');
  assert.equal(handled, true);
  assert.ok(calls.some(([name]) => name === 'api.searchTracks'));
  assert.equal(flow.isOpen, true);

  const blocked = createHarness({ defaultPlaylist: playlists[0] });
  const blockedApp = createTestApp({
    columns: 20,
    rows: 8,
    view: () => {},
    keys: (key) => blocked.flow.handleShortcut(key, currentTrack, true),
  });
  blockedApp.press('alt+s');
  assert.equal(blocked.flow.isOpen, false);
  assert.equal(blocked.calls.length, 0);
});

test('renders a connect prompt and connected-services status without secrets', async () => {
  const { flow } = createHarness({ connected: false });
  const app = createTestApp({
    columns: 80,
    rows: 24,
    view: (frame) => flow.draw(frame),
    keys: (key) => flow.handleKey(key),
  });

  await flow.startSend(currentTrack, 'menu');
  flow.draw(app.frame);
  app.settle();
  assert.match(app.screen().join('\\n'), /SEND TO PLAYLIST/);
  assert.match(app.screen().join('\\n'), /Connect Tidal to send this track/);
  assert.match(app.screen().join('\\n'), /Connect Tidal/);
  assert.doesNotMatch(app.screen().join('\\n'), /client-secret-sentinel|access-token/);
});

test('renders a playlist picker with searchable existing playlists', async () => {
  const { flow } = createHarness();
  const app = createTestApp({ columns: 80, rows: 24, view: (frame) => flow.draw(frame) });

  await flow.startSend(currentTrack, 'hotkey');
  flow.draw(app.frame);
  app.settle();

  const screen = app.screen().join('\\n');
  assert.match(screen, /Search playlists/);
  assert.match(screen, /Road Trip/);
  assert.match(screen, /Late Night/);
});

test('shows flat playlist names without folder labels', async () => {
  const { flow } = createHarness({
    availablePlaylists: [{ id: 'playlist-1', name: 'Road Trip' }],
  });
  const app = createTestApp({ columns: 80, rows: 24, view: (frame) => flow.draw(frame) });

  await flow.startSend(currentTrack, 'hotkey');
  flow.draw(app.frame);
  app.settle();
  assert.match(app.screen().join('\\n'), /Road Trip/);
  assert.doesNotMatch(app.screen().join('\\n'), /Workout \/ Road Trip/);
});

test('Enter activates the selected connect option in the send prompt', async () => {
  const { flow, calls } = createHarness({ connected: false });
  const app = createTestApp({
    columns: 80,
    rows: 24,
    view: (frame) => flow.draw(frame),
    keys: (key) => flow.handleKey(key),
  });

  await flow.startSend(currentTrack, 'menu');
  flow.draw(app.frame);
  app.settle();
  app.press('enter');

  assert.ok(calls.some(([name]) => name === 'auth.connect'));
});

test('Enter activates the selected default-send option', async () => {
  const { flow, calls } = createHarness({ defaultPlaylist: playlists[0] });
  const app = createTestApp({
    columns: 80,
    rows: 24,
    view: (frame) => flow.draw(frame),
    keys: (key) => flow.handleKey(key),
  });

  await flow.startSend(currentTrack, 'menu');
  flow.draw(app.frame);
  app.settle();
  app.press('enter');

  assert.ok(calls.some(([name]) => name === 'api.searchTracks'));
});

test('prompts disconnected user to connect before loading playlists', async () => {
  const { flow, calls } = createHarness({ connected: false });

  await flow.startSend(currentTrack, 'menu');

  assert.equal(flow.stage, 'connect-prompt');
  assert.deepEqual(calls, []);
  await flow.choose('connect-tidal');
  assert.ok(calls.some(([name]) => name === 'auth.connect'));
  assert.ok(calls.some(([name]) => name === 'api.listPlaylists'));
  assert.equal(flow.stage, 'playlist-picker');
});

test('focused hotkey adds a unique exact match to the saved default playlist', async () => {
  const defaultPlaylist = playlists[0];
  const { flow, calls } = createHarness({ defaultPlaylist });

  await flow.startSend(currentTrack, 'hotkey');

  assert.deepEqual(calls.find(([name]) => name === 'api.addTrack'), [
    'api.addTrack',
    { playlistId: defaultPlaylist.id, trackId: exactTrack.id },
  ]);
  assert.equal(flow.isOpen, false);
  assert.match(flow.message, /Added Nightwalker to Road Trip/);
});

test('signals a sent confirmation only when TIDAL actually adds the track', async () => {
  const confirmations = [];
  const { flow } = createHarness({
    defaultPlaylist: playlists[0],
    onSendComplete: (details) => confirmations.push(details),
  });

  await flow.startSend(currentTrack, 'hotkey');
  assert.deepEqual(confirmations, [{ trackTitle: 'Nightwalker', playlistName: 'Road Trip' }]);

  const duplicateConfirmations = [];
  const duplicate = createHarness({
    defaultPlaylist: playlists[0],
    addResult: { added: false, alreadyPresent: true },
    onSendComplete: (details) => duplicateConfirmations.push(details),
  });
  await duplicate.flow.startSend(currentTrack, 'hotkey');
  assert.deepEqual(duplicateConfirmations, []);
});

test('requires explicit track choice when multiple exact catalog matches exist', async () => {
  const candidates = [exactTrack, { ...exactTrack, id: 'track-2' }];
  const { flow, calls } = createHarness({
    defaultPlaylist: playlists[0],
    candidates,
  });

  await flow.startSend(currentTrack, 'hotkey');

  assert.equal(flow.stage, 'track-picker');
  assert.equal(calls.some(([name]) => name === 'api.addTrack'), false);
  await flow.choose('track:track-2');
  assert.deepEqual(calls.find(([name]) => name === 'api.addTrack'), [
    'api.addTrack',
    { playlistId: playlists[0].id, trackId: 'track-2' },
  ]);
});

test('offers to save the first selected playlist as default before sending', async () => {
  const { flow, calls, settings } = createHarness();

  await flow.startSend(currentTrack, 'hotkey');
  assert.equal(flow.stage, 'playlist-picker');
  await flow.choose('playlist:playlist-2');
  assert.equal(flow.stage, 'default-choice');
  await flow.choose('set-default-and-send');

  assert.deepEqual(settings.defaultPlaylist, playlists[1]);
  assert.ok(calls.some(([name]) => name === 'api.addTrack'));
});

test('ad-hoc playlist send leaves saved default unchanged', async () => {
  const { flow, settings } = createHarness({ defaultPlaylist: playlists[0] });

  await flow.startSend(currentTrack, 'menu');
  assert.equal(flow.stage, 'destination');
  await flow.choose('choose-another-playlist');
  await flow.choose('playlist:playlist-2');

  assert.deepEqual(settings.defaultPlaylist, playlists[0]);
  assert.equal(flow.isOpen, false);
});

test('does not call TIDAL when no current track is available', async () => {
  const { flow, calls } = createHarness();

  await flow.startSend(null, 'hotkey');

  assert.equal(flow.stage, 'result');
  assert.match(flow.message, /No current track/);
  assert.equal(calls.length, 0);
});
