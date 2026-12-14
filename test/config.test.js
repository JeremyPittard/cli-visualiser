import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { replaceWords } from '../src/ui/word-replacements.js';

test('loads layout and word-replacement settings from config.json', () => {
  assert.equal(config.useCensoredWordList, true);
  assert.equal(config.layout, 'peak-archive');
  assert.equal('animationType' in config, false);
  assert.equal(replaceWords('FUCK'), 'DUCK');
});
