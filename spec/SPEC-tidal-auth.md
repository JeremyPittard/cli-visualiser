# Spec: Tidal Authentication and Credential Storage — V1

Status: approved; implementation in progress
Capability: `tidal-auth`  
Capability map: [`capability-map.md`](capability-map.md)

## Objective

Connect this local Windows TUI to the user's Tidal account so later capabilities can read playlists and add the current track. Use OAuth authorization-code + PKCE when user chooses **Send to playlist** while disconnected (or through a future Connected services submenu). Do not expose Connect/Disconnect Tidal as top-level settings actions. Per user's explicit decision, store Tidal configuration and OAuth tokens in the local, Git-ignored `.env` file for now; migrate to Windows Credential Manager later. For downstream public-catalog search, user approved storing the TIDAL client secret in `.env` for the client-credentials flow. `.env` values remain plaintext and must never be logged, shown in TUI, or committed.

This capability only establishes and manages authentication. Playlist browsing, selecting a default, adding tracks, and playlist creation belong to dependent capabilities.

## Tech Stack

- Node.js `>=24`, ES modules.
- Existing TUI dependency: `tui` `^0.4.1`.
- Existing tests: Node's built-in test runner.
- Temporary Tidal config, app client secret, and OAuth token storage: local `.env`, using Node.js built-ins only; no keyring dependency. Plaintext-at-rest risk explicitly accepted by user for this stage. Credential Manager migration is deferred.

## Commands

- Run TUI: `npm start`
- Run tests: `npm test`
- Build/lint: no build or lint scripts currently exist.

## Project Structure

Existing locations:

- `src/index.js` — application startup.
- `src/settings.js` — non-secret per-user settings in `%APPDATA%`.
- `src/ui/` — TUI surfaces and controls.
- `test/` — Node `node:test` tests.

Proposed auth additions, subject to project conventions during planning:

- `src/tidal/auth.js` — authentication lifecycle and provider boundary.
- `src/tidal/env-store.js` — read/update only Tidal-owned keys in `.env`, preserving unrelated content.
- `src/tidal/oauth.js` — PKCE authorization, loopback callback, token exchange/refresh.
- `src/ui/` — connection prompt/status flow; no user password prompt.
- `test/tidal-auth.test.js` — auth and env-store tests using temporary files and fakes.

## Code Style

Use existing JavaScript conventions: ES modules, named exports, camelCase, small functions, and injected dependencies where needed for tests. Keep `.env` persistence behind a narrow adapter so auth logic can be tested with temporary files.

Illustrative shape only; final signatures depend on verified Tidal OAuth support:

```js
export function createTidalAuth({ store, oauth }) {
  return {
    async connect() {
      // Read configured client ID/redirect URI, authorize through PKCE, persist tokens.
    },
  };
}
```

## Testing Strategy

Use `node:test` and fake OAuth/env-store adapters. Tests must not require real Tidal credentials, network access, or a Windows account. File tests use temporary directories only; never read the repository's existing `.env` during development.

Cover:

- Disconnected **Send to playlist** prompts for browser-based TIDAL PKCE connection; no TIDAL account password is collected in the TUI.
- Tidal configuration, client secret, and OAuth tokens are stored only in the user-approved `.env` flow, never app settings JSON or logs.
- Account authorization and token persistence follow the verified Tidal flow.
- Missing, malformed, expired, or rejected credentials produce actionable, redacted errors.
- `.env` read/write failures fail closed; never fall back to settings JSON or another file.
- Disconnect/clear removes locally stored credentials and tokens.
- Logs, rendered errors, and settings contain no client secret, access token, or refresh token.

Manual Windows check: connect with a test Tidal account, confirm Tidal values persist only in ignored `.env`, restart the app, and verify authorized state restoration. User accepts that `.env` is plaintext at rest.

## Boundaries

- **Always:** Keep Tidal tokens out of settings JSON, command-line arguments, logs, committed test fixtures, and source control. Redact auth errors. Update only app-owned `.env` keys and preserve unrelated lines. Fail closed on file errors.
- **Accepted temporary risk:** User explicitly chose plaintext `.env` storage for Tidal config, app client secret, and tokens, with later migration to Windows Credential Manager. This is not encryption; ensure `.env` remains ignored and never display or log its values.
- **Ask first:** Add dependencies or change the approved OAuth flow. Local loopback callback is approved by user.
- **Never:** Commit `.env`, print secrets/tokens, or silently fall back to settings JSON or another plaintext file.

## Success Criteria

1. A disconnected playlist-send attempt prompts for TIDAL connection and starts browser-based account authorization using configured Tidal app settings.
2. OAuth tokens are persisted in the user-approved ignored `.env`; values never appear in UI, settings, or logs.
3. Authenticated state can be restored on a later launch without exposing tokens to app settings or logs.
4. User can disconnect and clear locally stored Tidal credentials/tokens.
5. Auth and storage behavior is testable with fakes and passes `npm test` without real credentials or network access.
6. If `.env` storage or the supported Tidal authorization flow is unavailable, the app reports the problem and does not fall back to settings JSON.

## Out of Scope (Deferred)

- Playlist listing, default playlist selection, adding tracks, and ad-hoc playlist actions — handled by dependent modules.
- Playlist creation — handled by playlist capability only if current Tidal API support is verified.
- Windows Credential Manager migration (deferred).
- Global hotkeys and non-Windows credential stores.
- Managing multiple Tidal accounts.

## Sources / Research

- TIDAL authorization guide: <https://developer.tidal.com/documentation/api-sdk/api-sdk-authorization> — documents OAuth 2.1 authorization-code flow with PKCE and client-credentials token endpoints. Client-credentials flow is for client-owned resources, not user-owned playlists; later playlist search uses it only for public catalog data.
- TIDAL API reference, current spec `2026.12.16.1`: <https://tidal-music.github.io/tidal-api-reference/tidal-api-oas.json> — documents `GET /playlists`, `POST /playlists`, and `POST /playlists/{id}/relationships/items`. User's selectable scope is `playlists.write`; raw OpenAPI also lists internal `w_usr`, a documentation mismatch not treated as a user-configurable scope. Runtime write behavior remains to verify.
- TIDAL SDK authorization package docs: <https://github.com/tidal-music/tidal-sdk-web/blob/main/packages/auth/README.md> — official auth package documents user login and token refresh, but is the Web SDK; Node CLI compatibility is unverified. Device login is documented as internal-app-only.

## Open Questions

1. **Write access:** User reports the app allows `collection.read`, `collection.write`, `playlists.read`, `playlists.write`, and `user.read`; `w_usr` is not selectable. The machine-readable API reference lists `w_usr` (marked INTERNAL) alongside `playlists.write` for write operations, while marking the operations THIRD_PARTY. Treat `w_usr` as an internal/documentation mismatch, not a scope the user must configure. Resolve the public endpoint contract for `playlists.write` before claiming write support.
2. **Auth integration:** TIDAL documents authorization-code + PKCE and requires a configured redirect URI. User accepts a temporary loopback callback for the TUI; use the exact URI registered for the app and do not assume dynamic-port support. Official Web auth package's use from Node CLI remains unverified.
3. **Existing `.env`:** User approves `.env` as temporary storage. The existing file's contents were not inspected; implementation will parse only documented Tidal keys and preserve unrelated content. Do not import unknown legacy formats or migrate old keys automatically.
