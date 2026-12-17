function normalize(value) {
  return typeof value === 'string'
    ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
    : '';
}

function artistMatches(currentArtist, artists) {
  const normalizedCurrent = normalize(currentArtist);
  if (!normalizedCurrent || !Array.isArray(artists) || artists.length === 0) return false;
  const normalizedArtists = artists.map(normalize).filter(Boolean);
  if (normalizedArtists.length !== artists.length) return false;
  if (normalizedArtists.join(', ') === normalizedCurrent) return true;
  return normalizedArtists.length === 1 && normalizedArtists[0] === normalizedCurrent;
}

export function matchTidalTracks(currentTrack, candidates) {
  if (!normalize(currentTrack?.title) || !normalize(currentTrack?.artist)) {
    return { kind: 'missing-current', candidates: [] };
  }
  const validCandidates = Array.isArray(candidates) ? candidates : [];
  const matches = validCandidates.filter((candidate) =>
    normalize(candidate?.title) === normalize(currentTrack.title) &&
    artistMatches(currentTrack.artist, candidate?.artists),
  );

  if (matches.length === 1) return { kind: 'exact', track: matches[0] };
  if (matches.length > 1) return { kind: 'ambiguous', candidates: matches };
  return { kind: 'unmatched', candidates: validCandidates };
}
