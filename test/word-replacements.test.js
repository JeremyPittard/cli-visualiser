import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceWords } from '../src/ui/word-replacements.js';

test('replaces whole words case-insensitively and keeps common casing', () => {
  const replacements = { fuck: 'duck', shit: 'ship' };

  assert.equal(
    replaceWords("FUCK, Fuck, fuckery, and shit's here.", replacements),
    "DUCK, Duck, fuckery, and ship's here.",
  );
});

test('supports multiple replacements in one string without cascading', () => {
  assert.equal(replaceWords('fuck duck', { fuck: 'duck', duck: 'goose' }), 'duck goose');
});
