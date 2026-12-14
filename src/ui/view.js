import { drawShader, rgb, split, text, widthOf } from 'tui';
import {
  getMeterState,
  LEVEL_FLOOR_DB,
  LEVEL_RANGE_DB,
  levelToDb,
  PEAK_HOLD_MS,
  renderLoadingAnimation,
  SOUND_THRESHOLD,
} from '../view-model.js';
import { theme } from './theme.js';
import { config } from '../config.js';
import { replaceWords, replaceWordsWithSegments } from './word-replacements.js';

const PEAK_BANDS = ['LOW', 'LOW-MID', 'MID', 'HIGH-MID', 'HIGH'];
const METER_FILL = '▉';
const PROGRESS_FILL = '▉';
const METER_EMPTY = ' ';
const PEAK_MARKER = '│';
const READOUT_WIDTH = 22;
const METER_PANEL_ROWS = 12;
const TRACK_PANEL_ROWS = 9;
const CONTROLS_ROWS = 3;
const METER_GAP_ROWS = 1;

function inset(rect, columns, rows = 0) {
  return {
    x: rect.x + columns,
    y: rect.y + rows,
    columns: Math.max(0, rect.columns - columns * 2),
    rows: Math.max(0, rect.rows - rows * 2),
  };
}

function display(value) {
  return config.useCensoredWordList ? replaceWords(String(value)) : String(value);
}

function drawDisplayText(frame, rect, x, y, value, style = theme.colors.track) {
  const segments = config.useCensoredWordList
    ? replaceWordsWithSegments(String(value))
    : [{ text: String(value), replaced: false }];
  let column = x;

  for (const segment of segments) {
    text(frame, column, y, segment.text, {
      fg: segment.replaced ? theme.colors.censoredWord : style,
    }, rect);
    column += widthOf(segment.text);
  }
}

function centeredText(frame, rect, value, style) {
  const lines = String(value).split('\n');
  const firstY = rect.y + Math.max(0, Math.floor((rect.rows - lines.length) / 2));

  lines.forEach((line, index) => {
    const x = rect.x + Math.max(0, Math.floor((rect.columns - widthOf(line)) / 2));
    text(frame, x, firstY + index, line, style, rect);
  });
}

