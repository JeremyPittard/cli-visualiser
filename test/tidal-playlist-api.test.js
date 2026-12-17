import test from 'node:test';
import assert from 'node:assert/strict';
import { createTidalPlaylistApi } from '../src/tidal/playlist-api.js';

const trackSearchDocument = {
  data: [{
    id: 'search-1',
    type: 'searchResults',
    relationships: {
      tracks: { data: [{ id: 'track-1', type: 'tracks' }] },
    },
  }],
  included: [
    {
      id: 'track-1',
      type: 'tracks',
      attributes: { title: 'Nightwalker' },
      relationships: {
        artists: { data: [{ id: 'artist-1', type: 'artists' }] },
      },
    },
    {
      id: 'artist-1',
      type: 'artists',
      attributes: { name: 'Echo Division' },
    },
  ],
};

function createApi({ fetchImpl, userToken = 'user-access', catalogToken = 'catalog-access' }) {
  return createTidalPlaylistApi({
    getUserAccessToken: async () => userToken,
    getCatalogAccessToken: async () => catalogToken,
    fetchImpl,
  });
}

test('searches TIDAL catalog with client token and normalizes track/artist candidates', async () => {
  let request;
  const api = createApi({
    fetchImpl: async (url, options) => {
      request = { url: new URL(url), options };
      return { ok: true, json: async () => trackSearchDocument };
    },
  });

  assert.deepEqual(await api.searchTracks({ title: 'Nightwalker', artist: 'Echo Division' }), [
    { id: 'track-1', title: 'Nightwalker', artists: ['Echo Division'] },
  ]);
  assert.equal(request.url.origin, 'https://openapi.tidal.com');
  assert.equal(request.url.pathname, '/v2/searchResults');
  assert.equal(request.url.searchParams.get('filter[query]'), 'Nightwalker Echo Division');
  assert.equal(request.url.searchParams.get('include'), 'tracks.artists');
  assert.equal(request.options.headers.Authorization, 'Bearer catalog-access');
});

