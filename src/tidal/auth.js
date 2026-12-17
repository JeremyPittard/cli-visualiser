const REFRESH_WINDOW_MS = 60_000;

function isConfigReady(config) {
  return typeof config?.clientId === 'string' && config.clientId.length > 0 &&
    typeof config?.redirectUri === 'string' && config.redirectUri.length > 0;
}

function safeError(message) {
  return new Error(message);
}

export function createTidalAuth({ store, oauth, now = Date.now }) {
  if (!store || !oauth) throw new TypeError('Tidal auth requires store and OAuth adapters');

  return {
    async connect() {
      let config;
      try {
        config = store.loadConfig();
      } catch {
        throw safeError('Could not read Tidal configuration from .env');
      }
      if (!isConfigReady(config)) {
        throw safeError('Set TIDAL_CLIENT_ID and TIDAL_REDIRECT_URI in .env first');
      }

      let state;
      try {
        state = await oauth.authorize(config);
      } catch {
        throw safeError('TIDAL authorization failed or was canceled; check the browser and app settings');
      }
      try {
        store.saveAuthState(state);
      } catch {
        throw safeError('TIDAL authorization succeeded, but tokens could not be saved to .env');
      }
      return { connected: true };
    },

    async getAccessToken() {
      let state;
      try {
        state = store.loadAuthState();
      } catch {
        throw safeError('Could not read Tidal auth state from .env');
      }
      if (!state) return null;
      if (state.expiresAt > now() + REFRESH_WINDOW_MS) return state.accessToken;

      let refreshed;
      try {
        refreshed = await oauth.refresh(state.refreshToken);
      } catch {
        throw safeError('TIDAL session expired; reconnect Tidal from settings');
      }
      const nextState = {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken || state.refreshToken,
        expiresAt: now() + refreshed.expiresIn * 1000,
      };
      try {
        store.saveAuthState(nextState);
      } catch {
        throw safeError('TIDAL token refreshed, but updated tokens could not be saved to .env');
      }
      return nextState.accessToken;
    },

    async disconnect() {
      try {
        store.clearAuthState();
      } catch {
        throw safeError('Could not clear Tidal auth state from .env');
      }
      return { connected: false };
    },

    async cancelPending() {
      await oauth.cancelPending?.();
    },

    isConnected() {
      try {
        return store.loadAuthState() !== null;
      } catch {
        return false;
      }
    },
  };
}
