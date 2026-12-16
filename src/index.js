import { matchesShortcut, runApp } from "tui";
import { applyPaletteSelection, settingsStore } from "./settings.js";
import { startSystemAudio } from "./audio.js";
import {
  SOUND_THRESHOLD,
  createPlaybackPositionEstimator,
  smoothLevels,
  updatePeakHold,
} from "./view-model.js";
import { readNowPlaying, sendMediaControl } from "./windows-media.js";
import { drawApp } from "./ui/view.js";
import { createSettingsPalette } from "./ui/settings-palette.js";

const TRACK_INFO_FIELDS = [
  "title",
  "artist",
  "album",
  "playback",
  "genre",
  "position",
  "duration",
  "trackNumber",
  "albumTrackCount",
  "app",
];

const estimatePlaybackPosition = createPlaybackPositionEstimator();
const SPECTRUM_HISTORY_INTERVAL_MS = 512;
const SPECTRUM_HISTORY_LIMIT = 28;
const spectrumHistory = [];
const SILENT_OSCILLOSCOPE_SAMPLES = new Float32Array(2048);
let lastSpectrumSampleAt = -Infinity;
const demo = process.argv.includes("--demo");
const state = {
  demo,
  trackText: "",
  trackInfo: null,
  controlsText: null,
  levels: Array(24).fill(0),
  peaks: [],
  captureError: null,
};

let latestFrame = null;
let displayedBands = Array(24).fill(0);
let peakBands = [];
let stopCapture = () => {};
let nowPlayingTimer;
let app;
let stopped = false;

const settingsPalette = createSettingsPalette((selection) => {
  const result = applyPaletteSelection(selection);
  state.controlsText = result.saved
    ? null
    : "Preferences not saved • current change is session-only";
  app?.redraw();
});
if (settingsStore.loadError) {
  state.controlsText = "Settings unreadable • using defaults";
}

function cleanup() {
  if (stopped) return;
  stopped = true;
  clearInterval(nowPlayingTimer);
  try {
    stopCapture();
  } catch {}
}

function shutdown() {
  cleanup();
  app?.stop();
}

function runMediaControl(action) {
  if (demo) return;
  sendMediaControl(action).catch((error) => {
    const detail = error instanceof Error ? error.message : String(error);
    state.controlsText = `Media control failed: ${detail.slice(0, 88)}`;
    app?.redraw();
  });
}

function hasTrackInfoChanged(current, previous) {
  if (current === previous) return false;
  if (!current || !previous) return true;
  return TRACK_INFO_FIELDS.some((field) => current[field] !== previous[field]);
}

function refreshNowPlaying() {
  if (demo) return;
  let currentTrack = null;
  let trackText;
  try {
    currentTrack = estimatePlaybackPosition(readNowPlaying(), Date.now());
    trackText = currentTrack ? "" : "No Windows media session";
  } catch {
    estimatePlaybackPosition(null, Date.now());
    trackText = "Windows Now Playing unavailable";
  }
  if (
    trackText !== state.trackText ||
    hasTrackInfoChanged(currentTrack, state.trackInfo)
  ) {
    state.trackText = trackText;
    state.trackInfo = currentTrack;
    app?.redraw();
  }
}

function demoLevels(frame) {
  const elapsedFrames = frame.time / 33;
  return Array.from({ length: 24 }, (_, index) => {
    const envelope = Math.max(
      0,
      Math.sin(index * 0.21 + elapsedFrames * 0.045),
    );
    const ripple = 0.65 + 0.35 * Math.sin(index * 0.61 - elapsedFrames * 0.08);
    return Math.min(1, envelope * ripple);
  });
}

function demoOscilloscopeSamples(frame) {
  const phase = frame.time / 1000;
  return Array.from({ length: 512 }, (_, index) => {
    const angle = (index / 512) * Math.PI * 2;
    const envelope = 0.35 + 0.65 * Math.max(0, Math.sin(angle * 0.4 + phase));
    return Math.sin(angle * 8 + phase * 12) * envelope;
  });
}

function view(frame) {
  const now = Date.now();
  const fresh = latestFrame && now - latestFrame.at < 300;
  const targetBands = demo
    ? demoLevels(frame)
    : fresh && latestFrame.rms > 0.005
      ? latestFrame.bands
      : Array(24).fill(0);

  displayedBands = smoothLevels(displayedBands, targetBands);
  peakBands = updatePeakHold(peakBands, displayedBands, now);
  state.signalDetected = displayedBands.some(
    (level) => level >= SOUND_THRESHOLD,
  );
  state.levels = displayedBands;
  state.peaks = peakBands;
  state.oscilloscopeSamples = demo
    ? demoOscilloscopeSamples(frame)
    : fresh
      ? latestFrame.oscilloscopeSamples
      : SILENT_OSCILLOSCOPE_SAMPLES;
  if (now - lastSpectrumSampleAt >= SPECTRUM_HISTORY_INTERVAL_MS) {
    spectrumHistory.push([...displayedBands]);
    if (spectrumHistory.length > SPECTRUM_HISTORY_LIMIT)
      spectrumHistory.shift();
    lastSpectrumSampleAt = now;
  }
  state.spectrumHistory = spectrumHistory;
  state.spectrumHistoryPhase = Math.min(
    1,
    (now - lastSpectrumSampleAt) / SPECTRUM_HISTORY_INTERVAL_MS,
  );
  drawApp(frame, state);
  settingsPalette.draw(frame);
}

function keys(key) {
  if (settingsPalette.handleShortcut(key)) {
    app?.redraw();
    return true;
  }
  if (
    matchesShortcut(key, "q") ||
    matchesShortcut(key, "escape") ||
    matchesShortcut(key, "ctrl+c")
  ) {
    shutdown();
    return true;
  }
  if (matchesShortcut(key, "space")) {
    runMediaControl("playPause");
    return true;
  }
  if (matchesShortcut(key, "n")) {
    runMediaControl("next");
    return true;
  }
  if (matchesShortcut(key, "b")) {
    runMediaControl("previous");
    return true;
  }
  return false;
}

if (demo) {
  state.trackText = "Synthetic demo audio\nDemo artist\nDemo album";
} else {
  stopCapture = startSystemAudio(
    (frame) => {
      latestFrame = { ...frame, at: Date.now() };
      state.captureError = null;
    },
    (error) => {
      state.captureError = error.message;
      app?.redraw();
    },
  );
  refreshNowPlaying();
  nowPlayingTimer = setInterval(refreshNowPlaying, 1000);
}

app = runApp({
  colors: "truecolor",
  fps: 30,
  view,
  keys,
  onSignal: cleanup,
});
