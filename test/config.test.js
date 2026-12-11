import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { replaceWords } from '../src/ui/word-replacements.js';

test('loads supported animation settings from config.json', () => {
  assert.equal(config.useCensoredWordList, true);
  assert.ok(['peak', 'vu', 'ecg'].includes(config.animationType));
  assert.equal(replaceWords('FUCK'), 'DUCK');
});
