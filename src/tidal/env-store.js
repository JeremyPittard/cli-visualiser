import {
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ENV_PATH = fileURLToPath(new URL('../../.env', import.meta.url));
const AUTH_STATE_KEY = 'TIDAL_AUTH_STATE';
const ASSIGNMENT_LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function isAuthState(value) {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.accessToken === 'string' &&
    value.accessToken.length > 0 &&
    !/[\r\n']/.test(value.accessToken) &&
    typeof value.refreshToken === 'string' &&
    value.refreshToken.length > 0 &&
    !/[\r\n']/.test(value.refreshToken) &&
    Number.isFinite(value.expiresAt);
}

function normalizeAuthState(value) {
  return {
    accessToken: value.accessToken,
    refreshToken: value.refreshToken,
    expiresAt: value.expiresAt,
  };
}

function readEnvFile(envPath) {
  try {
    return readFileSync(envPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw new Error('Could not read Tidal configuration from .env');
  }
}

function closingQuoteIndex(value, quote) {
  let escaped = false;
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (escaped) {
      escaped = false;
    } else if (character === '\\') {
      escaped = true;
    } else if (character === quote) {
      return index;
    }
  }
  return -1;
}

function openQuote(value) {
  const trimmed = value.trimStart();
  const quote = trimmed[0];
  if (!['"', "'", '`'].includes(quote)) return null;
  return closingQuoteIndex(trimmed.slice(1), quote) === -1 ? quote : null;
}

function replaceAuthStateLine(contents, serializedState) {
  const newline = contents.includes('\r\n') ? '\r\n' : '\n';
  const lines = contents.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  const retained = [];
  let multilineQuote = null;

  for (const line of lines) {
    if (multilineQuote) {
      retained.push(line);
      if (closingQuoteIndex(line, multilineQuote) !== -1) multilineQuote = null;
      continue;
    }

    const assignment = line.match(ASSIGNMENT_LINE);
    if (!assignment) {
      retained.push(line);
      continue;
    }

    const [, key, value] = assignment;
    const quote = openQuote(value);
    if (key === AUTH_STATE_KEY) {
      if (quote) throw new Error('Invalid Tidal auth state in .env');
      continue;
    }

    retained.push(line);
    multilineQuote = quote;
  }

  if (serializedState !== null) {
    retained.push(`${AUTH_STATE_KEY}='${serializedState}'`);
  }
  return retained.length ? `${retained.join(newline)}${newline}` : '';
}

function writeEnvFile(envPath, contents) {
  const temporaryPath = `${envPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    mkdirSync(dirname(envPath), { recursive: true });
    writeFileSync(temporaryPath, contents, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    renameSync(temporaryPath, envPath);
  } catch {
    try {
      unlinkSync(temporaryPath);
    } catch {}
    throw new Error('Could not save Tidal configuration to .env');
  }
}

export function createTidalEnvStore(envPath = DEFAULT_ENV_PATH) {
  function readValues() {
    return parseEnv(readEnvFile(envPath));
  }

  function loadAuthState() {
    const serialized = readValues()[AUTH_STATE_KEY];
    if (serialized === undefined) return null;

    let state;
    try {
      state = JSON.parse(serialized);
    } catch {
      throw new Error('Invalid Tidal auth state in .env');
    }
    if (!isAuthState(state)) throw new Error('Invalid Tidal auth state in .env');
    return normalizeAuthState(state);
  }

  return {
    loadConfig() {
      const values = readValues();
      return {
        clientId: values.TIDAL_CLIENT_ID?.trim() || null,
        clientSecret: values.TIDAL_CLIENT_SECRET?.trim() || null,
        redirectUri: values.TIDAL_REDIRECT_URI?.trim() || null,
      };
    },
    loadAuthState,
    saveAuthState(state) {
      if (!isAuthState(state)) throw new TypeError('Invalid Tidal auth state');
      const contents = readEnvFile(envPath);
      const updated = replaceAuthStateLine(
        contents,
        JSON.stringify(normalizeAuthState(state)),
      );
      writeEnvFile(envPath, updated);
    },
    clearAuthState() {
      const contents = readEnvFile(envPath);
      const updated = replaceAuthStateLine(contents, null);
      if (updated !== contents) writeEnvFile(envPath, updated);
    },
  };
}
