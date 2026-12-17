# TIDAL Playlist Sending V1 — Task List

Source plan: [`plan.md`](plan.md)  
Specs: [`../spec/SPEC-tidal-auth.md`](../spec/SPEC-tidal-auth.md), [`../spec/SPEC-playlist-api.md`](../spec/SPEC-playlist-api.md), [`../spec/SPEC-tui-playlist-controls.md`](../spec/SPEC-tui-playlist-controls.md)

## Phase 1: Feasibility and design decisions

- [ ] **Task 1: Finish TIDAL auth/API verification**
  - Official docs support authorization-code + PKCE and document playlist read/create/add endpoints.
  - User's selectable scopes include `playlists.read`, `playlists.write`, and `user.read`; `w_usr` is not selectable. Treat raw OpenAPI's `w_usr` requirement as an internal/documentation mismatch, not a scope the user must configure.
  - User confirmed browser authorization succeeds. Runtime playlist-list/add behavior still needs validation; raw OpenAPI's internal-scope annotations are not grounds to request unavailable scopes or invent a workaround.
  - Sources: [TIDAL authorization guide](https://developer.tidal.com/documentation/api-sdk/api-sdk-authorization), [TIDAL API reference](https://tidal-music.github.io/tidal-api-reference/tidal-api-oas.json).

- [x] **Task 2: Choose temporary secret storage and OAuth callback**
  - User explicitly chose local `.env` plaintext storage for now; Credential Manager migration deferred.
  - User approved browser-based authorization-code + PKCE with a temporary loopback callback.
  - No credential-store package is needed now. TIDAL's PKCE exchange uses client ID/code/verifier. User approved `TIDAL_CLIENT_SECRET` in `.env` for client-credentials catalog search.
  - `.env` remains plaintext. Keep it ignored; never log/render values. Agent must not inspect current `.env` contents. App implementation may read/write documented Tidal keys and must preserve unrelated lines.

## Phase 2: `.env` auth foundation

- [x] **Task 3: Define auth-state storage contract with tests first**
  - Test load/save/clear with temporary files only; preserve unrelated `.env` lines; malformed or inaccessible file fails closed.
  - Keep tokens out of settings JSON and process logs.
  - Files: `src/tidal/env-store.js`, `test/tidal-env-store.test.js`.

- [x] **Task 4: Implement PKCE OAuth lifecycle**
  - Use Node built-ins; validate `state`; bind callback only to loopback (`127.0.0.1`, `localhost`, or `::1`); exchange and refresh tokens; redact provider errors; persist updated state in `.env`.
  - Use exact registered redirect URI; no dynamic-port assumption.
  - Test with injected fetch/browser adapters plus real local-loopback callback tests; no real credentials or external network.
  - Files: `src/tidal/oauth.js`, `src/tidal/auth.js`, `test/tidal-auth.test.js`.

## Phase 3: TUI integration

- [x] **Task 5: Add Connect/Disconnect Tidal controls**
  - Add TUI connect status/progress/success/failure states; no tokens or raw auth errors in UI.
  - Keep current-track detection unchanged; no playlist actions in this auth slice.
  - Files: `src/ui/settings-palette.js`, `src/index.js`, focused tests.

## Phase 4: Verification and docs

- [ ] **Task 6: Verify and document**
  - Run `npm test`; verify `.env` ignore status without reading its contents; test Windows browser callback and restart restore with user's test account.
  - README documents Tidal scopes, redirect URI setup, plaintext `.env` risk, disconnect, and later Credential Manager migration.
  - Do not commit `.env` or real credentials.

## Checkpoints

- [x] `.env` store tests pass using temp files.
- [x] OAuth flow tests pass; callback uses state + PKCE and loopback-only binding.
- [x] UI actions expose only safe statuses/errors, not token values.
- [x] `npm test` passes.
- [x] User confirmed TIDAL browser authorization succeeds.
- [x] User approved playlist API/control specs and client-secret catalog-search approach.
- [ ] Manually validate playlist list/add with public scopes before claiming runtime support.

## Phase 5: Playlist API

- [x] **Task 7: Extend Tidal env configuration for catalog search**
  - Load only `TIDAL_CLIENT_SECRET` in addition to existing documented Tidal keys; preserve unrelated `.env` lines.
  - Test using temp env files; never inspect repository `.env`.
  - Files: `src/tidal/env-store.js`, `test/tidal-env-store.test.js`.

- [x] **Task 8: Add client-credentials catalog search**
  - Request/cache catalog token in memory; use it only for `GET /searchResults` and never persist/log it.
  - Search title + artist; normalize Tidal track candidates and redact errors.
  - Files: `src/tidal/client-token.js`, `src/tidal/playlist-api.js`, `test/tidal-playlist-api.test.js`.

- [x] **Task 9: List playlists and add tracks**
  - Use user OAuth token; list owned playlists as a flat list; add tracks with JSON:API and `onDuplicates: SKIP`.
  - Test malformed responses, pagination, 403/429/timeouts, no-match/ambiguous-match, and no retry after uncertain writes.
  - Files: `src/tidal/playlist-api.js`, focused tests.

## Phase 6: Playlist TUI controls

- [x] **Task 10: Replace auth-only menu with generic Send to playlist flow**
  - One top-level send action; prompt to connect Tidal when disconnected and resume after successful PKCE.
  - Show non-secret Tidal connection state in UI; keep disconnect under Connected services.
  - Files: `src/ui/settings-palette.js`, `src/index.js`, focused tests.

- [x] **Task 11: Add default/ad-hoc playlist selection and Alt+S**
  - Persist default playlist ID/name in settings JSON; `Alt+S` sends only while TUI is focused.
  - Ad-hoc choice must not change default; ambiguous/no exact track match requires user choice. Show a brief shader confirmation only after an actual add.
  - Files: `src/settings.js`, `src/ui/settings-palette.js`, `src/index.js`, tests.

- [ ] **Task 12: Manual Windows verification and docs**
  - Verify connection prompt/status, list/add, default hotkey, ad-hoc send, disconnect, and restart persistence with the user's account.
  - Update README and `src/ui/README.md`; creation remains hidden unless actual permission is verified.
  - Never read `.env` through agent tools or commit real credentials.