test('strips terminal control sequences from TIDAL playlist and track labels', async () => {
  const api = createApi({
    fetchImpl: async (url) => {
      if (new URL(url).pathname.endsWith('/searchResults')) {
        return {
          ok: true,
          json: async () => ({
            data: [{
              id: 'search-1',
              type: 'searchResults',
              relationships: { tracks: { data: [{ id: 'track-1', type: 'tracks' }] } },
            }],
            included: [
              {
                id: 'track-1',
                type: 'tracks',
                attributes: { title: `${String.fromCharCode(27)}[31mNightwalker${String.fromCharCode(27)}[0m` },
                relationships: { artists: { data: [{ id: 'artist-1', type: 'artists' }] } },
              },
              { id: 'artist-1', type: 'artists', attributes: { name: `Echo${String.fromCharCode(0)} Division` } },
            ],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          data: [{ id: 'playlist-1', type: 'playlists', attributes: { name: `${String.fromCharCode(27)}[32mRoad Trip${String.fromCharCode(27)}[0m` } }],
          links: {},
        }),
      };
    },
  });

  assert.deepEqual(await api.searchTracks({ title: 'Nightwalker', artist: 'Echo Division' }), [
    { id: 'track-1', title: 'Nightwalker', artists: ['Echo Division'] },
  ]);
  assert.deepEqual(await api.listPlaylists(), [
    { id: 'playlist-1', name: 'Road Trip' },
  ]);
});

test('lists playlists using the flat TIDAL playlists endpoint', async () => {
  let requestUrl;
  const api = createApi({
    fetchImpl: async (url) => {
      requestUrl = new URL(url);
      return {
        ok: true,
        json: async () => ({
          data: [{ id: 'playlist-1', type: 'playlists', attributes: { name: 'Road Trip' } }],
          links: {},
        }),
      };
    },
  });

  assert.deepEqual(await api.listPlaylists(), [{ id: 'playlist-1', name: 'Road Trip' }]);
  assert.equal(requestUrl.pathname, '/v2/playlists');
  assert.equal(requestUrl.searchParams.get('filter[owners.id]'), 'me');
  assert.equal(requestUrl.searchParams.has('collectionView'), false);
});

test('lists owned playlists across same-origin cursor pages with user token', async () => {
  const urls = [];
  const api = createApi({
    fetchImpl: async (url, options) => {
      const parsed = new URL(url);
      urls.push({ url: parsed, options });
      if (urls.length === 1) {
        return {
          ok: true,
          json: async () => ({
            data: [{ id: 'playlist-1', type: 'playlists', attributes: { name: 'First' } }],
            links: { next: 'https://openapi.tidal.com/v2/playlists?page%5Bcursor%5D=next' },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          data: [{ id: 'playlist-2', type: 'playlists', attributes: { name: 'Second' } }],
          links: {},
        }),
      };
    },
  });

  assert.deepEqual(await api.listPlaylists(), [
    { id: 'playlist-1', name: 'First' },
    { id: 'playlist-2', name: 'Second' },
  ]);
  assert.equal(urls[0].url.searchParams.get('filter[owners.id]'), 'me');
  assert.equal(urls[0].options.headers.Authorization, 'Bearer user-access');
  assert.equal(urls.length, 2);
});

test('rejects off-origin pagination links rather than forwarding bearer token', async () => {
  let calls = 0;
  const api = createApi({
    fetchImpl: async (url) => {
      calls++;
      return {
        ok: true,
        json: async () => ({ data: [], links: { next: 'https://evil.example/steal' } }),
      };
    },
  });

  await assert.rejects(api.listPlaylists(), /TIDAL returned an invalid pagination link/);
  assert.equal(calls, 1);
});

test('adds a track with duplicate skipping and user authorization', async () => {
  let request;
  const api = createApi({
    fetchImpl: async (url, options) => {
      request = { url: new URL(url), options };
      return {
        ok: true,
        json: async () => ({ data: [], links: {}, meta: { skipped: [{ reason: 'ALREADY_PRESENT' }] } }),
      };
    },
  });

  assert.deepEqual(await api.addTrack({ playlistId: 'playlist-1', trackId: 'track-1' }), {
    added: false,
    alreadyPresent: true,
  });
  assert.equal(request.url.pathname, '/v2/playlists/playlist-1/relationships/items');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers.Authorization, 'Bearer user-access');
  assert.equal(request.options.headers['Content-Type'], 'application/vnd.api+json');
  assert.deepEqual(JSON.parse(request.options.body), {
    data: [{ id: 'track-1', type: 'tracks' }],
    meta: { onDuplicates: 'SKIP' },
  });
});

test('rejects malformed catalog and playlist response documents', async () => {
  const searchApi = createApi({
    fetchImpl: async () => ({ ok: true, json: async () => ({ data: 'invalid' }) }),
  });
  await assert.rejects(searchApi.searchTracks({ title: 'Track', artist: 'Artist' }), /catalog search response was invalid/);

  const playlistApi = createApi({
    fetchImpl: async () => ({ ok: true, json: async () => ({ data: null, links: {} }) }),
  });
  await assert.rejects(playlistApi.listPlaylists(), /playlist list response was invalid/);
});

test('rejects malformed or missing track metadata before searching', async () => {
  let calls = 0;
  const api = createApi({ fetchImpl: async () => { calls++; } });

  await assert.rejects(api.searchTracks({ title: '', artist: 'Echo Division' }), /Track title and artist are required/);
  assert.equal(calls, 0);
});

test('does not retry playlist writes after an uncertain network failure', async () => {
  let calls = 0;
  const api = createApi({
    fetchImpl: async () => {
      calls++;
      throw new Error('socket closed after request was sent');
    },
  });

  await assert.rejects(
    api.addTrack({ playlistId: 'playlist-1', trackId: 'track-1' }),
    /TIDAL playlist add request failed/,
  );
  assert.equal(calls, 1);
});

test('maps rate limits to safe messages without exposing response bodies', async () => {
  const api = createApi({
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      json: async () => ({ errors: [{ detail: 'client-secret-sentinel' }] }),
    }),
  });

  await assert.rejects(api.listPlaylists(), (error) => {
    assert.match(error.message, /rate limit/);
    assert.doesNotMatch(error.message, /client-secret-sentinel/);
    return true;
  });
});

test('maps API failures to safe messages without exposing response bodies', async () => {
  const api = createApi({
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      json: async () => ({ errors: [{ detail: 'client-secret-sentinel' }] }),
    }),
  });

  await assert.rejects(api.listPlaylists(), (error) => {
    assert.match(error.message, /TIDAL denied playlist list/);
    assert.doesNotMatch(error.message, /client-secret-sentinel/);
    return true;
  });
});
