import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from 'tui';
import * as view from '../src/ui/view.js';
import { theme } from '../src/ui/theme.js';
import { settings } from '../src/settings.js';

const { drawApp, drawSpectrumAnalyzer } = view;

test.beforeEach(() => {
  settings.animation = 'ridges';
  settings.useCensoredWordList = true;
});

const TRACK = {
  title: 'Nightwalker',
  artist: 'Echo Division',
  album: 'Synapse Drive',
  genre: 'Synthwave',
  position: 120,
  duration: 240,
  trackNumber: 2,
  albumTrackCount: 9,
  app: 'player.exe',
  playback: 'PLAYING',
};

function render(state, dimensions = { columns: 100, rows: 30 }) {
  return createTestApp({
    ...dimensions,
    view: (frame) => drawApp(frame, state),
  });
}

function baseState(overrides = {}) {
  return {
    trackText: '',
    trackInfo: TRACK,
    levels: Array(24).fill(0.6),
    peaks: Array(24).fill({ level: 0.7 }),
    signalDetected: true,
    captureError: null,
    ...overrides,
  };
}

test('draws bracketed header, rule, and adjacent panels in design order', () => {
  const app = render(baseState(), { columns: 100, rows: 34 });
  const screen = app.screen();
  const joined = screen.join('\n');

  assert.match(screen[0], /^\[tidal-spectrum\] \[animation: ridges\] \[track: NOW PLAYING\] \[100x34\] \[\d{2}:\d{2}:\d{2}\]/);
  assert.match(screen[1], /^─+$/);

  const meter = app.find('SPECTRAL PEAK METER (dBFS)');
  const track = app.find('TRACK INFORMATION');
  const spectrum = app.find('SPECTRUM ANALYZER (40 Hz - 16 kHz)');
  const controls = app.find('CONTROLS');
  assert.equal(meter.y, 2);
  assert.ok(meter.y < track.y && track.y < spectrum.y && spectrum.y < controls.y);
  assert.match(joined, /\[Peak band: .* dBFS\]/);
  assert.match(joined, /\[SPACE\] Play\/Pause/);
});

test('shows Tidal connection state in the controls status line', () => {
  const screen = render(baseState({ tidalStatus: 'Connected' })).screen().join('\\n');
  assert.match(screen, /TIDAL: Connected/);
});

test('keeps playback controls visible while showing status feedback', () => {
  const screen = render(baseState({ controlsText: 'Tidal request failed' })).screen().join('\\n');
  assert.match(screen, /Tidal request failed/);
  assert.ok(screen.includes('[SPACE] Play/Pause'));
});

test('expires control toasts while keeping keyboard shortcuts visible', () => {
  const state = baseState({
    controlsText: 'Tidal request failed',
    controlsTextUntil: 1_000,
  });
  const app = render(state);
  assert.match(app.screen().join('\\n'), /Tidal request failed/);

  app.frame.time = 1_001;
  drawApp(app.frame, state);
  app.settle();
  assert.doesNotMatch(app.screen().join('\\n'), /Tidal request failed/);
  assert.ok(app.screen().join('\\n').includes('[SPACE] Play/Pause'));
});

test('shows a sent confirmation during a short shader pulse, then returns to controls', () => {
  const app = render(baseState({
    sendConfirmationAt: 0,
    sendConfirmationLabel: '✓ Sent Nightwalker to Road Trip',
  }));

  assert.match(app.screen().join('\\n'), /Sent Nightwalker to Road Trip/);
  assert.ok(app.screen().join('\\n').includes('[SPACE] Play/Pause'));
  const expired = render(baseState({
    sendConfirmationAt: -2_500,
    sendConfirmationLabel: '✓ Sent Nightwalker to Road Trip',
  })).screen().join('\\n');
  assert.doesNotMatch(expired, /Sent Nightwalker to Road Trip/);
  assert.match(expired, /\[SPACE\] Play\/Pause/);
});

test('keeps hotkeys visible with a message on two-row compact controls panel', () => {
  const screen = render(
    baseState({ controlsText: 'Tidal request failed' }),
    { columns: 80, rows: 24 },
  ).screen().join('\\n');
  assert.match(screen, /CONTROLS • Tidal request failed/);
  assert.ok(screen.includes('[SPACE] Play/Pause'));
});

test('keeps Tidal connection status visible on compact layouts', () => {
  const screen = render(
    baseState({ tidalStatus: 'Connected' }),
    { columns: 80, rows: 24 },
  ).screen();
  assert.match(screen[0], /TIDAL: Connected/);
});

