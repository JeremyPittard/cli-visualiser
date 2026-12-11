import { split, text, widthOf } from 'tui';
import { BAR_COLUMN_WIDTH, getMeterState, renderBars, renderLoadingAnimation, SOUND_THRESHOLD } from '../view-model.js';
import { theme } from './theme.js';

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

function drawMeter(frame, rect, state) {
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
        text(frame, firstX + index * BAR_COLUMN_WIDTH, rect.y + row, glyph, {
          fg: glyph === '▰▰' ? theme.colors.peak : theme.colors.meter,
        }, rect);
      }
    }
  });
}

export function drawApp(frame, state) {
  const [header, track, meter, controls] = split(frame.rect, 'rows', [3, 4, -1, 3]);
  const title = 'Now Playing';
  centeredText(frame, header, title, { fg: theme.colors.heading, bold: true });

  const trackText = state.trackText || (state.demo
    ? 'Synthetic demo audio\nDemo artist\nDemo album'
    : 'Looking for Windows Now Playing…');
  centeredText(frame, track, trackText, { fg: theme.colors.track });
  drawMeter(frame, meter, state);

  const footer = state.controlsText || (state.demo
    ? 'DEMO • SYNTHETIC AUDIO • Q QUIT'
    : 'SPACE PLAY/PAUSE   N NEXT   B PREVIOUS   Q QUIT');
  centeredText(frame, controls, footer, { fg: theme.colors.controls, bold: true });
}
