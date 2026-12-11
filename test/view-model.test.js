import test from 'node:test';
import assert from 'node:assert/strict';
import { getMeterState, getVuMeterState, renderBars, renderLoadingAnimation, smoothLevels, updatePeakHold } from '../src/view-model.js';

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

test('computes a clamped RMS VU level in decibels', () => {
  assert.deepEqual(getVuMeterState([0, 0]), {
    detected: false,
    level: 0,
    decibels: -36,
    normalized: 0,
  });

  const meter = getVuMeterState([0.5, 0.5]);
  assert.equal(meter.detected, true);
  assert.equal(meter.level, 0.5);
  assert.equal(meter.decibels, 20 * Math.log10(0.5));
  assert.ok(meter.normalized > 0 && meter.normalized < 1);
  assert.equal(getVuMeterState([1, 1]).normalized, 1);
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

test('renders held peaks as distinct markers for the TUI view to color', () => {
  const output = renderBars([0.2], 3, [{ level: 1 }]);
  assert.ok(output.includes('▰▰'));
  assert.ok(!output.includes('{red-fg}'));
});

test('renders growing bars as separated vertical segments', () => {
  assert.equal(renderBars([0, 0.5, 1], 3), '      ▄▄\n   ▄▄ ▄▄\n   ▄▄ ▄▄');
});
