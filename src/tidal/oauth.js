import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

const AUTHORIZE_ENDPOINT = 'https://login.tidal.com/authorize';
const TOKEN_ENDPOINT = 'https://auth.tidal.com/v1/oauth2/token';
const SCOPES = ['playlists.read', 'playlists.write', 'user.read'];
const TOKEN_TIMEOUT_MS = 15_000;

function parseLoopbackRedirectUri(value) {
  let uri;
  try {
    uri = new URL(value);
  } catch {
    throw new Error('TIDAL_REDIRECT_URI must be a registered loopback URI');
  }
  const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
  if (
    uri.protocol !== 'http:' ||
    !loopbackHosts.has(uri.hostname.toLowerCase()) ||
    !uri.port ||
    Number(uri.port) === 0 ||
    uri.username ||
    uri.password ||
    uri.search ||
    uri.hash
  ) {
    throw new Error('TIDAL_REDIRECT_URI must be a registered loopback URI');
  }
  return uri;
}

function openSystemBrowser(url) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'rundll32.exe',
      ['url.dll,FileProtocolHandler', url],
      { detached: true, stdio: 'ignore', windowsHide: true },
    );
    child.once('error', () => reject(new Error('Could not open the TIDAL login page')));
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

function equalState(received, expected) {
  if (typeof received !== 'string' || received.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

function sendCallbackResponse(response, status, message) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    Connection: 'close',
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(message);
}

async function startCallbackListener(redirectUri, expectedState, timeoutMs) {
  let resolveCode;
  let rejectCode;
  let settled = false;
  let timer;
  const codeResult = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });
  codeResult.catch(() => {});

  function settle(error, value) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    if (error) rejectCode(error);
    else resolveCode(value);
  }

  const server = createServer((request, response) => {
    if (request.method !== 'GET' || typeof request.url !== 'string' || request.url.length > 8192) {
      sendCallbackResponse(response, 405, 'Invalid TIDAL callback request. Return to the app.');
      return;
    }

    let callback;
    try {
      callback = new URL(request.url, redirectUri);
    } catch {
      sendCallbackResponse(response, 400, 'Invalid TIDAL callback. Return to the app.');
      return;
    }
    if (callback.origin !== redirectUri.origin || callback.pathname !== redirectUri.pathname) {
      sendCallbackResponse(response, 404, 'Unknown TIDAL callback path.');
      return;
    }
    if (!equalState(callback.searchParams.get('state'), expectedState)) {
      sendCallbackResponse(response, 400, 'TIDAL authorization state did not match. Return to the app.');
      return;
    }
    if (callback.searchParams.has('error')) {
      sendCallbackResponse(response, 400, 'TIDAL authorization was denied. Return to the app.');
      settle(new Error('TIDAL authorization was denied'));
      return;
    }

    const code = callback.searchParams.get('code');
    if (!code || code.length > 4096) {
      sendCallbackResponse(response, 400, 'TIDAL did not return an authorization code. Return to the app.');
      settle(new Error('TIDAL authorization response was invalid'));
      return;
    }
    sendCallbackResponse(response, 200, 'TIDAL authorization received. Return to the terminal.');
    settle(null, code);
  });

  const bindHost = redirectUri.hostname === '[::1]' ? '::1' : redirectUri.hostname;
  try {
    await new Promise((resolve, reject) => {
      const onListening = () => {
        server.off('error', onListenError);
        server.on('error', () => settle(new Error('TIDAL callback listener failed')));
        resolve();
      };
      const onListenError = (error) => {
        server.off('listening', onListening);
        reject(error);
      };
      server.once('listening', onListening);
      server.once('error', onListenError);
      server.listen(Number(redirectUri.port), bindHost);
    });
  } catch {
    throw new Error('Could not start TIDAL loopback callback listener');
  }

  timer = setTimeout(
    () => settle(new Error('TIDAL authorization timed out')),
    timeoutMs,
  );

  let closePromise;
  function close() {
    if (closePromise) return closePromise;
    clearTimeout(timer);
    if (!settled) settle(new Error('TIDAL callback listener closed'));
    server.closeAllConnections?.();
    closePromise = new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
    return closePromise;
  }

  return {
    waitForCode: () => codeResult,
    close,
  };
}

function normalizeTokenResponse(payload, now, requireRefreshToken) {
  const expiresIn = Number(payload?.expires_in);
  if (
    typeof payload?.access_token !== 'string' ||
    payload.access_token.length === 0 ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0 ||
    (requireRefreshToken &&
      (typeof payload.refresh_token !== 'string' || payload.refresh_token.length === 0))
  ) {
    throw new Error('TIDAL token response was invalid');
  }
  const expiresAt = now() + expiresIn * 1000;
  if (!Number.isFinite(expiresAt)) throw new Error('TIDAL token response was invalid');
  return {
    accessToken: payload.access_token,
    refreshToken: typeof payload.refresh_token === 'string' ? payload.refresh_token : null,
    expiresIn,
    expiresAt,
  };
}

export function createTidalOAuth({
  fetchImpl = globalThis.fetch,
  openBrowser = openSystemBrowser,
  now = Date.now,
  randomBytesImpl = randomBytes,
  callbackTimeoutMs = 5 * 60_000,
} = {}) {
  const activeListeners = new Set();

  async function requestToken(fields) {
    let response;
    try {
      response = await fetchImpl(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields),
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      });
    } catch {
      throw new Error('TIDAL token request failed');
    }
    if (!response.ok) throw new Error('TIDAL token request failed');

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('TIDAL token response was invalid');
    }
    return payload;
  }

  return {
    async authorize({ clientId, redirectUri: redirectValue }) {
      if (typeof clientId !== 'string' || !clientId.trim()) {
        throw new Error('TIDAL client ID is missing');
      }
      const redirectUri = parseLoopbackRedirectUri(redirectValue);
      const verifier = randomBytesImpl(32).toString('base64url');
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      const state = randomBytesImpl(32).toString('base64url');
      const authorizationUrl = new URL(AUTHORIZE_ENDPOINT);
      authorizationUrl.search = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri.href,
        scope: SCOPES.join(' '),
        code_challenge_method: 'S256',
        code_challenge: challenge,
        state,
      }).toString();

      const listener = await startCallbackListener(
        redirectUri,
        state,
        callbackTimeoutMs,
      );
      activeListeners.add(listener);
      try {
        await openBrowser(authorizationUrl.toString());
        const code = await listener.waitForCode();
        const payload = await requestToken({
          grant_type: 'authorization_code',
          client_id: clientId,
          code,
          redirect_uri: redirectUri.href,
          code_verifier: verifier,
        });
        const tokens = normalizeTokenResponse(payload, now, true);
        return {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt: tokens.expiresAt,
        };
      } finally {
        activeListeners.delete(listener);
        await listener.close();
      }
    },

    async cancelPending() {
      await Promise.all([...activeListeners].map((listener) => listener.close()));
    },

    async refresh(refreshToken) {
      if (typeof refreshToken !== 'string' || !refreshToken) {
        throw new Error('TIDAL refresh token is missing');
      }
      const payload = await requestToken({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });
      const tokens = normalizeTokenResponse(payload, now, false);
      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresIn: tokens.expiresIn,
      };
    },
  };
}
