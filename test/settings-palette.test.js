import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from 'tui';
import { createSettingsPalette } from '../src/ui/settings-palette.js';

function createPaletteApp(onSelect, settings = { animation: 'ridges', useCensoredWordList: true }) {
  const palette = createSettingsPalette(onSelect, settings);
  const app = createTestApp({
    columns: 80,
    rows: 24,
    view: (frame) => palette.draw(frame),
    keys: (key) => palette.handleShortcut(key),
  });
  return { app, palette, settings };
}

test('cycles one animation control with arrows and opens searchable animation list on Enter', () => {
  const selections = [];
  const { app, palette, settings } = createPaletteApp((value) => {
    selections.push(value);
    if (value.startsWith('animation:')) settings.animation = value.slice('animation:'.length);
    return { saved: true };
  });

  app.press('ctrl+p');
  assert.match(app.screen().join('\n'), /Animation: Ridges/);
  assert.doesNotMatch(app.screen().join('\n'), /Animation: Oscilloscope/);

  app.press('left');
  assert.equal(settings.animation, 'oscilloscope');
  assert.match(app.screen().join('\n'), /Animation: Oscilloscope/);
  app.press('right');
  assert.equal(settings.animation, 'ridges');

  app.press('enter');
  assert.match(app.screen().join('\n'), /ANIMATIONS/);
  assert.match(app.screen().join('\n'), /Oscilloscope/);
  app.type('osci');
  assert.match(app.screen().join('\n'), /Oscilloscope/);
  assert.doesNotMatch(app.screen().join('\n'), /Ridges/);
  app.press('enter');

  assert.deepEqual(selections, ['animation:oscilloscope', 'animation:ridges', 'animation:oscilloscope']);
  assert.equal(settings.animation, 'oscilloscope');
  assert.equal(palette.isOpen, true);
  assert.match(app.screen().join('\n'), /SETTINGS/);
  assert.match(app.screen().join('\n'), /Animation: Oscilloscope/);
});

test('Escape returns from animation search to settings, then closes the palette', () => {
  const { app, palette } = createPaletteApp(() => ({ saved: true }));

  app.press('ctrl+p');
  app.press('enter');
  assert.match(app.screen().join('\n'), /ANIMATIONS/);
  app.press('escape');
  assert.equal(palette.isOpen, true);
  assert.match(app.screen().join('\n'), /SETTINGS/);
  app.press('escape');
  assert.equal(palette.isOpen, false);
});

test('opens palette with slash and closes on Escape without applying a setting', () => {
  const selections = [];
  const { app, palette } = createPaletteApp((value) => selections.push(value));

  app.press('/');
  assert.equal(palette.isOpen, true);
  app.press('escape');

  assert.equal(palette.isOpen, false);
  assert.deepEqual(selections, []);
  assert.doesNotMatch(app.screen().join('\n'), /SETTINGS/);
});

test('offers a censorship toggle without exposing mapping edits', () => {
  const selections = [];
  const { app, palette, settings } = createPaletteApp((value) => {
    selections.push(value);
    settings.useCensoredWordList = !settings.useCensoredWordList;
    return { saved: true };
  });

  app.press('ctrl+p');
  app.type('censored');
  assert.match(app.screen().join('\n'), /Censored words: On/);
  assert.doesNotMatch(app.screen().join('\n'), /Edit mapping|Add word/i);

  app.press('right');
  assert.equal(settings.useCensoredWordList, false);
  assert.match(app.screen().join('\n'), /Censored words: Off/);
  app.press('left');
  assert.equal(settings.useCensoredWordList, true);
  app.press('enter');

  assert.deepEqual(selections, ['toggle-censorship', 'toggle-censorship', 'toggle-censorship']);
  assert.equal(settings.useCensoredWordList, false);
  assert.equal(palette.isOpen, true);
});

test('shows playlist action as faded and does not run it yet', () => {
  const selections = [];
  const { app, palette } = createPaletteApp((value) => selections.push(value));

  app.press('ctrl+p');
  app.type('playlist');
  const item = app.find('Send to playlist');
  assert.ok(item);
  assert.equal(app.cell(item.x, item.y).dim, true);
  assert.match(app.screen().join('\n'), /coming soon/);
  app.press('enter');

  assert.deepEqual(selections, []);
  assert.equal(palette.isOpen, true);
});
