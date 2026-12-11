import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const configPath = fileURLToPath(new URL('../config.json', import.meta.url));
let values;

try {
  values = JSON.parse(readFileSync(configPath, 'utf8'));
} catch (error) {
  throw new Error(`Could not read ${configPath}: ${error.message}`, { cause: error });
}

if (!values || typeof values !== 'object' || Array.isArray(values)) {
  throw new TypeError('config.json must contain a JSON object');
}
if (typeof values.useCensoredWordList !== 'boolean') {
  throw new TypeError('config.json: useCensoredWordList must be true or false');
}
if (!values.censoredWords || typeof values.censoredWords !== 'object' || Array.isArray(values.censoredWords)) {
  throw new TypeError('config.json: censoredWords must be an object of word-to-replacement mappings');
}
for (const [word, replacement] of Object.entries(values.censoredWords)) {
  if (!word.trim() || typeof replacement !== 'string') {
    throw new TypeError('config.json: censoredWords entries need a non-empty word and string replacement');
  }
}
if (!['peak', 'vu', 'ecg'].includes(values.animationType)) {
  throw new RangeError('config.json: animationType must be "peak", "vu", or "ecg"');
}

export const config = Object.freeze({
  useCensoredWordList: values.useCensoredWordList,
  censoredWords: Object.freeze({ ...values.censoredWords }),
  animationType: values.animationType,
});
