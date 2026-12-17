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
import { createTidalAuth } from "./tidal/auth.js";
import { createTidalEnvStore } from "./tidal/env-store.js";
import { createTidalOAuth } from "./tidal/oauth.js";
import { createTidalClientTokenProvider } from "./tidal/client-token.js";
import { createTidalPlaylistApi } from "./tidal/playlist-api.js";
import { createPlaylistFlow } from "./ui/playlist-flow.js";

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
const state = {
  trackText: "",
  trackInfo: null,
  controlsText: null,
  controlsTextUntil: null,
  sendConfirmationAt: null,
  sendConfirmationLabel: null,
  frameTime: 0,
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

function showControlsToast(message, durationMs = 3_500) {
  state.controlsText = message;
  state.controlsTextUntil = message ? state.frameTime + durationMs : null;
  app?.redraw();
}

const tidalEnvStore = createTidalEnvStore();
const tidalAuth = createTidalAuth({
  store: tidalEnvStore,
  oauth: createTidalOAuth(),
});
const tidalClientTokenProvider = createTidalClientTokenProvider({
  loadConfig: () => tidalEnvStore.loadConfig(),
});
const tidalPlaylistApi = createTidalPlaylistApi({
  getUserAccessToken: () => tidalAuth.getAccessToken(),
  getCatalogAccessToken: () => tidalClientTokenProvider.getToken(),
});
state.tidalStatus = tidalAuth.isConnected() ? "Connected" : "Not connected";

const playlistFlow = createPlaylistFlow({
  auth: tidalAuth,
  api: tidalPlaylistApi,
  settingsStore,
  onConnectionChange: (connected) => {
    state.tidalStatus = connected ? "Connected" : "Not connected";
    app?.redraw();
  },
  onStatus: (message) => showControlsToast(message),
  onSendComplete: ({ trackTitle, playlistName }) => {
    state.sendConfirmationAt = state.frameTime;
    state.sendConfirmationLabel = `✓ Sent ${trackTitle} to ${playlistName}`;
    app?.redraw();
  },
});

function handleSettingsSelection(selection) {
  if (selection === "send-to-playlist") {
    void playlistFlow.startSend(state.trackInfo, "menu");
    app?.redraw();
    return;
  }
  if (selection === "connected-services") {
    playlistFlow.openServices();
    app?.redraw();
    return;
  }

  const result = applyPaletteSelection(selection);
  showControlsToast(
    result.saved ? null : "Preferences not saved • current change is session-only",
  );
}

const settingsPalette = createSettingsPalette(
  handleSettingsSelection,
  undefined,
  () => state.tidalStatus === "Connected",
);
if (settingsStore.loadError) {
  showControlsToast("Settings unreadable • using defaults");
}

function cleanup() {
  if (stopped) return;
  stopped = true;
  void tidalAuth.cancelPending().catch(() => {});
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
  sendMediaControl(action).catch((error) => {
    const detail = error instanceof Error ? error.message : String(error);
    showControlsToast(`Media control failed: ${detail.slice(0, 88)}`);
  });
}

function hasTrackInfoChanged(current, previous) {
  if (current === previous) return false;
  if (!current || !previous) return true;
  return TRACK_INFO_FIELDS.some((field) => current[field] !== previous[field]);
}

function refreshNowPlaying() {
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

function view(frame) {
  state.frameTime = frame.time;
  const now = Date.now();
  const fresh = latestFrame && now - latestFrame.at < 300;
  const targetBands = fresh && latestFrame.rms > 0.005
    ? latestFrame.bands
    : Array(24).fill(0);

  displayedBands = smoothLevels(displayedBands, targetBands);
  peakBands = updatePeakHold(peakBands, displayedBands, now);
  state.signalDetected = displayedBands.some(
    (level) => level >= SOUND_THRESHOLD,
  );
  state.levels = displayedBands;
  state.peaks = peakBands;
  state.oscilloscopeSamples = fresh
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
  playlistFlow.draw(frame);
}

function keys(key) {
  if (!playlistFlow.isOpen && settingsPalette.handleShortcut(key)) {
    app?.redraw();
    return true;
  }
  if (playlistFlow.handleShortcut(key, state.trackInfo, settingsPalette.isOpen)) {
    app?.redraw();
    return true;
  }
  if (playlistFlow.isOpen) return false;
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

app = runApp({
  colors: "truecolor",
  fps: 30,
  view,
  keys,
  onSignal: cleanup,
});
