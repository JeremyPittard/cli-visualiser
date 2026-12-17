import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTidalEnvStore } from '../src/tidal/env-store.js';

const authState = {
  accessToken: 'access-sentinel',
  refreshToken: 'refresh-sentinel',
  expiresAt: 1_900_000_000_000,
};

function withTempEnv(run) {
  const directory = mkdtempSync(join(tmpdir(), 'tidal-env-store-'));
  const envPath = join(directory, '.env');
  try {
    run({ directory, envPath, store: createTidalEnvStore(envPath) });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('loads Tidal client configuration without requiring auth state', () => {
  withTempEnv(({ envPath, store }) => {
    writeFileSync(
      envPath,
      'OTHER_SETTING=keep\nTIDAL_CLIENT_ID=client-id\nTIDAL_CLIENT_SECRET=client-secret-sentinel\nTIDAL_REDIRECT_URI=http://127.0.0.1:17834/callback\n',
    );

    assert.deepEqual(store.loadConfig(), {
      clientId: 'client-id',
      clientSecret: 'client-secret-sentinel',
      redirectUri: 'http://127.0.0.1:17834/callback',
    });
    assert.equal(store.loadAuthState(), null);
  });
});

test('saves and restores Tidal auth state while preserving unrelated env lines', () => {
  withTempEnv(({ envPath, store }) => {
    const original = '# keep comment\nOTHER_SETTING=keep\nOTHER_MULTILINE="first line\nTIDAL_AUTH_STATE=keep-this-line\nlast line"\nTIDAL_CLIENT_ID=client-id\n';
    writeFileSync(envPath, original);

    store.saveAuthState(authState);

    assert.deepEqual(store.loadAuthState(), authState);
    const saved = readFileSync(envPath, 'utf8');
    assert.ok(saved.startsWith(original));
    assert.match(saved, /TIDAL_AUTH_STATE=keep-this-line/);
    assert.match(saved, /^TIDAL_AUTH_STATE='/m);
    assert.match(saved, /access-sentinel/);
    assert.match(saved, /refresh-sentinel/);
  });
});

test('persists only allowlisted auth fields and rejects unsafe token text', () => {
  withTempEnv(({ envPath, store }) => {
    store.saveAuthState({ ...authState, clientSecret: 'client-secret-sentinel' });

    assert.deepEqual(store.loadAuthState(), authState);
    assert.doesNotMatch(readFileSync(envPath, 'utf8'), /client-secret-sentinel/);
    assert.throws(
      () => store.saveAuthState({ ...authState, accessToken: ['line-one', 'line-two'].join(String.fromCharCode(10)) }),
      /Invalid Tidal auth state/,
    );
  });
});

test('clears only Tidal auth state and leaves Tidal config and unrelated values intact', () => {
  withTempEnv(({ envPath, store }) => {
    writeFileSync(
      envPath,
      'OTHER_SETTING=keep\nTIDAL_CLIENT_ID=client-id\nTIDAL_AUTH_STATE="old-state"\nTIDAL_REDIRECT_URI=http://127.0.0.1:17834/callback\n',
    );

    store.clearAuthState();

    assert.equal(store.loadAuthState(), null);
    assert.deepEqual(store.loadConfig(), {
      clientId: 'client-id',
      clientSecret: null,
      redirectUri: 'http://127.0.0.1:17834/callback',
    });
    const saved = readFileSync(envPath, 'utf8');
    assert.match(saved, /OTHER_SETTING=keep/);
    assert.doesNotMatch(saved, /^TIDAL_AUTH_STATE=/m);
  });
});

test('rejects malformed auth state without exposing its contents in the error', () => {
  withTempEnv(({ envPath, store }) => {
    writeFileSync(envPath, 'TIDAL_AUTH_STATE="access-token-secret"\n');

    assert.throws(
      () => store.loadAuthState(),
      (error) => {
        assert.match(error.message, /Invalid Tidal auth state/);
        assert.doesNotMatch(error.message, /access-token-secret/);
        return true;
      },
    );
  });
});