function formatClock(date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

function formatDuration(seconds) {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(wholeSeconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(wholeSeconds % 60).padStart(2, '0')}`;
}

function joinFitting(items, width) {
  const kept = [...items];
  const join = () => kept.map((item) => item.text).join(' ');
  while (kept.length > 1 && widthOf(join()) > width) {
    let drop = 0;
    kept.forEach((item, index) => {
      if (item.priority < kept[drop].priority) drop = index;
    });
    kept.splice(drop, 1);
  }
  return join();
}

function formatDb(decibels) {
  return Number.isFinite(decibels) ? decibels.toFixed(1) : '-inf';
}

function normalizeLevel(value) {
  const level = Number(value);
  return Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
}

function aggregateBands(levels, peaks) {
  return PEAK_BANDS.map((label, group) => {
    const start = Math.floor((group * levels.length) / PEAK_BANDS.length);
    const end = Math.floor(((group + 1) * levels.length) / PEAK_BANDS.length);
    let level = 0;
    let peak = 0;

    for (let index = start; index < end; index++) {
      level = Math.max(level, normalizeLevel(levels[index]));
      peak = Math.max(peak, normalizeLevel(peaks[index]?.level));
    }

    return { label, level, peak: Math.max(level, peak) };
  });
}

function drawPanel(frame, rect, title) {
  const border = { fg: theme.colors.panelBorder };
  const horizontal = '─'.repeat(Math.max(0, rect.columns - 2));
  text(frame, rect.x, rect.y, `┌${horizontal}┐`, border, rect);
  text(frame, rect.x, rect.y + rect.rows - 1, `└${horizontal}┘`, border, rect);
  for (let row = rect.y + 1; row < rect.y + rect.rows - 1; row++) {
    text(frame, rect.x, row, '│', border, rect);
    text(frame, rect.x + rect.columns - 1, row, '│', border, rect);
  }
  text(frame, rect.x + 2, rect.y, ` ${title} `, { fg: theme.colors.panelTitle }, rect);

  return inset(rect, 1, 1);
}

function drawRule(frame, rect, y, title = null) {
  text(frame, rect.x, y, '─'.repeat(rect.columns), { fg: theme.colors.panelBorder }, rect);
  if (title) text(frame, rect.x + 2, y, ` ${title} `, { fg: theme.colors.panelTitle }, rect);
}

function trackSummary(state) {
  const info = state.trackInfo;
  if (info) return `${info.title} - ${info.artist}`;
  return String(state.trackText || 'Looking for Windows Now Playing…').split('\n')[0];
}

function drawHeader(frame, rect, state, trackPanelVisible) {
  const summary = trackPanelVisible ? null : trackSummary(state);
  const track = trackPanelVisible
    ? `[track: ${state.demo ? 'DEMO' : 'NOW PLAYING'}]`
    : `[track: ${display(summary)}]`;
  const header = joinFitting([
    { text: '[tidal-spectrum]', priority: 5 },
    { text: '[layout: peak-archive]', priority: 2 },
    { text: track, priority: 4 },
    { text: `[${frame.rect.columns}x${frame.rect.rows}]`, priority: 1 },
    { text: `[${formatClock()}]`, priority: 3 },
  ], rect.columns);
  const trackStart = header.indexOf(track);

  if (summary !== null && trackStart >= 0) {
    const prefix = header.slice(0, trackStart + '[track: '.length);
    const suffix = header.slice(trackStart + track.length);
    text(frame, rect.x, rect.y, prefix, { fg: theme.colors.heading }, rect);
    const summaryX = rect.x + widthOf(prefix);
    drawDisplayText(frame, rect, summaryX, rect.y, summary, theme.colors.heading);
    text(frame, summaryX + widthOf(display(summary)), rect.y, `]${suffix}`, { fg: theme.colors.heading }, rect);
  } else {
    text(frame, rect.x, rect.y, header, { fg: theme.colors.heading }, rect);
  }
}

function drawDbScale(frame, rect, y, barX, barWidth) {
  const marks = [];
  for (let db = LEVEL_FLOOR_DB; db <= LEVEL_FLOOR_DB + LEVEL_RANGE_DB; db += 6) marks.push(db);
  const every = (barWidth - 1) / (marks.length - 1) >= 5 ? 1 : 2;
  const visible = marks.filter((_, index) => index % every === 0);

  visible.forEach((db, index) => {
    const label = String(db);
    const fraction = visible.length === 1 ? 0 : index / (visible.length - 1);
    const x = barX + Math.round(fraction * Math.max(0, barWidth - widthOf(label)));
    text(frame, x, y, label, { fg: theme.colors.axis }, rect);
  });
  if (rect.x + rect.columns - (barX + barWidth) >= 3) {
    text(frame, barX + barWidth + 1, y, 'dB', { fg: theme.colors.axis }, rect);
  }
}

function meterCellColor(position) {
  if (position < 0.35) return theme.colors.meterLow;
  if (position < 0.9) return theme.colors.meter;
  return theme.colors.warning;
}

function drawPeakMeter(frame, rect, state, framed) {
  const content = framed ? drawPanel(frame, rect, 'SPECTRAL PEAK METER (dBFS)') : rect;
  if (state.captureError) {
    centeredText(frame, content, `Audio capture unavailable\n${state.captureError}`, { fg: theme.colors.error });
    return;
  }

  const levels = Array.isArray(state.levels) ? state.levels : [];
  const peaks = Array.isArray(state.peaks) ? state.peaks : [];
  const groups = aggregateBands(levels, peaks);
  const gapRows = content.rows >= 10 ? METER_GAP_ROWS : 0;
  const bandStackRows = groups.length + (groups.length - 1) * gapRows;
  const showTopScale = content.rows >= bandStackRows + 1;
  const showBottomScale = content.rows >= bandStackRows + 2;
  const showSummary = content.rows >= bandStackRows + 3;
  const scaleRows = Number(showTopScale) + Number(showBottomScale);
  const summaryRows = Number(showSummary);
  const availableBarRows = content.rows - scaleRows - summaryRows;
  const barRows = Math.min(groups.length, Math.floor((availableBarRows + gapRows) / (gapRows + 1)));
  const loudestCurrent = Math.max(0, ...groups.map((group) => group.level));
  const showReadout = content.columns >= 64;
  const barX = content.x + 1;
  const barWidth = Math.max(0, content.columns - 2 - (showReadout ? READOUT_WIDTH + 2 : 0));
  if (barRows < 1 || barWidth < 4) return;

  const firstBarY = content.y + Number(showTopScale);
  if (showTopScale) drawDbScale(frame, content, content.y, barX, barWidth);

  groups.slice(0, barRows).forEach((group, index) => {
    const y = firstBarY + index * (gapRows + 1);
    const fillWidth = Math.round(group.level * barWidth);
    const peakColumn = group.peak > 0
      ? Math.min(barWidth - 1, Math.round(group.peak * (barWidth - 1)))
      : -1;

    for (let column = 0; column < barWidth; column++) {
      const filled = column < fillWidth;
      const marker = column === peakColumn;
      const glyph = marker ? PEAK_MARKER : filled ? METER_FILL : METER_EMPTY;
      const fg = marker
        ? theme.colors.peakMarker
        : filled
          ? meterCellColor(column / barWidth)
          : theme.colors.meterEmpty;
      text(frame, barX + column, y, glyph, { fg }, content);
    }

    if (showReadout && index === 0) {
      const readout = `[ ${formatDb(levelToDb(loudestCurrent))} dBFS ]`;
      text(frame, barX + barWidth + 2, y, readout, { fg: theme.colors.bandLabel }, content);
    }
  });

  if (showBottomScale) drawDbScale(frame, content, firstBarY + barRows * (gapRows + 1) - gapRows, barX, barWidth);
  if (showSummary) {
    const loudest = Math.max(0, ...groups.map((group) => group.peak));
    const summary = joinFitting([
      { text: `[Peak band: ${formatDb(levelToDb(loudest))} dBFS]`, priority: 4 },
      { text: `[Bands: ${levels.length} • 40 Hz–16 kHz]`, priority: 2 },
      { text: '[Stereo-aware analysis]', priority: 3 },
      { text: `[Peak hold: ${PEAK_HOLD_MS} ms]`, priority: 1 },
    ], content.columns - 2);
    text(frame, barX, content.y + content.rows - 1, summary, { fg: theme.colors.label }, content);
  }
}

function trackFields(state) {
  const info = state.trackInfo;
  if (!info) {
    const lines = String(state.trackText || 'Looking for Windows Now Playing…').split('\n').filter(Boolean);
    if (lines.length < 2) return [['Status', lines[0] ?? '']];
    return [['Title', lines[0]], ['Artist', lines[1]], ['Album', lines[2] ?? '']];
  }

  const fields = [
    ['Title', info.title],
    ['Artist', info.artist],
    ['Album', info.album],
  ];
  if (Number.isFinite(info.position) && Number.isFinite(info.duration) && info.duration > 0) {
    fields.push(['Duration', { position: Math.min(info.position, info.duration), duration: info.duration }]);
  }
  if (info.genre) fields.push(['Genre', info.genre]);
  if (info.app) fields.push(['Player', info.app]);
  if (info.trackNumber) {
    const number = String(info.trackNumber).padStart(2, '0');
    fields.push(['Metadata', info.albumTrackCount ? `Track #${number} of ${info.albumTrackCount}` : `Track #${number}`]);
  }
  return fields;
}