test('shows only track fields Windows provides', () => {
  const full = render(baseState(), { columns: 100, rows: 34 }).screen().join('\n');
  assert.match(full, /Title:\s+Nightwalker/);
  assert.match(full, /Artist:\s+Echo Division/);
  assert.match(full, /Album:\s+Synapse Drive/);
  assert.match(full, /Duration:\s+02:00 \/ 04:00\s+\[▉+ +\] 50\.0%/);
  assert.match(full, /Genre:\s+Synthwave/);
  assert.match(full, /Player:\s+player\.exe/);
  assert.match(full, /Metadata:\s+Track #02 of 9/);
  assert.doesNotMatch(full, /MONO|CLIP|Codec|Bitrate|▒/i);

  const sparse = render(baseState({
    trackInfo: { title: 'Song', artist: 'Artist', album: 'Album', position: null, duration: 240 },
  })).screen().join('\n');
  assert.doesNotMatch(sparse, /Duration:|Genre:|Player:|Metadata:/);

  const compact = render(baseState(), { columns: 80, rows: 20 }).screen().join('\n');
  assert.match(compact, /Duration:\s+02:00 \/ 04:00/);
});

test('replaces configured words in displayed track metadata', () => {
  const fromText = render(baseState({
    trackInfo: null,
    trackText: 'Song title: Fuck\nArtist name\nAlbum name',
  })).screen().join('\n');
  assert.match(fromText, /Duck/);
  assert.doesNotMatch(fromText, /Fuck/);

  const fromInfoApp = render(baseState({ trackInfo: { ...TRACK, title: 'Fuck' } }));
  const fromInfo = fromInfoApp.screen().join('\n');
  assert.match(fromInfo, /Duck/);
  assert.doesNotMatch(fromInfo, /Fuck/);
  const replacement = fromInfoApp.find('Duck');
  assert.equal(fromInfoApp.cell(replacement.x, replacement.y).fg, theme.colors.censoredWord);

  const compact = render(baseState({ trackInfo: { ...TRACK, title: 'Fuck' } }), { columns: 100, rows: 10 });
  const compactReplacement = compact.find('Duck');
  assert.equal(compact.cell(compactReplacement.x, compactReplacement.y).fg, theme.colors.censoredWord);

  const naturalWord = render(baseState({ trackInfo: { ...TRACK, title: 'Duck' } }));
  const naturalDuck = naturalWord.find('Duck');
  assert.equal(naturalWord.cell(naturalDuck.x, naturalDuck.y).fg, theme.colors.track);
});

test('applies censorship toggle to metadata rendering immediately', () => {
  settings.useCensoredWordList = false;
  const screen = render(baseState({ trackInfo: { ...TRACK, title: 'Fuck' } })).screen().join('\n');
  assert.match(screen, /Fuck/);
  assert.doesNotMatch(screen, /Duck/);
});

test('draws five dBFS-scaled band rows with spaced chunky blocks and held-peak glyphs', () => {
  const app = render(baseState({
    levels: Array(24).fill(0.5),
    peaks: Array(24).fill({ level: 0.8 }),
  }), { columns: 100, rows: 34 });
  const screen = app.screen();
  const meterTitle = app.find('SPECTRAL PEAK METER (dBFS)');
  const firstBarRow = meterTitle.y + 2;

  assert.match(screen[firstBarRow - 1], /-66.*-54.*-42.*-30.*-18 dB/);
  assert.match(screen[firstBarRow], /▉+ +│ +/);
  assert.match(screen[firstBarRow], /\[ -42\.0 dBFS \]/);
  assert.doesNotMatch(screen[firstBarRow + 1].slice(2, 70), /▉|│/);
  assert.match(screen[firstBarRow + 8], /▉+ +│ +/);
  assert.match(screen[firstBarRow + 9], /-66.*-18 dB/);
  assert.match(screen[firstBarRow + 10], /Peak band:/);
});

test('colors meter zones, empty cells, and peak markers from the theme', () => {
  const app = render(baseState({
    levels: Array(24).fill(1),
    peaks: Array(24).fill({ level: 1 }),
  }));
  const row = app.find('SPECTRAL PEAK METER (dBFS)').y + 4;
  const first = app.cell(2, row);
  const middle = app.cell(2 + 55, row);
  const last = app.cell(2 + 70, row);

  assert.equal(first.fg, theme.colors.meterLow);
  assert.equal(middle.fg, theme.colors.meter);
  assert.equal(last.fg, theme.colors.warning);

  const quiet = render(baseState({ levels: Array(24).fill(0.1), peaks: Array(24).fill({ level: 0.1 }) }));
  const quietRow = quiet.find('SPECTRAL PEAK METER (dBFS)').y + 4;
  assert.equal(quiet.cell(2 + 71, quietRow).text, ' ');
  assert.equal(quiet.cell(2 + 71, quietRow).fg, theme.colors.meterEmpty);

  const marker = render(baseState({ levels: Array(24).fill(0.2), peaks: Array(24).fill({ level: 0.6 }) }));
  const markerRow = marker.find('SPECTRAL PEAK METER (dBFS)').y + 4;
  const markerX = marker.screen()[markerRow].indexOf('│', 2);
  assert.equal(marker.cell(markerX, markerRow).fg, theme.colors.peakMarker);
});

test('draws a Braille spectrum ridgeline with depth fade and peak accents', () => {
  const previous = { ...theme.colors };
  Object.assign(theme.colors, {
    spectrum: '#00ffff',
    spectrumHigh: '#ff00ff',
    spectrumDistant: '#555555',
    spectrumAccent: '#ff0000',
    spectrumBackground: '#000000',
  });
  try {
    const levels = Array(24).fill(0.5);
    const app = createTestApp({
      columns: 40,
      rows: 6,
      view: (frame) => drawSpectrumAnalyzer(frame, frame.rect, {
        levels,
        peaks: Array(24).fill({ level: 0.9 }),
        spectrumHistory: Array.from({ length: 20 }, (_, index) => Array(24).fill(index / 20)),
        signalDetected: true,
        captureError: null,
      }),
    });
    const screen = app.screen();
    const cells = screen.flatMap((line, y) => [...line].map((glyph, x) => ({ glyph, cell: app.cell(x, y) })));

    const ridgeCells = cells.filter(({ glyph }) => /[\u2800-\u28ff]/u.test(glyph));
    assert.ok(ridgeCells.length > 0);
    assert.ok(new Set(ridgeCells.map(({ cell }) => cell.fg)).size >= 3);
    assert.ok(cells.some(({ cell }) => cell.fg === '#ff0000'));
    assert.equal(app.cell(0, 0).bg, '#000000');
  } finally {
    Object.assign(theme.colors, previous);
  }
});

test('draws a single-line oscilloscope trace from raw samples using the spectrum theme', () => {
  settings.animation = 'oscilloscope';
  const previous = theme.colors.spectrum;
  theme.colors.spectrum = '#00ffff';
  try {
    const app = createTestApp({
      columns: 40,
      rows: 6,
      view: (frame) => drawSpectrumAnalyzer(frame, frame.rect, {
        levels: Array(24).fill(0.5),
        peaks: [],
        oscilloscopeSamples: Array.from({ length: 256 }, (_, index) => Math.sin(index / 8)),
        signalDetected: true,
        captureError: null,
      }),
    });
    const cells = app.screen().flatMap((line, y) => [...line].map((glyph, x) => ({ glyph, cell: app.cell(x, y) })));
    assert.ok(cells.some(({ glyph }) => /[\u2800-\u28ff]/u.test(glyph)));
    assert.ok(cells.some(({ cell }) => cell.fg === '#00ffff'));
    assert.equal(app.cell(0, 0).bg, '#000000');
  } finally {
    theme.colors.spectrum = previous;
  }
});

test('shows idle animation when audio is silent and capture errors when unavailable', () => {
  const idle = render(baseState({ levels: [], peaks: [], signalDetected: false })).screen().join('\n');
  assert.match(idle, /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/u);

  const failed = render(baseState({ captureError: 'no device' })).screen().join('\n');
  assert.match(failed, /Audio capture unavailable/);
  assert.match(failed, /no device/);
});

test('uses theme palette for panel borders, titles, and header', () => {
  const previous = { ...theme.colors };
  Object.assign(theme.colors, { panelBorder: '#123456', panelTitle: '#654321', heading: '#abcdef' });
  try {
    const app = render(baseState());
    assert.equal(app.cell(0, 2).fg, '#123456');
    const title = app.find('SPECTRAL PEAK METER (dBFS)');
    assert.equal(app.cell(title.x, title.y).fg, '#654321');
    assert.equal(app.cell(0, 0).fg, '#abcdef');
  } finally {
    Object.assign(theme.colors, previous);
  }
});

test('drops optional header items without clipping brackets on smaller terminals', () => {
  const medium = render(baseState(), { columns: 80, rows: 24 });
  assert.match(medium.screen()[0], /\[track: NOW PLAYING\]/);
  assert.doesNotMatch(medium.screen()[0], /\[[^\]]*$/);

  const compact = render(baseState(), { columns: 24, rows: 10 });
  assert.equal(compact.screen().length, 10);
  assert.ok(compact.screen().every((line) => line.length <= 24));
});

test('exports app rendering without obsolete meters', () => {
  assert.equal(typeof view.drawApp, 'function');
  for (const name of ['drawVuMeter', 'drawEcgMeter', 'drawPeakMeter', 'drawRidgesLayout']) {
    assert.equal(name in view, false);
  }
});
