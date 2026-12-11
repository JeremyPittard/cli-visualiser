import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from 'tui';
import { drawApp, drawEcgMeter, drawPeakMeter, drawVuMeter } from '../src/ui/view.js';

function render(state, dimensions = { columns: 64, rows: 20 }) {
  return createTestApp({
    ...dimensions,
    view: (frame) => drawApp(frame, state),
  });
}

test('draws app sections and current track using tui', () => {
  const app = render({
    demo: false,
    trackText: 'Song title\nArtist name\nAlbum name',
    levels: [0.2, 0.6, 1],
    peaks: [],
    captureError: null,
  });
  const screen = app.screen().join('\n');

  assert.match(screen, /Song title/);
  assert.match(screen, /Artist name/);
  assert.match(screen, /Album name/);
  assert.match(screen, /SPACE PLAY\/PAUSE/);
  const meter = app.find('●') || app.find('╱') || app.find('╲') || app.find('─') || app.find('█') || app.find('▄▄');
  const song = app.find('Song title');
  const artist = app.find('Artist name');
  const album = app.find('Album name');
  const clockText = screen.match(/\d{2}:\d{2}:\d{2}/)?.[0];
  assert.ok(clockText);
  const clock = app.find(clockText);
  assert.ok(song.y < meter.y, 'track details should appear above meter');
  assert.equal(clock.y, song.y, 'clock should align with first track line');
  assert.equal(song.x, artist.x);
  assert.equal(artist.x, album.x);
  assert.ok(song.x < clock.x, 'metadata should stay left of clock');
  assert.equal(app.cell(song.x, song.y).bold, true);
  assert.equal(app.cell(album.x, album.y).dim, true);
});

test('replaces configured words in displayed track metadata', () => {
  const app = render({
    demo: false,
    trackText: 'Song title: Fuck\nArtist name\nAlbum name',
    levels: [],
    peaks: [],
    captureError: null,
  });
  const screen = app.screen().join('\n');

  assert.match(screen, /Duck/);
  assert.doesNotMatch(screen, /Fuck/);
});

test('draws held peaks in red and idle state when audio is silent', () => {
  const peakApp = createTestApp({
    columns: 64,
    rows: 20,
    view: (frame) => drawPeakMeter(frame, frame.rect, {
      levels: [0.5],
      peaks: [{ level: 1 }],
      captureError: null,
    }),
  });
  const peak = peakApp.find('▰▰');
  assert.ok(peak);
  assert.equal(peakApp.cell(peak.x, peak.y).fg, '#ff0000');

  const silentApp = render({ demo: true, trackText: '', levels: [], peaks: [], captureError: null });
  const silentScreen = silentApp.screen().join('\n');
  assert.ok(silentScreen.includes('●') || silentScreen.includes('─') || /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/u.test(silentScreen));
});

test('colors upper peak-meter segments yellow while keeping lower segments green', () => {
  const app = createTestApp({
    columns: 32,
    rows: 12,
    view: (frame) => drawPeakMeter(frame, frame.rect, {
      levels: [0.8],
      peaks: [],
      signalDetected: true,
      captureError: null,
    }),
  });
  const upperSegment = app.find('▄▄');

  assert.ok(upperSegment);
  assert.equal(app.cell(upperSegment.x, upperSegment.y).fg, '#ffff00');
  assert.equal(app.cell(upperSegment.x, 11).fg, '#00ff00');
});

test('draws a single analog VU dial with scale and needle', () => {
  const app = createTestApp({
    columns: 40,
    rows: 10,
    view: (frame) => drawVuMeter(frame, frame.rect, {
      levels: [0.8, 0.8],
      signalDetected: true,
      captureError: null,
    }),
  });
  const screen = app.screen().join('\n');

  assert.match(screen, /VU\s+-2 dB/);
  assert.match(screen, /-36/);
  assert.match(screen, /-12/);
  assert.ok(app.find('●'), 'dial should show needle pivot');
  assert.ok(app.screen().some((line) => /[╱╲]/u.test(line)), 'dial should show angled needle');
  assert.ok(app.screen().some((line) => line.includes('·')), 'dial should show faded arc');
  assert.equal(app.screen().length, 10);
});

test('draws ECG-style trace from frequency bands with a muted frequency axis', () => {
  const app = createTestApp({
    columns: 64,
    rows: 16,
    view: (frame) => drawEcgMeter(frame, frame.rect, {
      levels: [0.05, 0.1, 0.12, 0.85, 0.2, 0.15, 0.7, 0.25],
      signalDetected: true,
      captureError: null,
    }),
  });
  const screen = app.screen().join('\n');

  assert.match(screen, /AUDIO FREQUENCY TRACE/);
  assert.match(screen, /40Hz/);
  assert.match(screen, /1k/);
  assert.match(screen, /16k/);
  assert.ok(app.screen().some((line) => /[╱╲]/u.test(line)), 'trace should connect frequency levels');
  assert.equal(app.screen().length, 16);
});

test('fits meter layout within compact terminal dimensions', () => {
  const app = render({
    demo: true,
    trackText: 'Demo',
    levels: Array(24).fill(1),
    peaks: [],
    captureError: null,
  }, { columns: 24, rows: 10 });

  assert.equal(app.screen().length, 10);
  assert.ok(app.screen().every((line) => line.length <= 24));
});