function drawDuration(frame, rect, x, y, { position, duration }) {
  const progress = position / duration;
  const times = `${formatDuration(position)} / ${formatDuration(duration)}`;
  text(frame, x, y, times, { fg: theme.colors.track }, rect);

  const percent = `${(progress * 100).toFixed(1)}%`;
  const barWidth = Math.min(52, rect.x + rect.columns - (x + times.length + 4) - (percent.length + 3));
  if (barWidth < 8) return;

  const barX = x + times.length + 3;
  const filled = Math.round(progress * barWidth);
  text(frame, barX - 1, y, '[', { fg: theme.colors.label }, rect);
  for (let column = 0; column < barWidth; column++) {
    const done = column < filled;
    text(frame, barX + column, y, done ? PROGRESS_FILL : METER_EMPTY, {
      fg: done ? theme.colors.meter : theme.colors.meterEmpty,
    }, rect);
  }
  text(frame, barX + barWidth, y, `] ${percent}`, { fg: theme.colors.label }, rect);
}

function drawTrackPanel(frame, rect, state) {
  const content = drawPanel(frame, rect, 'TRACK INFORMATION');
  const fields = trackFields(state);
  const x = content.x + 1;
  if (content.rows <= 2) {
    const title = fields.find(([label]) => label === 'Title')?.[1] ?? '';
    const artist = fields.find(([label]) => label === 'Artist')?.[1] ?? '';
    const album = fields.find(([label]) => label === 'Album')?.[1] ?? '';
    const duration = fields.find(([label]) => label === 'Duration')?.[1];
    drawDisplayText(frame, content, x, content.y, `Title: ${title}  •  Artist: ${artist}`);
    if (duration && content.rows > 1) {
      text(frame, x, content.y + 1, 'Duration:', { fg: theme.colors.label }, content);
      drawDuration(frame, content, x + 10, content.y + 1, duration);
    } else if (content.rows > 1) {
      drawDisplayText(frame, content, x, content.y + 1, `Album: ${album}`);
    }
    return;
  }

  fields.slice(0, content.rows).forEach(([label, value], index) => {
    const y = content.y + index;
    text(frame, x, y, `${label}:`, { fg: theme.colors.label }, content);
    if (typeof value === 'string') drawDisplayText(frame, content, x + 10, y, value);
    else drawDuration(frame, content, x + 10, y, value);
  });
}

