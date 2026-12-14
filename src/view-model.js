export const SOUND_THRESHOLD = 0.015;
export const LEVEL_FLOOR_DB = -66;
export const LEVEL_RANGE_DB = 48;
export const PEAK_HOLD_MS = 400;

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

export function createPlaybackPositionEstimator() {
  let anchor = null;

  return (track, now) => {
    if (!track) {
      anchor = null;
      return null;
    }
    if (!Number.isFinite(track.position) || !Number.isFinite(track.duration) || track.duration <= 0) {
      anchor = null;
      return track;
    }

    const matchesTrack = anchor
      && anchor.title === track.title
      && anchor.artist === track.artist
      && anchor.album === track.album
      && anchor.app === track.app
      && anchor.duration === track.duration;
    if (!matchesTrack) {
      anchor = { ...track, reportedPosition: track.position, updatedAt: now };
    } else {
      const previousPosition = anchor.position
        + (anchor.playback === 'PLAYING' ? Math.max(0, now - anchor.updatedAt) / 1000 : 0);
      if (track.playback !== anchor.playback) {
        anchor = { ...track, position: previousPosition, reportedPosition: track.position, updatedAt: now };
      } else if (Math.abs(track.position - anchor.reportedPosition) >= 1) {
        anchor = { ...track, reportedPosition: track.position, updatedAt: now };
      }
    }

    const elapsed = anchor.playback === 'PLAYING' ? Math.max(0, now - anchor.updatedAt) / 1000 : 0;
    return { ...track, position: Math.min(track.duration, anchor.position + elapsed) };
  };
}

export function smoothLevels(previous, target, attack = 0.55, release = 0.18) {
  return target.map((value, index) => {
    const prior = previous[index] ?? 0;
    const rate = value > prior ? attack : release;
    return prior + (value - prior) * rate;
  });
}

export function updatePeakHold(previous, levels, now, holdMs = PEAK_HOLD_MS, decayPerSecond = 0.8) {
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

export function levelToDb(level) {
  return level > 0 ? LEVEL_FLOOR_DB + level * LEVEL_RANGE_DB : -Infinity;
}
