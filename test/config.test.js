import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { replaceWords } from '../src/ui/word-replacements.js';

test('loads censorship and peak animation defaults from config.json', () => {
  assert.equal(config.useCensoredWordList, true);
  assert.equal(config.animationType, 'peak');
  assert.equal(replaceWords('FUCK'), 'DUCK');
});
