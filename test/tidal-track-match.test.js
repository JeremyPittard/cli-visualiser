import test from 'node:test';
import assert from 'node:assert/strict';
import { matchTidalTracks } from '../src/tidal/track-match.js';

const current = { title: '  Nightwalker ', artist: 'Echo   Division' };
const exact = { id: 'track-1', title: 'Nightwalker', artists: ['Echo Division'] };

test('matches one exact title and artist despite case and whitespace differences', () => {
  assert.deepEqual(matchTidalTracks(current, [exact]), {
    kind: 'exact',
    track: exact,
  });
});

test('returns ambiguous instead of silently choosing duplicate exact recordings', () => {
  const second = { ...exact, id: 'track-2' };
  assert.deepEqual(matchTidalTracks(current, [exact, second]), {
    kind: 'ambiguous',
    candidates: [exact, second],
  });
});

test('returns candidates when no exact match exists so UI can require explicit choice', () => {
  const similar = { ...exact, title: 'Nightwalker (Remix)' };
  assert.deepEqual(matchTidalTracks(current, [similar]), {
    kind: 'unmatched',
    candidates: [similar],
  });
});

test('matches a multi-artist string to the ordered TIDAL artist list', () => {
  const multi = { ...exact, artists: ['Echo Division', 'Guest Singer'] };
  assert.equal(
    matchTidalTracks(
      { title: 'Nightwalker', artist: 'Echo Division, Guest Singer' },
      [multi],
    ).kind,
    'exact',
  );
});

test('reports missing current metadata without choosing a result', () => {
  assert.deepEqual(matchTidalTracks({ title: '', artist: 'Artist' }, [exact]), {
    kind: 'missing-current',
    candidates: [],
  });
});
