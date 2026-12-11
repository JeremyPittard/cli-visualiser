import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from 'tui';
import { drawApp } from '../src/ui/view.js';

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

  assert.match(screen, /Now Playing/);
  assert.match(screen, /Song title/);
  assert.match(screen, /Artist name/);
  assert.match(screen, /Album name/);
  assert.match(screen, /SPACE PLAY\/PAUSE/);
  const meter = app.find('▄▄');
  const song = app.find('Song title');
  const artist = app.find('Artist name');
  const album = app.find('Album name');
  const heading = app.find('Now Playing');
  const clockText = screen.match(/\d{2}:\d{2}:\d{2}/)?.[0];
  assert.ok(clockText);
  const clock = app.find(clockText);
  assert.ok(song.y < meter.y, 'track details should appear above meter');
  assert.equal(song.x, artist.x);
  assert.equal(artist.x, album.x);
  assert.ok(song.x < heading.x && heading.x < clock.x, 'metadata, heading, and clock should occupy left, center, and right');
  assert.ok(Math.abs((heading.x + 'Now Playing'.length / 2) - 32) <= 1, 'heading should center on screen');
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

test('draws held peaks in red and loading animation when audio is silent', () => {
  const peakApp = render({
    demo: true,
    trackText: 'Synthetic demo audio\nDemo artist\nDemo album',
    levels: [0.5],
    peaks: [{ level: 1 }],
    captureError: null,
  });
  const peak = peakApp.find('▰▰');
  assert.ok(peak);
  assert.equal(peakApp.cell(peak.x, peak.y).fg, '#ff0000');

  const silentApp = render({ demo: true, trackText: '', levels: [], peaks: [], captureError: null });
  assert.ok(silentApp.screen().some((line) => /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/u.test(line)));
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
