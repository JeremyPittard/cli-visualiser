import FFT from 'fft.js';
import loopback from 'loopback-capture';

const SAMPLE_RATE = 48_000;
const FFT_SIZE = 2048;
const BAND_COUNT = 24;
const MIN_FREQUENCY = 40;
const MAX_FREQUENCY = 16_000;

export class SpectrumAnalyzer {
  #fft = new FFT(FFT_SIZE);
  #window = new Float32Array(FFT_SIZE);
  #spectrum = this.#fft.createComplexArray();
  #levels = new Float32Array(FFT_SIZE);
  #pending = new Float32Array(FFT_SIZE);
  #pendingLength = 0;
  #windowSum = 0;

  constructor() {
    for (let i = 0; i < FFT_SIZE; i++) {
      this.#window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
      this.#windowSum += this.#window[i];
    }
  }

  pushPcm16(buffer) {
    const frames = Math.floor(buffer.length / 4);
    const output = [];

    for (let frame = 0; frame < frames; frame++) {
      const sampleOffset = frame * 4;
      const left = buffer.readInt16LE(sampleOffset) / 32768;
      const right = buffer.readInt16LE(sampleOffset + 2) / 32768;
      this.#pending[this.#pendingLength++] = (left + right) / 2;

      if (this.#pendingLength === FFT_SIZE) {
        output.push(this.#analyzeFrame());
        this.#pendingLength = 0;
      }
    }

    return output;
  }

  #analyzeFrame() {
    let energy = 0;
    for (let i = 0; i < FFT_SIZE; i++) {
      const sample = this.#pending[i];
      energy += sample * sample;
      this.#levels[i] = sample * this.#window[i];
    }

    const rms = Math.sqrt(energy / FFT_SIZE);
    this.#fft.realTransform(this.#spectrum, this.#levels);
    const bands = getBandLevels(this.#spectrum, FFT_SIZE, BAND_COUNT, this.#windowSum);
    return { rms, bands };
  }
}

export function getBandLevels(spectrum, fftSize = FFT_SIZE, bandCount = BAND_COUNT, windowSum = fftSize / 2) {
  const ratio = MAX_FREQUENCY / MIN_FREQUENCY;
  const bands = [];

  for (let band = 0; band < bandCount; band++) {
    const startHz = MIN_FREQUENCY * (ratio ** (band / bandCount));
    const endHz = MIN_FREQUENCY * (ratio ** ((band + 1) / bandCount));
    const startBin = Math.max(1, Math.floor((startHz * fftSize) / SAMPLE_RATE));
    const endBin = Math.min(fftSize / 2, Math.max(startBin + 1, Math.ceil((endHz * fftSize) / SAMPLE_RATE)));
    let peakMagnitude = 0;

    for (let bin = startBin; bin < endBin; bin++) {
      const real = spectrum[bin * 2] ?? 0;
      const imaginary = spectrum[bin * 2 + 1] ?? 0;
      peakMagnitude = Math.max(peakMagnitude, Math.hypot(real, imaginary));
    }

    const amplitude = (2 * peakMagnitude) / windowSum;
    const decibels = 20 * Math.log10(Math.max(amplitude, 1e-5));
    bands.push(Math.max(0, Math.min(1, (decibels + 66) / 48)));
  }

  return bands;
}

export function startSystemAudio(onFrame, onError = () => {}) {
  const capture = new loopback.LoopbackCapture();
  const analyzer = new SpectrumAnalyzer();
  let stopped = false;

  try {
    capture.startSystemAudio((chunk) => {
      if (stopped) return;
      for (const frame of analyzer.pushPcm16(chunk)) onFrame(frame);
    });
  } catch (error) {
    onError(error);
    return () => {};
  }

  const errorTimer = setInterval(() => {
    if (capture.lastError) onError(new Error(capture.lastError));
  }, 1000);

  return () => {
    stopped = true;
    clearInterval(errorTimer);
    capture.stop();
  };
}
