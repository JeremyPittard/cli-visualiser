import test from 'node:test';
import assert from 'node:assert/strict';
import * as viewModel from '../src/view-model.js';
const { createPlaybackPositionEstimator, getMeterState, levelToDb, renderLoadingAnimation, smoothLevels, updatePeakHold } = viewModel;

test('advances stale SMTC playback positions, freezes on pause, and resyncs on seeks', () => {
  const estimate = createPlaybackPositionEstimator();
  const track = { app: 'player.exe', title: 'Song', artist: 'Artist', album: 'Album', duration: 100, position: 12, playback: 'PLAYING' };

  assert.equal(estimate(track, 1_000).position, 12);
  assert.equal(estimate(track, 2_000).position, 13);
  assert.equal(estimate(track, 3_000).position, 14);
  assert.equal(estimate({ ...track, playback: 'PAUSED' }, 3_000).position, 14);
  assert.equal(estimate({ ...track, playback: 'PAUSED' }, 4_000).position, 14);
  assert.equal(estimate(track, 5_000).position, 14);
  assert.equal(estimate(track, 6_000).position, 15);
  assert.equal(estimate({ ...track, position: 40 }, 7_000).position, 40);
  assert.equal(estimate({ ...track, position: 99 }, 8_000).position, 99);
  assert.equal(estimate({ ...track, position: 99 }, 10_000).position, 100);
  assert.equal(estimate({ ...track, position: null }, 11_000).position, null);
});

test('shows no-sound state when input is absent or below threshold', () => {
  assert.deepEqual(getMeterState(null), { detected: false, bars: [] });
  assert.deepEqual(getMeterState([0, 0.001]), { detected: false, bars: [] });
});

test('keeps meter active for detected band levels', () => {
  assert.deepEqual(getMeterState([0.1, 0.5]), {
    detected: true,
    bars: [0.1, 0.5],
  });

  test('cycles through loading animation frames', () => {
    assert.equal(renderLoadingAnimation(0), '⠋');
    assert.notEqual(renderLoadingAnimation(100), renderLoadingAnimation(0));
    assert.equal(renderLoadingAnimation(1000), renderLoadingAnimation(0));
  });
});

test('does not expose VU-only meter calculations', () => {
  assert.equal('getVuMeterState' in viewModel, false);
});

test('smooths rising and falling levels instead of snapping', () => {
  const rising = smoothLevels([0], [1]);
  const falling = smoothLevels([1], [0]);
  assert.ok(rising[0] > 0 && rising[0] < 1);
  assert.ok(falling[0] > 0 && falling[0] < 1);
  assert.ok(falling[0] > rising[0]);
});

test('holds peaks briefly, then lets them fall', () => {
  const peak = updatePeakHold([], [0.8], 0);
  const held = updatePeakHold(peak, [0.2], 300);
  const falling = updatePeakHold(held, [0.2], 900);

  assert.equal(held[0].level, 0.8);
  assert.ok(falling[0].level < held[0].level);
  assert.ok(falling[0].level > 0.2);
});

test('maps normalized levels onto the analyzer dBFS scale', () => {
  assert.equal(levelToDb(0), -Infinity);
  assert.equal(levelToDb(1), -18);
  assert.equal(levelToDb(0.5), -42);
});
