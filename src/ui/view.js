import { split, text, widthOf } from 'tui';
import { BAR_COLUMN_WIDTH, getMeterState, getVuMeterState, renderBars, renderLoadingAnimation, SOUND_THRESHOLD } from '../view-model.js';
import { theme } from './theme.js';
import { config } from '../config.js';
import { replaceWords } from './word-replacements.js';

function centeredText(frame, rect, value, style, vertical = 'center') {
  const lines = String(value).split('\n');
  const firstY = vertical === 'center'
    ? rect.y + Math.max(0, Math.floor((rect.rows - lines.length) / 2))
    : rect.y;

  lines.forEach((line, index) => {
    const x = rect.x + Math.max(0, Math.floor((rect.columns - widthOf(line)) / 2));
    text(frame, x, firstY + index, line, style, rect);
  });
}

function drawTrackDetails(frame, rect, value) {
  const lines = String(value).split('\n');
  const styles = [
    { fg: theme.colors.track, bold: true },
    { fg: theme.colors.track },
    { fg: theme.colors.track, dim: true },
  ];
  const firstY = rect.y + Math.max(0, Math.floor((rect.rows - lines.length) / 2));

  lines.forEach((line, index) => {
    text(frame, rect.x + 1, firstY + index, line, styles[index] ?? styles.at(-1), rect);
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

export function drawPeakMeter(frame, rect, state) {
  if (state.captureError) {
    centeredText(frame, rect, `Audio capture unavailable\n${state.captureError}`, { fg: theme.colors.error });
    return;
  }

  const levels = Array.isArray(state.levels) ? state.levels : [];
  const peaks = Array.isArray(state.peaks) ? state.peaks : [];
  const peakDetected = peaks.some((peak) => peak.level >= SOUND_THRESHOLD);
  const detected = state.signalDetected ?? getMeterState(levels).detected;
  if (!detected && !peakDetected) {
    centeredText(frame, rect, renderLoadingAnimation(frame.time), { fg: theme.colors.meter });
    return;
  }

  const count = Math.min(levels.length, Math.max(0, Math.floor((rect.columns + 1) / BAR_COLUMN_WIDTH)));
  const width = Math.max(0, count * BAR_COLUMN_WIDTH - 1);
  const firstX = rect.x + Math.max(0, Math.floor((rect.columns - width) / 2));
  const lines = renderBars(levels.slice(0, count), rect.rows, peaks.slice(0, count)).split('\n');
  lines.forEach((line, row) => {
    for (let index = 0; index < count; index++) {
      const glyph = line.slice(index * BAR_COLUMN_WIDTH, index * BAR_COLUMN_WIDTH + 2);
      if (glyph.trim()) {
        const segmentLevel = (rect.rows - row) / rect.rows;
        const fg = glyph === '▰▰'
          ? theme.colors.peak
          : segmentLevel >= 0.75
            ? theme.colors.vuWarning
            : theme.colors.meter;
        text(frame, firstX + index * BAR_COLUMN_WIDTH, rect.y + row, glyph, { fg }, rect);
      }
    }
  });
}

export function drawVuMeter(frame, rect, state) {
  if (state.captureError) {
    centeredText(frame, rect, `Audio capture unavailable\n${state.captureError}`, { fg: theme.colors.error });
    return;
  }

  const levels = Array.isArray(state.levels) ? state.levels : [];
  const meter = getVuMeterState(levels);
  const detected = state.signalDetected ?? meter.detected;
  const normalized = detected ? meter.normalized : 0;
  const decibels = detected ? meter.decibels : -36;
  const radiusY = Math.max(2, Math.min(rect.rows - 4, Math.floor((rect.columns - 8) / 4)));
  const radiusX = radiusY * 2;
  const centerX = rect.x + Math.floor(rect.columns / 2);
  const pivotY = rect.y + rect.rows - 2;
  const label = `VU  ${decibels.toFixed(0)} dB`;
  centeredText(frame, { ...rect, y: rect.y, rows: 1 }, label, { fg: theme.colors.controls });

  const pointOnArc = (position, extra = 0) => {
    const angle = Math.PI + position * Math.PI;
    return {
      x: centerX + Math.round(Math.cos(angle) * (radiusX + extra)),
      y: pivotY + Math.round(Math.sin(angle) * (radiusY + extra)),
      angle,
    };
  };

  for (let step = 0; step <= 18; step++) {
    const point = pointOnArc(step / 18);
    text(frame, point.x, point.y, '·', { fg: theme.colors.frequency, dim: true }, rect);
  }

  for (const tick of [
    { position: 0, label: '-36' },
    { position: 1 / 3, label: '-24' },
    { position: 2 / 3, label: '-12' },
    { position: 1, label: '0' },
  ]) {
    const point = pointOnArc(tick.position);
    const tickX = point.x + Math.round(Math.cos(point.angle) * 1.5);
    const tickY = point.y + Math.round(Math.sin(point.angle) * 1.5);
    const labelX = Math.max(rect.x, Math.min(rect.x + rect.columns - tick.label.length, tickX - Math.floor(tick.label.length / 2)));
    const labelY = Math.max(rect.y + 1, Math.min(pivotY - 1, tickY));
    text(frame, tickX, tickY, '┆', { fg: theme.colors.frequency, dim: true }, rect);
    text(frame, labelX, labelY, tick.label, { fg: theme.colors.frequency, dim: true }, rect);
  }

  const angle = Math.PI + normalized * Math.PI;
  const needleX = centerX + Math.round(Math.cos(angle) * radiusX * 0.84);
  const needleY = pivotY + Math.round(Math.sin(angle) * radiusY * 0.84);
  const deltaX = needleX - centerX;
  const deltaY = needleY - pivotY;
  const steps = Math.max(Math.abs(deltaX), Math.abs(deltaY) * 2);
  for (let step = 1; step < steps; step++) {
    const x = Math.round(centerX + (deltaX * step) / steps);
    const y = Math.round(pivotY + (deltaY * step) / steps);
    const glyph = Math.abs(deltaY) < 1 ? '─' : Math.abs(deltaX) < 1 ? '│' : deltaX * deltaY < 0 ? '╱' : '╲';
    text(frame, x, y, glyph, { fg: theme.colors.heading, bold: true }, rect);
  }
  text(frame, centerX, pivotY, '●', { fg: theme.colors.peak, bold: true }, rect);
}

export function drawEcgMeter(frame, rect, state) {
  if (state.captureError) {
    centeredText(frame, rect, `Audio capture unavailable\n${state.captureError}`, { fg: theme.colors.error });
    return;
  }

  const levels = Array.isArray(state.levels) ? state.levels : [];
  const width = Math.max(1, rect.columns - 2);
  const firstX = rect.x + Math.floor((rect.columns - width) / 2);
  const topY = rect.y + 2;
  const baselineY = Math.max(topY, rect.y + rect.rows - 2);
  const traceHeight = Math.max(1, baselineY - topY);
  const traceWidth = Math.max(1, width);
  centeredText(frame, { ...rect, y: rect.y, rows: 1 }, 'AUDIO FREQUENCY TRACE', { fg: theme.colors.controls });

  for (const fraction of [0.25, 0.5, 0.75]) {
    const gridY = baselineY - Math.round(traceHeight * fraction);
    for (let x = 0; x < traceWidth; x += 2) {
      text(frame, firstX + x, gridY, '·', { fg: theme.colors.vuEmpty, dim: true }, rect);
    }
  }

  let previousY = null;
  for (let x = 0; x < traceWidth; x++) {
    const position = traceWidth === 1 || levels.length < 2
      ? 0
      : (x / (traceWidth - 1)) * (levels.length - 1);
    const lower = Math.floor(position);
    const upper = Math.min(levels.length - 1, lower + 1);
    const mix = position - lower;
    const rawLevel = levels.length === 0
      ? 0
      : (Number(levels[lower]) || 0) * (1 - mix) + (Number(levels[upper]) || 0) * mix;
    const level = Math.max(0, Math.min(1, rawLevel));
    const y = baselineY - Math.round(level * traceHeight);
    const fg = level >= 0.95 ? theme.colors.error : level >= 0.75 ? theme.colors.vuWarning : theme.colors.meter;
    const glyph = previousY === null || y === previousY
      ? '─'
      : y < previousY
        ? '╱'
        : '╲';
    text(frame, firstX + x, y, glyph, { fg }, rect);
    previousY = y;
  }

  const axisY = rect.y + rect.rows - 1;
  const middleX = firstX + Math.round((traceWidth - 1) * 0.52);
  text(frame, rect.x, axisY, '40Hz', { fg: theme.colors.frequency, dim: true }, rect);
  text(frame, Math.max(rect.x, middleX - 1), axisY, '1k', { fg: theme.colors.frequency, dim: true }, rect);
  text(frame, Math.max(rect.x, rect.x + rect.columns - 4), axisY, '16k', { fg: theme.colors.frequency, dim: true }, rect);
}

const METER_ANIMATIONS = {
  peak: drawPeakMeter,
  vu: drawVuMeter,
  ecg: drawEcgMeter,
};

function drawMeter(frame, rect, state) {
  METER_ANIMATIONS[config.animationType](frame, rect, state);
}

export function drawApp(frame, state) {
  const [header, meter, controls] = split(frame.rect, 'rows', [3, -1, 3]);
  const clockWidth = Math.min(header.columns, 12);
  const [track, clock] = split(header, 'columns', [header.columns - clockWidth, clockWidth]);

  const rawTrackText = state.trackText || (state.demo
    ? 'Synthetic demo audio\nDemo artist\nDemo album'
    : 'Looking for Windows Now Playing…');
  const trackText = config.useCensoredWordList ? replaceWords(rawTrackText) : rawTrackText;
  drawTrackDetails(frame, track, trackText);
  const clockText = formatClock();
  const clockX = clock.x + Math.max(0, clock.columns - widthOf(clockText) - 1);
  const clockY = header.y;
  text(frame, clockX, clockY, clockText, { fg: theme.colors.heading, bold: true }, clock);
  drawMeter(frame, meter, state);

  const footer = state.controlsText || (state.demo
    ? 'DEMO • SYNTHETIC AUDIO • Q QUIT'
    : 'SPACE PLAY/PAUSE   N NEXT   B PREVIOUS   Q QUIT');
  centeredText(frame, controls, footer, { fg: theme.colors.controls, bold: true });
}
