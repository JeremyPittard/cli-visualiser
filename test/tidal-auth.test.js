import test from 'node:test';
import assert from 'node:assert/strict';
import { createTidalAuth } from '../src/tidal/auth.js';

const config = {
  clientId: 'tidal-client-id',
  redirectUri: 'http://127.0.0.1:17834/callback',
};

function createFakeStore({ initialState = null, availableConfig = config } = {}) {
  let state = initialState;
  return {
    loadConfig: () => availableConfig,
    loadAuthState: () => state,
    saveAuthState: (next) => { state = next; },
    clearAuthState: () => { state = null; },
    get state() { return state; },
  };
}

test('connect authorizes with configured app and stores tokens without returning them', async () => {
  const authState = {
    accessToken: 'access-sentinel',
    refreshToken: 'refresh-sentinel',
    expiresAt: 1_900_000_000_000,
  };
  const store = createFakeStore();
  let receivedConfig;
  const auth = createTidalAuth({
    store,
    oauth: {
      authorize: async (value) => {
        receivedConfig = value;
        return authState;
      },
    },
  });

  const result = await auth.connect();

  assert.deepEqual(receivedConfig, config);
  assert.deepEqual(store.state, authState);
  assert.deepEqual(result, { connected: true });
  assert.doesNotMatch(JSON.stringify(result), /access-sentinel|refresh-sentinel/);
});

test('connect fails with actionable config guidance without echoing configured values', async () => {
  const store = createFakeStore({
    availableConfig: { clientId: 'client-secret-sentinel', redirectUri: null },
  });
  const auth = createTidalAuth({ store, oauth: { authorize: async () => assert.fail() } });

  await assert.rejects(auth.connect(), (error) => {
    assert.match(error.message, /TIDAL_CLIENT_ID.*TIDAL_REDIRECT_URI/);
    assert.doesNotMatch(error.message, /client-secret-sentinel/);
    return true;
  });
});

test('redacts provider errors from authorization and refresh failures', async () => {
  const connectAuth = createTidalAuth({
    store: createFakeStore(),
    oauth: { authorize: async () => { throw new Error('refresh-token-secret'); } },
  });
  await assert.rejects(connectAuth.connect(), (error) => {
    assert.match(error.message, /authorization failed or was canceled/);
    assert.doesNotMatch(error.message, /refresh-token-secret/);
    return true;
  });

  const refreshAuth = createTidalAuth({
    store: createFakeStore({
      initialState: {
        accessToken: 'expired-access',
        refreshToken: 'refresh-token-secret',
        expiresAt: 0,
      },
    }),
    oauth: { refresh: async () => { throw new Error('refresh-token-secret'); } },
    now: () => 1_000_000,
  });
  await assert.rejects(refreshAuth.getAccessToken(), (error) => {
    assert.match(error.message, /session expired/);
    assert.doesNotMatch(error.message, /refresh-token-secret/);
    return true;
  });
});

test('returns unexpired access token without refreshing', async () => {
  const store = createFakeStore({
    initialState: {
      accessToken: 'access-sentinel',
      refreshToken: 'refresh-sentinel',
      expiresAt: 2_000_000,
    },
  });
  let refreshed = false;
  const auth = createTidalAuth({
    store,
    oauth: { refresh: async () => { refreshed = true; } },
    now: () => 1_000_000,
  });

  assert.equal(await auth.getAccessToken(), 'access-sentinel');
  assert.equal(refreshed, false);
});

test('refreshes near-expiry access token and keeps old refresh token if provider omits rotation', async () => {
  const store = createFakeStore({
    initialState: {
      accessToken: 'old-access',
      refreshToken: 'old-refresh',
      expiresAt: 1_050_000,
    },
  });
  const auth = createTidalAuth({
    store,
    oauth: {
      refresh: async (refreshToken) => {
        assert.equal(refreshToken, 'old-refresh');
        return { accessToken: 'new-access', expiresIn: 3600 };
      },
    },
    now: () => 1_000_000,
  });

  assert.equal(await auth.getAccessToken(), 'new-access');
  assert.deepEqual(store.state, {
    accessToken: 'new-access',
    refreshToken: 'old-refresh',
    expiresAt: 4_600_000,
  });
});

test('disconnect removes auth state and reports disconnected', async () => {
  const store = createFakeStore({
    initialState: {
      accessToken: 'access-sentinel',
      refreshToken: 'refresh-sentinel',
      expiresAt: 2_000_000,
    },
  });
  const auth = createTidalAuth({ store, oauth: {} });

  assert.equal(auth.isConnected(), true);
  await auth.disconnect();
  assert.equal(store.state, null);
  assert.equal(auth.isConnected(), false);
});
