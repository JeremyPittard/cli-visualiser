# Implementation Plan: TIDAL Playlist Sending — V1

Specs: [`SPEC-tidal-auth.md`](../spec/SPEC-tidal-auth.md), [`SPEC-playlist-api.md`](../spec/SPEC-playlist-api.md), [`SPEC-tui-playlist-controls.md`](../spec/SPEC-tui-playlist-controls.md)  
Capabilities: `tidal-auth` → `playlist-api` → `tui-playlist-controls`

## Overview

Complete TIDAL playlist sending in three stages: auth foundation (implemented), API client (catalog search plus user playlist list/add), and generic TUI send controls. Use the existing authorization-code + PKCE flow and a temporary loopback callback. User explicitly accepts plaintext `.env` storage for Tidal config, app client secret, and tokens until later Credential Manager migration. Keep current-track detection unchanged.

No new dependencies needed. Never inspect the existing `.env` during agent work; runtime code may read/write documented Tidal keys and must preserve unrelated lines.

## Architecture Decisions

- Use the user-approved local `.env` for Tidal config, app client secret, and tokens temporarily; plaintext risk accepted. Keep unrelated preferences in `%APPDATA%` JSON only.
- Keep Tidal OAuth/provider logic separate from the `.env` adapter, with injectable adapters for tests.
- Provide one generic **Send to playlist** action. If Tidal is disconnected, prompt to connect, then resume the send flow. Tidal is the first provider; avoid a multi-provider framework until another provider exists.
- TIDAL's official API reference documents OAuth authorization-code + PKCE and playlist read/write/create endpoints. Its machine-readable security declarations list `playlists.write` and `w_usr` for write operations; `w_usr` is marked INTERNAL, while the operations are marked THIRD_PARTY. User reports `w_usr` is not selectable in the app dashboard. Treat this as a documentation mismatch, not a scope the user must configure; verify the public endpoint contract for the selectable `playlists.write` scope.
- User OAuth uses PKCE with client ID/code/verifier and no client secret. Public catalog search uses a separate client-credentials token from `TIDAL_CLIENT_ID`/`TIDAL_CLIENT_SECRET`; keep that token in memory only.
- User approved a temporary loopback callback and `.env` persistence; no credential-store dependency is needed now. TIDAL's documented PKCE exchange uses client ID/code/verifier; no client secret is requested.
- `.env` is plaintext, currently Git-ignored, and user approved it for this stage. Agent must not inspect its existing contents; app reads only documented Tidal keys and preserves unrelated lines.
- If the required write scopes cannot be granted to this app, stop and revise the feature spec rather than implementing an unsupported or insecure workaround.

## Feasibility Findings

- TIDAL authorization guide documents OAuth 2.1 authorization-code flow with PKCE. Client-credentials flow is for client-owned resources, not user-owned playlists.
- The current TIDAL API reference (`2026.12.16.1`) lists `GET /playlists`, `POST /playlists`, and `POST /playlists/{id}/relationships/items`. Read uses `playlists.read`; writes require `playlists.write` plus `w_usr`.
- The same reference maps `playlists.write` to THIRD_PARTY and `w_usr` to INTERNAL, but marks playlist-write operations' required access tier as THIRD_PARTY. User reports allowed scopes are `collection.read`, `collection.write`, `playlists.read`, `playlists.write`, and `user.read`; `w_usr` is not selectable. Do not ask the user to enable `w_usr`; resolve the mismatch against TIDAL's user-facing scope/API documentation.
- Official TIDAL SDK links surface Web, iOS, and Android SDKs; the Web auth package's use from a Node CLI is unverified. Its docs state device login is only for internally developed apps; direct PKCE with Node built-ins avoids SDK dependency.
- Tidal account password is entered only on TIDAL's HTTPS login page in the browser; app collects no password in the TUI.
- User approved storing `TIDAL_CLIENT_SECRET` in `.env` for client-credentials catalog search. Keep catalog token in memory; use user OAuth token for user-owned playlist actions.
- `Alt+S` is the approved focused-TUI send hotkey. Default playlist metadata is non-secret and belongs in `%APPDATA%` settings JSON.

Sources:
- <https://developer.tidal.com/documentation/api-sdk/api-sdk-authorization>
- <https://tidal-music.github.io/tidal-api-reference/tidal-api-oas.json>
- <https://github.com/tidal-music/tidal-sdk-web/blob/main/packages/auth/README.md>
- Local Node 24 API: `node:util` `parseEnv` and built-in `node:http`, `node:crypto`, and `fetch` (implementation uses no added dependency).

## Task List

### Phase 1: Feasibility and design decisions

1. Verify Tidal official OAuth and API support for the required account authorization; document supported flow, token refresh/revocation, constraints, and URLs. Confirm whether an SDK is necessary or a supported direct API client is sufficient.
2. Auth persistence and PKCE TUI flow are implemented with Node built-ins; no credential-store dependency. Playlist and generic send UI are planned in Phases 5–6.

### Checkpoint: Feasibility gate

