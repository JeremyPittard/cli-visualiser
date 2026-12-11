export const SOUND_THRESHOLD = 0.015;
export const BAR_COLUMN_WIDTH = 3;

const LOADING_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export function renderLoadingAnimation(now, frameDurationMs = 100) {
  return LOADING_FRAMES[Math.floor(now / frameDurationMs) % LOADING_FRAMES.length];
}

export function getMeterState(levels) {
  if (!Array.isArray(levels) || levels.length === 0) {
    return { detected: false, bars: [] };
  }

  const bars = levels.map((level) => Math.max(0, Math.min(1, Number(level) || 0)));
  const detected = bars.some((level) => level >= SOUND_THRESHOLD);
  return detected ? { detected, bars } : { detected: false, bars: [] };
}

export function getVuMeterState(levels, floorDb = -36) {
  const meter = getMeterState(levels);
  if (!meter.detected) {
    return { detected: false, level: 0, decibels: floorDb, normalized: 0 };
  }

  const level = Math.sqrt(meter.bars.reduce((sum, value) => sum + value ** 2, 0) / meter.bars.length);
  const decibels = Math.max(floorDb, 20 * Math.log10(level));
  return {
    detected: true,
    level,
    decibels,
    normalized: Math.max(0, Math.min(1, (decibels - floorDb) / -floorDb)),
  };
}

export function smoothLevels(previous, target, attack = 0.55, release = 0.18) {
  return target.map((value, index) => {
    const prior = previous[index] ?? 0;
    const rate = value > prior ? attack : release;
    return prior + (value - prior) * rate;
  });
}

export function updatePeakHold(previous, levels, now, holdMs = 400, decayPerSecond = 0.8) {
  return levels.map((level, index) => {
    const oldPeak = previous[index] ?? { level: 0, heldUntil: now, updatedAt: now };
    if (level >= oldPeak.level) {
      return { level, heldUntil: now + holdMs, updatedAt: now };
    }

    const elapsed = Math.max(0, now - oldPeak.updatedAt);
    const nextLevel = now < oldPeak.heldUntil
      ? oldPeak.level
      : Math.max(level, oldPeak.level - (decayPerSecond * elapsed) / 1000);
    return { level: nextLevel, heldUntil: oldPeak.heldUntil, updatedAt: now };
  });
}

export function renderBars(levels, height, peaks = []) {
  const safeHeight = Math.max(1, Math.floor(height));
  const heights = levels.map((level) => Math.round(Math.max(0, Math.min(1, level)) * safeHeight));
  const peakHeights = levels.map((_, index) => Math.round(Math.max(0, Math.min(1, peaks[index]?.level ?? 0)) * safeHeight));
  const rows = [];
  for (let row = 0; row < safeHeight; row++) {
    const threshold = safeHeight - row;
    rows.push(heights.map((barHeight, index) => {
      if (peakHeights[index] === threshold && threshold > 0) {
        return '▰▰';
      }
      return barHeight >= threshold ? '▄▄' : '  ';
    }).join(' '));
  }
  return rows.join('\n');
}