function themeRgb(color) {
  const value = Number.parseInt(color.slice(1), 16);
  return rgb(((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255);
}

function drawSpectrumShader(frame, rect, levels) {
  const pixelHeight = rect.rows * 2;
  const baseline = pixelHeight - 1;
  const amplitude = Math.max(1, pixelHeight - 2);
  const curve = Array.from({ length: rect.columns }, (_, x) => {
    const position = rect.columns === 1 ? 0 : (x / (rect.columns - 1)) * (levels.length - 1);
    const lower = Math.floor(position);
    const upper = Math.min(levels.length - 1, lower + 1);
    const mix = position - lower;
    const level = normalizeLevel(levels[lower]) * (1 - mix) + normalizeLevel(levels[upper]) * mix;
    return Math.round(baseline - level * amplitude);
  });
  const line = themeRgb(theme.colors.spectrum);
  const background = themeRgb(theme.colors.spectrumBackground);

  drawShader(frame, rect, (x, y) => {
    const lineTop = Math.max(0, Math.min(pixelHeight - 2, Math.round(curve[x] - 0.5)));
    return y === lineTop || y === lineTop + 1 ? line : background;
  });
}

export function drawSpectrumAnalyzer(frame, rect, state) {
  if (state.captureError) {
    centeredText(frame, rect, `Audio capture unavailable\n${state.captureError}`, { fg: theme.colors.error });
    return;
  }

  const levels = Array.isArray(state.levels) ? state.levels : [];
  const peaks = Array.isArray(state.peaks) ? state.peaks : [];
  const peakDetected = peaks.some((peak) => peak.level >= SOUND_THRESHOLD);
  const detected = state.signalDetected ?? getMeterState(levels).detected;
  if (!detected && !peakDetected) {
    centeredText(frame, rect, renderLoadingAnimation(frame.time), { fg: theme.colors.spectrum });
    return;
  }
  if (levels.length === 0 || rect.columns < 1 || rect.rows < 1) return;

  drawSpectrumShader(frame, rect, levels);
}

function drawSpectrumPanel(frame, rect, state) {
  const content = drawPanel(frame, rect, 'SPECTRUM ANALYZER (40 Hz - 16 kHz)');
  drawSpectrumAnalyzer(frame, content, state);
}

function drawControls(frame, rect, state) {
  const keys = state.controlsText || (state.demo
    ? 'DEMO • SYNTHETIC AUDIO • [Q] Quit'
    : '[SPACE] Play/Pause   [N] Next   [B] Previous   [Q] Quit');

  if (rect.rows === 1) {
    text(frame, rect.x + 1, rect.y, keys, { fg: theme.colors.controls }, rect);
    return;
  }

  drawRule(frame, rect, rect.y, 'CONTROLS');
  text(frame, rect.x + 1, rect.y + 1, keys, { fg: theme.colors.controls }, rect);
  if (rect.rows >= 3) {
    const playback = state.trackInfo?.playback;
    const status = [
      playback ? `${playback[0]}${playback.slice(1).toLowerCase()}` : null,
      'Capture: system loopback',
      `Peak hold: ${PEAK_HOLD_MS} ms`,
    ].filter(Boolean).join(' • ');
    text(frame, rect.x + 1, rect.y + 2, status, { fg: theme.colors.status }, rect);
  }
}

function drawPeakArchiveLayout(frame, state) {
  const rows = frame.rect.rows;

  if (rows < 14) {
    const [header, meter, controls] = split(frame.rect, 'rows', [1, -1, 1]);
    drawHeader(frame, header, state, false);
    drawPeakMeter(frame, meter, state, false);
    drawControls(frame, controls, state);
    return;
  }

  let heights;
  if (rows >= 34) heights = [2, 14, TRACK_PANEL_ROWS, -1, CONTROLS_ROWS];
  else if (rows >= 30) heights = [2, METER_PANEL_ROWS, TRACK_PANEL_ROWS, -1, CONTROLS_ROWS];
  else if (rows >= 24) heights = [2, 8, 6, -1, 2];
  else if (rows >= 20) heights = [1, 8, 4, -1, 2];
  else heights = [1, 7, 4, -1, 1];

  const [header, meter, track, spectrum, controls] = split(frame.rect, 'rows', heights);
  drawHeader(frame, header, state, true);
  if (header.rows > 1) drawRule(frame, header, header.y + 1);
  drawPeakMeter(frame, meter, state, true);
  if (track.rows > 0) drawTrackPanel(frame, track, state);
  if (spectrum.rows >= 4) drawSpectrumPanel(frame, spectrum, state);
  else if (spectrum.rows > 0) drawSpectrumAnalyzer(frame, spectrum, state);
  drawControls(frame, controls, state);
}

const APP_LAYOUTS = {
  'peak-archive': drawPeakArchiveLayout,
};

export { drawPeakArchiveLayout };

export function drawApp(frame, state) {
  APP_LAYOUTS[config.layout](frame, state);
}
