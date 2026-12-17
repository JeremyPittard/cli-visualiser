const TOKEN_URL = 'https://auth.tidal.com/v1/oauth2/token';
const REQUEST_TIMEOUT_MS = 15_000;
const REFRESH_WINDOW_MS = 60_000;

export function createTidalClientTokenProvider({
  loadConfig,
  fetchImpl = globalThis.fetch,
  now = Date.now,
} = {}) {
  if (typeof loadConfig !== 'function') {
    throw new TypeError('Tidal client token provider requires a config loader');
  }

  let cachedToken = null;
  let expiresAt = 0;

  return {
    async getToken() {
      if (cachedToken && expiresAt > now() + REFRESH_WINDOW_MS) return cachedToken;

      let config;
      try {
        config = loadConfig();
      } catch {
        throw new Error('Could not read Tidal app credentials from .env');
      }
      if (
        typeof config?.clientId !== 'string' || !config.clientId.trim() ||
        typeof config?.clientSecret !== 'string' || !config.clientSecret
      ) {
        throw new Error('Set TIDAL_CLIENT_ID and TIDAL_CLIENT_SECRET in .env first');
      }

      let response;
      try {
        const basic = Buffer.from(
          `${config.clientId}:${config.clientSecret}`,
          'utf8',
        ).toString('base64');
        response = await fetchImpl(TOKEN_URL, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basic}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ grant_type: 'client_credentials' }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        throw new Error('TIDAL catalog token request failed');
      }
      if (!response.ok) throw new Error('TIDAL catalog token request failed');

      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new Error('TIDAL catalog token response was invalid');
      }
      const lifetime = Number(payload?.expires_in);
      if (
        typeof payload?.access_token !== 'string' ||
        payload.access_token.length === 0 ||
        !Number.isFinite(lifetime) ||
        lifetime <= 0
      ) {
        throw new Error('TIDAL catalog token response was invalid');
      }
      const nextExpiry = now() + lifetime * 1000;
      if (!Number.isFinite(nextExpiry)) {
        throw new Error('TIDAL catalog token response was invalid');
      }

      cachedToken = payload.access_token;
      expiresAt = nextExpiry;
      return cachedToken;
    },
  };
}
