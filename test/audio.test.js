import test from 'node:test';
import assert from 'node:assert/strict';
import { SpectrumAnalyzer } from '../src/audio.js';

function pcm16Tone(frequency, sampleCount, amplitude = 0.6) {
  const buffer = Buffer.alloc(sampleCount * 4);
  for (let i = 0; i < sampleCount; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * frequency * i) / 48_000) * amplitude * 32767);
    buffer.writeInt16LE(sample, i * 4);
    buffer.writeInt16LE(sample, i * 4 + 2);
  }
  return buffer;
}

test('silence produces zero spectrum levels', () => {
  const analyzer = new SpectrumAnalyzer();
  const frames = analyzer.pushPcm16(Buffer.alloc(2048 * 4));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].rms, 0);
  assert.ok(frames[0].bands.every((level) => level === 0));
  assert.equal(frames[0].oscilloscopeSamples.length, 2048);
  assert.ok(frames[0].oscilloscopeSamples.every((sample) => sample === 0));
});

test('audio tone produces a frequency-dependent spectrum', () => {
  const analyzer = new SpectrumAnalyzer();
  const [frame] = analyzer.pushPcm16(pcm16Tone(440, 2048));
  assert.ok(frame.rms > 0.1);
  assert.equal(frame.bands.length, 24);
  assert.ok(Math.max(...frame.bands) > 0);
  assert.equal(frame.oscilloscopeSamples.length, 2048);
  assert.ok(Math.max(...frame.oscilloscopeSamples) > 0.1);
  assert.ok(frame.bands[0] < Math.max(...frame.bands));
});

test('stereo analysis keeps phase-opposed channel audio', () => {
  const buffer = Buffer.alloc(2048 * 4);
  for (let i = 0; i < 2048; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / 48_000) * 0.6 * 32767);
    buffer.writeInt16LE(sample, i * 4);
    buffer.writeInt16LE(-sample, i * 4 + 2);
  }

  const [frame] = new SpectrumAnalyzer().pushPcm16(buffer);
  assert.ok(frame.rms > 0.1);
  assert.ok(Math.max(...frame.bands) > 0);
  assert.ok(Math.max(...frame.oscilloscopeSamples) > 0.1);
});

test('spectrum levels preserve differences between quiet and loud audio', () => {
  const quiet = new SpectrumAnalyzer().pushPcm16(pcm16Tone(440, 2048, 0.02))[0];
  const loud = new SpectrumAnalyzer().pushPcm16(pcm16Tone(440, 2048, 0.2))[0];
  const quietPeak = Math.max(...quiet.bands);
  const loudPeak = Math.max(...loud.bands);

  assert.ok(quietPeak < 1);
  assert.ok(loudPeak > quietPeak);
});
