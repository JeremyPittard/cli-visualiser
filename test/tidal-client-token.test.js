import test from 'node:test';
import assert from 'node:assert/strict';
import { createTidalClientTokenProvider } from '../src/tidal/client-token.js';

const credentials = {
  clientId: 'tidal-client-id',
  clientSecret: 'client-secret-sentinel',
};

test('requests a client-credentials token with Basic app credentials', async () => {
  let request;
  const provider = createTidalClientTokenProvider({
    loadConfig: () => credentials,
    now: () => 1_000,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        json: async () => ({ access_token: 'catalog-token', expires_in: 3600 }),
      };
    },
  });

  assert.equal(await provider.getToken(), 'catalog-token');
  assert.equal(request.url, 'https://auth.tidal.com/v1/oauth2/token');
  assert.equal(request.options.method, 'POST');
  assert.equal(
    request.options.headers.Authorization,
    `Basic ${Buffer.from('tidal-client-id:client-secret-sentinel').toString('base64')}`,
  );
  assert.deepEqual(
    Object.fromEntries(new URLSearchParams(request.options.body)),
    { grant_type: 'client_credentials' },
  );
  assert.doesNotMatch(request.url, /client-secret-sentinel/);
  assert.doesNotMatch(request.options.body.toString(), /client-secret-sentinel/);
});

test('caches the catalog token until it approaches expiry', async () => {
  let now = 1_000;
  let requests = 0;
  const provider = createTidalClientTokenProvider({
    loadConfig: () => credentials,
    now: () => now,
    fetchImpl: async () => {
      requests++;
      return {
        ok: true,
        json: async () => ({ access_token: `token-${requests}`, expires_in: 3600 }),
      };
    },
  });

  assert.equal(await provider.getToken(), 'token-1');
  assert.equal(await provider.getToken(), 'token-1');
  assert.equal(requests, 1);
  now = 3_550_000;
  assert.equal(await provider.getToken(), 'token-2');
  assert.equal(requests, 2);
});

test('reports missing app credentials without echoing values', async () => {
  const provider = createTidalClientTokenProvider({
    loadConfig: () => ({ clientId: 'client-id-sentinel', clientSecret: null }),
    fetchImpl: async () => assert.fail('fetch must not run'),
  });

  await assert.rejects(provider.getToken(), (error) => {
    assert.match(error.message, /TIDAL_CLIENT_ID.*TIDAL_CLIENT_SECRET/);
    assert.doesNotMatch(error.message, /client-id-sentinel/);
    return true;
  });
});

test('redacts token endpoint errors', async () => {
  const provider = createTidalClientTokenProvider({
    loadConfig: () => credentials,
    fetchImpl: async () => ({
      ok: false,
      json: async () => ({ error_description: 'client-secret-sentinel' }),
    }),
  });

  await assert.rejects(provider.getToken(), (error) => {
    assert.match(error.message, /TIDAL catalog token request failed/);
    assert.doesNotMatch(error.message, /client-secret-sentinel/);
    return true;
  });
});
