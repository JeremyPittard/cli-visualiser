import { matchesShortcut, runApp } from 'tui';
import { startSystemAudio } from './audio.js';
import {
  BAR_COLUMN_WIDTH,
  SOUND_THRESHOLD,
  smoothLevels,
  updatePeakHold,
} from './view-model.js';
import { readNowPlaying, sendMediaControl } from './windows-media.js';
import { drawApp } from './ui/view.js';

const demo = process.argv.includes('--demo');
const state = {
  demo,
  trackText: '',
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
  sendMediaControl(action).catch(() => {
    state.controlsText = 'Media control failed • Space play/pause • N next • B previous • Q quit';
    app?.redraw();
  });
}

function refreshNowPlaying() {
  if (demo) return;
  let trackText;
  try {
    const currentTrack = readNowPlaying();
    trackText = currentTrack
      ? `${currentTrack.title}${currentTrack.trackNumber
        ? ` • Track ${currentTrack.trackNumber}${currentTrack.albumTrackCount ? ` of ${currentTrack.albumTrackCount}` : ''}`
        : ''}\n${currentTrack.artist}\n${currentTrack.album}`
      : 'No Windows media session';
  } catch {
    trackText = 'Windows Now Playing unavailable';
  }
  if (trackText !== state.trackText) {
    state.trackText = trackText;
    app?.redraw();
  }
}

function demoLevels(frame) {
  const maxBands = Math.max(1, Math.min(48, Math.floor((frame.rect.columns + 1) / BAR_COLUMN_WIDTH)));
  const elapsedFrames = frame.time / 33;
  return Array.from({ length: maxBands }, (_, index) => {
    const envelope = Math.max(0, Math.sin(index * 0.21 + elapsedFrames * 0.045));
    const ripple = 0.65 + 0.35 * Math.sin(index * 0.61 - elapsedFrames * 0.08);
    return Math.min(1, envelope * ripple);
  });
}

function view(frame) {
  const fresh = latestFrame && Date.now() - latestFrame.at < 300;
  const targetBands = demo
    ? demoLevels(frame)
    : fresh && latestFrame.rms > 0.005
      ? latestFrame.bands
      : Array(24).fill(0);

  displayedBands = smoothLevels(displayedBands, targetBands);
  peakBands = updatePeakHold(peakBands, displayedBands, Date.now());
  state.signalDetected = displayedBands.some((level) => level >= SOUND_THRESHOLD);
  state.levels = displayedBands;
  state.peaks = peakBands;
  drawApp(frame, state);
}

function keys(key) {
  if (
    matchesShortcut(key, 'q') ||
    matchesShortcut(key, 'escape') ||
    matchesShortcut(key, 'ctrl+c')
  ) {
    shutdown();
    return true;
  }
  if (matchesShortcut(key, 'space')) {
    runMediaControl('playPause');
    return true;
  }
  if (matchesShortcut(key, 'n')) {
    runMediaControl('next');
    return true;
  }
  if (matchesShortcut(key, 'b')) {
    runMediaControl('previous');
    return true;
  }
  return false;
}

if (demo) {
  state.trackText = 'Synthetic demo audio\nDemo artist\nDemo album';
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
  fps: 30,
  view,
  keys,
  onSignal: cleanup,
});
