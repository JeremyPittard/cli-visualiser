const API_ORIGIN = 'https://openapi.tidal.com';
const API_ROOT = `${API_ORIGIN}/v2`;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_PLAYLIST_PAGES = 100;

function apiError(status, operation) {
  let error;
  if (status === 401) error = new Error('TIDAL session expired; reconnect Tidal from settings');
  else if (status === 403) {
    error = new Error(`TIDAL denied ${operation}; verify app permissions and account access`);
  } else if (status === 404) error = new Error(`TIDAL ${operation} resource was not found`);
  else if (status === 429) error = new Error('TIDAL rate limit reached; wait and retry');
  else error = new Error(`TIDAL ${operation} request failed`);
  return error;
}

function cleanText(value, maxLength = 255) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function isSafeId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 &&
    !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

function resourceKey(resource) {
  if (!resource || typeof resource.id !== 'string' || typeof resource.type !== 'string') {
    return null;
  }
  return `${resource.type}:${resource.id}`;
}

function includedResources(document) {
  return new Map(
    (Array.isArray(document?.included) ? document.included : [])
      .map((resource) => [resourceKey(resource), resource])
      .filter(([key]) => key !== null),
  );
}

function playlistFromResource(resource) {
  if (
    resource?.type !== 'playlists' ||
    !isSafeId(resource.id)
  ) {
    return null;
  }
  const name = cleanText(resource.attributes?.name);
  return name ? { id: resource.id, name } : null;
}

function trackCandidates(document) {
  if (!Array.isArray(document?.data)) {
    throw new Error('TIDAL catalog search response was invalid');
  }
  const included = includedResources(document);
  const identifiers = document.data.flatMap(
    (result) => result?.relationships?.tracks?.data ?? [],
  );
  const seen = new Set();
  const candidates = [];

  for (const identifier of identifiers) {
    if (identifier?.type !== 'tracks' || !isSafeId(identifier.id)) continue;
    if (seen.has(identifier.id)) continue;
    seen.add(identifier.id);
    const track = included.get(`tracks:${identifier.id}`);
    if (track?.type !== 'tracks' || !isSafeId(track.id)) continue;
    const title = cleanText(track.attributes?.title);
    if (!title) continue;

    const artistRefs = track.relationships?.artists?.data ?? [];
    const artists = artistRefs
      .map((artist) => included.get(`artists:${artist?.id}`)?.attributes?.name)
      .map((name) => cleanText(name))
      .filter(Boolean);

    candidates.push({
      id: track.id,
      title,
      artists,
    });
  }
  return candidates;
}

function nextPageUrl(document, currentUrl) {
  const next = document?.links?.next;
  const href = typeof next === 'string' ? next : next?.href;
  if (!href) return null;

  let url;
  try {
    url = new URL(href, currentUrl);
  } catch {
    throw new Error('TIDAL returned an invalid pagination link');
  }
  if (
    url.origin !== API_ORIGIN ||
    url.protocol !== 'https:' ||
    url.pathname !== '/v2/playlists'
  ) {
    throw new Error('TIDAL returned an invalid pagination link');
  }
  return url;
}

export function createTidalPlaylistApi({
  getUserAccessToken,
  getCatalogAccessToken,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof getUserAccessToken !== 'function' || typeof getCatalogAccessToken !== 'function') {
    throw new TypeError('TIDAL playlist API requires user and catalog token providers');
  }

  async function requestJson(url, token, operation, { method = 'GET', body } = {}) {
    let response;
    try {
      const headers = {
        Accept: 'application/vnd.api+json',
        Authorization: `Bearer ${token}`,
      };
      if (body !== undefined) headers['Content-Type'] = 'application/vnd.api+json';
      response = await fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new Error(`TIDAL ${operation} request failed`);
    }
    if (!response.ok) throw apiError(response.status, operation);

    try {
      return await response.json();
    } catch {
      throw new Error(`TIDAL ${operation} response was invalid`);
    }
  }

  async function requireUserToken() {
    const token = await getUserAccessToken();
    if (typeof token !== 'string' || !token) {
      throw new Error('Connect Tidal before using playlists');
    }
    return token;
  }

  async function listFlatPlaylists(token) {
    const url = new URL(`${API_ROOT}/playlists`);
    url.searchParams.set('filter[owners.id]', 'me');
    url.searchParams.set('sort', 'name');
    const playlists = [];
    const visited = new Set();

    for (let page = 0; page < MAX_PLAYLIST_PAGES; page++) {
      if (visited.has(url.href)) throw new Error('TIDAL returned a repeated pagination link');
      visited.add(url.href);
      const document = await requestJson(url, token, 'playlist list');
      if (!Array.isArray(document?.data)) {
        throw new Error('TIDAL playlist list response was invalid');
      }
      for (const resource of document.data) {
        const playlist = playlistFromResource(resource);
        if (playlist) playlists.push(playlist);
      }
      const next = nextPageUrl(document, url);
      if (!next) return playlists;
      url.href = next.href;
    }
    throw new Error('TIDAL playlist list exceeded the page limit');
  }

  return {
    async searchTracks({ title, artist } = {}) {
      const cleanTitle = cleanText(title);
      const cleanArtist = cleanText(artist);
      if (!cleanTitle || !cleanArtist) {
        throw new Error('Track title and artist are required for TIDAL search');
      }
      const query = `${cleanTitle} ${cleanArtist}`.slice(0, 256);
      const url = new URL(`${API_ROOT}/searchResults`);
      url.searchParams.set('filter[query]', query);
      url.searchParams.set('include', 'tracks.artists');
      const token = await getCatalogAccessToken();
      if (typeof token !== 'string' || !token) {
        throw new Error('TIDAL catalog authentication is unavailable');
      }
      return trackCandidates(await requestJson(url, token, 'catalog search'));
    },

    async listPlaylists() {
      const token = await requireUserToken();
      return listFlatPlaylists(token);
    },

    async addTrack({ playlistId, trackId } = {}) {
      if (!isSafeId(playlistId) || !isSafeId(trackId)) {
        throw new Error('TIDAL playlist and track IDs are required');
      }
      const token = await requireUserToken();
      const url = `${API_ROOT}/playlists/${encodeURIComponent(playlistId)}/relationships/items`;
      const document = await requestJson(url, token, 'playlist add', {
        method: 'POST',
        body: {
          data: [{ id: trackId, type: 'tracks' }],
          meta: { onDuplicates: 'SKIP' },
        },
      });
      const alreadyPresent = Array.isArray(document?.meta?.skipped) &&
        document.meta.skipped.length > 0;
      return { added: !alreadyPresent, alreadyPresent };
    },
  };
}