- Official Tidal path supports user authorization required for downstream playlist access.
- `.env` persistence tests pass using temporary files; existing repository `.env` remains unread by the agent.
- User approved `.env` plaintext storage and loopback PKCE callback; no new dependency is required.
- If any gate fails, update the spec and stop before implementation.

### Phase 2: `.env` auth foundation

3. Define auth and `.env` store contracts plus fake-backed tests. Specify consistent redacted auth errors and connect/disconnect outcomes.
4. Implement `.env` Tidal-state adapter and tests. Store/retrieve/delete auth state; update only app-owned keys, preserve unrelated content, and fail closed on errors. Never fall back to settings JSON.

### Checkpoint: Storage foundation

- `.env` store contract tests pass with temporary files.
- Windows check confirms the real `.env` remains ignored and values stay out of app settings/logs.
- `npm test` passes.

### Phase 3: Account authorization and TUI flow

5. Implement Tidal auth lifecycle using verified PKCE behavior: authorize account, restore state, refresh tokens, and clear app-owned `.env` keys. Test success, rejection, expiry/refresh, and redaction with fakes.
6. Add the Connect Tidal TUI interaction with connection status, progress, success, disconnect, and actionable failure states. Do not display tokens or raw auth errors.
7. Wire auth startup/connection state into `src/index.js`; ensure no automatic playlist sends, secrets in settings, or secret-bearing error text.

### Checkpoint: Auth flow

- Connect, restore, and disconnect flows work with fakes.
- Tokens and client credentials do not appear in UI output, settings, or captured logs/errors.
- TUI is usable with auth available, unavailable, and disconnected.
- `npm test` passes.

### Phase 4: Windows verification and documentation

8. Run manual Windows integration with a test Tidal account, confirm ignored `.env` persistence and restart restoration, and update README with setup, disconnect, plaintext-risk warning, and troubleshooting. Do not expose credentials in docs or test fixtures.

### Checkpoint: Auth foundation

- Auth specs pass automated tests and user confirmed Tidal connection succeeds.
- `.env` remains ignored; no secret values added to Git.

### Phase 5: Playlist API

9. Extend `.env` config adapter to read `TIDAL_CLIENT_SECRET`; add tests using temporary files. Never read the repository's `.env` during agent work.
10. Implement a client-credentials token provider for catalog search and Tidal JSON:API client with injected fetch. Test Basic auth form, timeout, token caching, and redaction.
11. Implement catalog search, flat playlist listing, and playlist add. Search by current title+artist; normalize Tidal JSON:API resources; follow same-origin cursors; use `onDuplicates: SKIP`. Test exact match, ambiguity, no match, pagination, and API errors.
12. Verify list/add against user's connected Tidal account. If public scopes receive 403, stop and report a redacted error; do not request internal scopes or invent a workaround. Keep playlist creation hidden unless a real account test confirms it works.

### Checkpoint: Playlist API

- API unit tests pass; no live credentials/network in automated suite.
- Manual Tidal test can list playlists, find current track, and add exactly one selected track.
- No token/client secret appears in logs, settings, or rendered status.

### Phase 6: Playlist TUI controls

13. Replace disabled placeholder and top-level Connect/Disconnect entries with a generic **Send to playlist** flow. Prompt for Tidal connection when disconnected and resume send flow after success; show connection status.
14. Add default playlist selection/persistence and ad-hoc playlist selection. `Alt+S` sends current track to default only while TUI is focused; if no default, open picker and offer to save selection.
15. Add safe track disambiguation UI: auto-send only one exact normalized title+artist match; require user choice for multiple/no exact match. Show a brief shader confirmation only after an actual add; keep ad-hoc choice from changing default.
16. Document setup, `TIDAL_CLIENT_SECRET` plaintext risk, redirect URI, hotkey, default/ad-hoc behavior, disconnect, and API permission limits.

### Checkpoint: Complete

- Auth, playlist API, and TUI control specs pass.
- Full test suite passes; Windows manual send/default/ad-hoc checks recorded.
- Current-track detection and playback controls remain unchanged.
- `.env` stays ignored; no credentials/tokens committed.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| TIDAL may reject playlist calls despite selectable public scopes | High | Test with user's connected account; report 403 without requesting internal scopes or inventing workarounds. |
| `.env` stores app client secret and OAuth tokens as plaintext | High | User explicitly accepts temporarily; keep file ignored, never log/render values, document migration to Credential Manager. |
| Existing `.env` may contain unrelated values | Medium | Agent does not inspect it; runtime adapter updates only documented Tidal keys and preserves other lines. |
| Tidal auth errors may contain tokens or provider details | Medium | Normalize/redact errors and test logs/rendered output with sentinel secrets. |

## Open Questions

- Validate list/add behavior with user's connected account. OpenAPI includes internal `r_usr`/`w_usr` alongside third-party scopes, but user reports these are not selectable; do not request them or invent workarounds. Report 403 faithfully.
- Add `TIDAL_CLIENT_SECRET` to documented `.env` config for client-credentials catalog search. Existing file contents remain uninspected; runtime code updates only documented Tidal keys.
