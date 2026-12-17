import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer, get } from 'node:http';
import { createTidalOAuth } from '../src/tidal/oauth.js';

async function reserveLoopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function sendCallback(uri) {
  return new Promise((resolve, reject) => {
    get(uri, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    }).on('error', reject);
  });
}

test('authorizes through PKCE loopback and exchanges code without client secret', async () => {
  const port = await reserveLoopbackPort();
  const redirectUri = `http://127.0.0.1:${port}/tidal/callback`;
  let authorizationUrl;
  let tokenRequest;
  const oauth = createTidalOAuth({
    now: () => 1_000,
    callbackTimeoutMs: 2_000,
    openBrowser: async (url) => {
      authorizationUrl = new URL(url);
      const callback = new URL(redirectUri);
      callback.searchParams.set('code', 'authorization-code');
      callback.searchParams.set('state', authorizationUrl.searchParams.get('state'));
      assert.equal(await sendCallback(callback), 200);
    },
    fetchImpl: async (url, options) => {
      tokenRequest = { url, options };
      return {
        ok: true,
        json: async () => ({
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          expires_in: 3600,
        }),
      };
    },
  });

  const tokens = await oauth.authorize({
    clientId: 'client-id',
    redirectUri,
  });

  assert.equal(authorizationUrl.origin, 'https://login.tidal.com');
  assert.equal(authorizationUrl.searchParams.get('client_id'), 'client-id');
  assert.equal(authorizationUrl.searchParams.get('redirect_uri'), redirectUri);
  assert.equal(authorizationUrl.searchParams.get('response_type'), 'code');
  assert.equal(authorizationUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(
    authorizationUrl.searchParams.get('scope'),
    'playlists.read playlists.write user.read',
  );
  const challenge = authorizationUrl.searchParams.get('code_challenge');
  const form = new URLSearchParams(tokenRequest.options.body);
  const verifier = form.get('code_verifier');
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), challenge);
  assert.equal(tokenRequest.url, 'https://auth.tidal.com/v1/oauth2/token');
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('client_id'), 'client-id');
  assert.equal(form.get('code'), 'authorization-code');
  assert.equal(form.get('redirect_uri'), redirectUri);
  assert.equal(form.has('client_secret'), false);
  assert.deepEqual(tokens, {
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
    expiresAt: 3_601_000,
  });
});

test('ignores a callback with wrong state and accepts matching state', async () => {
  const port = await reserveLoopbackPort();
  const redirectUri = `http://127.0.0.1:${port}/callback`;
  const oauth = createTidalOAuth({
    callbackTimeoutMs: 2_000,
    openBrowser: async (value) => {
      const authorizationUrl = new URL(value);
      const badCallback = new URL(redirectUri);
      badCallback.searchParams.set('code', 'bad-code');
      badCallback.searchParams.set('state', 'wrong-state');
      assert.equal(await sendCallback(badCallback), 400);

      const callback = new URL(redirectUri);
      callback.searchParams.set('code', 'good-code');
      callback.searchParams.set('state', authorizationUrl.searchParams.get('state'));
      assert.equal(await sendCallback(callback), 200);
    },
    fetchImpl: async (_url, options) => {
      const form = new URLSearchParams(options.body);
      assert.equal(form.get('code'), 'good-code');
      return {
        ok: true,
        json: async () => ({
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          expires_in: 3600,
        }),
      };
    },
  });

  const tokens = await oauth.authorize({
    clientId: 'client-id',
    redirectUri,
  });
  assert.equal(tokens.accessToken, 'access-token');
});

test('refreshes with TIDAL refresh-token grant and normalizes returned token', async () => {
  let body;
  const oauth = createTidalOAuth({
    fetchImpl: async (_url, options) => {
      body = new URLSearchParams(options.body);
      return {
        ok: true,
        json: async () => ({ access_token: 'new-access', expires_in: 1800 }),
      };
    },
    now: () => 5_000,
  });

  assert.deepEqual(await oauth.refresh('old-refresh'), {
    accessToken: 'new-access',
    refreshToken: null,
    expiresIn: 1800,
  });
  assert.equal(body.get('grant_type'), 'refresh_token');
  assert.equal(body.get('refresh_token'), 'old-refresh');
  assert.equal(body.has('client_secret'), false);
});

test('rejects non-loopback or dynamic-port redirect URIs before opening browser', async () => {
  let browserOpened = false;
  const oauth = createTidalOAuth({
    openBrowser: async () => { browserOpened = true; },
  });

  await assert.rejects(
    oauth.authorize({ clientId: 'client-id', redirectUri: 'https://example.com/callback' }),
    /registered loopback URI/,
  );
  await assert.rejects(
    oauth.authorize({ clientId: 'client-id', redirectUri: 'http://127.0.0.1:0/callback' }),
    /registered loopback URI/,
  );
  assert.equal(browserOpened, false);
});

test('cancels a pending callback listener so app shutdown does not wait for timeout', async () => {
  const port = await reserveLoopbackPort();
  let signalBrowserOpened;
  const browserOpened = new Promise((resolve) => { signalBrowserOpened = resolve; });
  const oauth = createTidalOAuth({
    callbackTimeoutMs: 60_000,
    openBrowser: async () => signalBrowserOpened(),
  });
  const pending = oauth.authorize({
    clientId: 'client-id',
    redirectUri: `http://127.0.0.1:${port}/callback`,
  });

  await browserOpened;
  await oauth.cancelPending();
  await assert.rejects(pending, /callback listener closed/);
});

test('does not expose provider error details or response body in failures', async () => {
  const oauth = createTidalOAuth({
    fetchImpl: async () => ({
      ok: false,
      json: async () => ({ error_description: 'refresh-token-secret' }),
    }),
  });

  await assert.rejects(oauth.refresh('refresh-token-secret'), (error) => {
    assert.match(error.message, /TIDAL token request failed/);
    assert.doesNotMatch(error.message, /refresh-token-secret/);
    return true;
  });
});
