import test from 'node:test';
import assert from 'node:assert/strict';
import { SMTCMonitor } from '@coooookies/windows-smtc-monitor';
import { readNowPlaying } from '../src/windows-media.js';

function readWithSession(session) {
  const original = SMTCMonitor.getCurrentMediaSession;
  SMTCMonitor.getCurrentMediaSession = () => session;
  try {
    return readNowPlaying();
  } finally {
    SMTCMonitor.getCurrentMediaSession = original;
  }
}

test('reads available genre and playback timeline from SMTC', () => {
  assert.deepEqual(readWithSession({
    sourceAppId: 'player.exe',
    media: {
      title: 'Nightwalker',
      artist: 'Echo Division',
      albumTitle: 'Synapse Drive',
      genres: ['Synthwave'],
      trackNumber: 2,
      albumTrackCount: 9,
    },
    playback: { playbackStatus: 4 },
    timeline: { position: 120, duration: 240 },
  }), {
    title: 'Nightwalker',
    artist: 'Echo Division',
    album: 'Synapse Drive',
    playback: 'PLAYING',
    genre: 'Synthwave',
    position: 120,
    duration: 240,
    trackNumber: 2,
    albumTrackCount: 9,
    app: 'player.exe',
  });
});

test('keeps unavailable or invalid genre and timeline values unknown', () => {
  const track = readWithSession({
    sourceAppId: 'player.exe',
    media: {
      title: 'Nightwalker',
      artist: 'Echo Division',
      albumTitle: 'Synapse Drive',
      genres: [],
    },
    timeline: { position: null, duration: 'unknown' },
  });

  assert.equal(track.genre, null);
  assert.equal(track.position, null);
  assert.equal(track.duration, null);

  const invalidTimeline = readWithSession({
    sourceAppId: 'player.exe',
    media: { title: 'Nightwalker', artist: 'Echo Division' },
    timeline: { position: -1, duration: 0 },
  });
  assert.equal(invalidTimeline.position, null);
  assert.equal(invalidTimeline.duration, null);
});

test('returns no track when SMTC has no current session', () => {
  assert.equal(readWithSession(null), null);
});
