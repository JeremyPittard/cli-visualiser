# Spec: Tidal Authentication and Credential Storage — V1

Status: proposed  
Capability: `tidal-auth`  
Capability map: [`capability-map.md`](capability-map.md)

## Objective

Connect this local Windows TUI to the user's Tidal account so later capabilities can read playlists and add the current track. The user enters Tidal app credentials through a **Connect Tidal** item in the TUI; credentials and account authorization tokens are stored in Windows Credential Manager, not in application settings or repository files.

This capability only establishes and manages authentication. Playlist browsing, selecting a default, adding tracks, and playlist creation belong to dependent capabilities.

## Tech Stack

- Node.js `>=24`, ES modules.
- Existing TUI dependency: `tui` `^0.4.1`.
- Existing tests: Node's built-in test runner.
- Credential storage target: Windows Credential Manager. Exact Node integration and OAuth method are not selected until supported Tidal documentation and available maintained libraries are verified.

## Commands

- Run TUI: `npm start`
- Run tests: `npm test`
- Run demo: `npm run demo`
- Build/lint: no build or lint scripts currently exist.

## Project Structure

Existing locations:

- `src/index.js` — application startup.
- `src/settings.js` — non-secret per-user settings in `%APPDATA%`.
- `src/ui/` — TUI surfaces and controls.
- `test/` — Node `node:test` tests.

Proposed auth additions, subject to project conventions during planning:

- `src/tidal/auth.js` — authentication lifecycle and provider boundary.
- `src/tidal/credential-store.js` — Windows Credential Manager adapter.
- `src/ui/` — Connect Tidal interaction, with secret input masked.
- `test/tidal-auth.test.js` — auth and credential-store tests using fakes.

## Code Style

Use existing JavaScript conventions: ES modules, named exports, camelCase, small functions, and injected dependencies where needed for tests. Keep OS credential storage behind a narrow adapter so auth logic can be tested without Windows Credential Manager.

Illustrative shape only; final signatures depend on verified Tidal OAuth support:

```js
export function createTidalAuth({ credentialStore, oauthClient }) {
  return {
    async connect(credentials) {
      // Validate and persist credentials; authorize account through supported flow.
    },
  };
}
```

## Testing Strategy

Use `node:test` and fake OAuth/credential-store adapters. Tests must not require real Tidal credentials, network access, or a Windows account.

Cover:

- Connect Tidal UI prompts for credentials without echoing secret values.
- Valid credentials are stored through the OS credential-store adapter, never app settings JSON.
- Account authorization and token persistence follow the verified Tidal flow.
- Missing, malformed, expired, or rejected credentials produce actionable, redacted errors.
- Credential-store failures do not fall back to plaintext files or environment/config persistence.
- Disconnect/clear removes locally stored credentials and tokens.
- Logs, rendered errors, and settings contain no client secret, access token, or refresh token.

Manual Windows check: connect with a test Tidal account, confirm credentials appear only in Windows Credential Manager, restart the app, and verify authenticated state can be restored without re-entering secrets.

## Boundaries

- **Always:** Keep client credentials and authorization tokens out of settings JSON, command-line arguments, logs, test fixtures committed with real values, and source control. Mask secret entry. Redact auth errors. Use the OS credential store; fail closed if unavailable.
- **Ask first:** Add a dependency for Windows credential storage or OAuth; introduce a local OAuth callback server or other browser-mediated flow; support non-Windows credential stores; change the Tidal authorization flow.
- **Never:** Persist secrets as plaintext, print them to terminal output, commit them, or silently fall back to `.env`/JSON when secure storage fails.

## Success Criteria

1. A **Connect Tidal** item is available in the TUI and starts a guided credential/account-authorization flow.
2. Secret input is not echoed, and credentials/tokens are stored only in Windows Credential Manager.
3. Authenticated state can be restored on a later launch without exposing tokens to app settings or logs.
4. User can disconnect and clear locally stored Tidal credentials/tokens.
5. Auth and storage behavior is testable with fakes and passes `npm test` without real credentials or network access.
6. If secure storage or the supported Tidal authorization flow is unavailable, the app reports the problem and does not store secrets insecurely.

## Out of Scope (Deferred)

- Playlist listing, default playlist selection, adding tracks, and ad-hoc playlist actions — handled by dependent modules.
- Playlist creation — handled by playlist capability only if current Tidal API support is verified.
- Global hotkeys and non-Windows credential stores.
- Managing multiple Tidal accounts.

## Open Questions

1. **Tidal feasibility:** Which current official Tidal API/OAuth flow supports account authorization and the later playlist operations? Which maintained SDK, if any, is suitable? Verify before implementation; do not assume playlist creation is supported.
2. **Existing credentials:** Repository contains a tracked `.env` file whose contents were not inspected. Confirm whether it contains Tidal credentials and whether V1 must migrate them. If live credentials were committed, rotate them and remove them from Git history.
3. **Credential-store integration:** Select and review a maintained Windows Credential Manager integration after verifying its API, maintenance status, and install scripts.
