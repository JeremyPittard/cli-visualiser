# Spec: TIDAL Playlist API — V1

Status: approved  
Capability: `playlist-api`  
Capability map: [`capability-map.md`](capability-map.md)  
Depends on: [`SPEC-tidal-auth.md`](SPEC-tidal-auth.md)

## Objective

Provide a small TIDAL API client that searches the public catalog for the Windows Now Playing track, lists the authorized user's playlists, and adds a selected TIDAL track to a selected playlist. Current-track detection remains unchanged. Playlist creation stays conditional on the user's app being able to call the documented create endpoint.

## API and Auth Design

- Use Node built-in `fetch`; no new dependency.
- Base URL: `https://openapi.tidal.com/v2`; JSON:API media type `application/vnd.api+json`.
- Playlist list/add use the user authorization token from `createTidalAuth().getAccessToken()`.
- Catalog search uses TIDAL client-credentials flow with `TIDAL_CLIENT_ID` and user-approved `TIDAL_CLIENT_SECRET` from `.env`. Keep this token in memory only; never log it or store it.
- Request only public app scopes already selected by the user: `playlists.read`, `playlists.write`, and `user.read`. Do not request internal scopes such as `w_usr` or `r_usr` from the user.

## Operations

- List the user's playlists with `GET /playlists?filter[owners.id]=me`, following same-origin cursors. Return a flat `{ id, name }` list; do not request folder hierarchy.
- Search with `GET /searchResults?filter[query]=<title artist>&include=tracks.artists` using client credentials. Normalize candidate track id, title, and artist names. Do not select from untrusted API fields without validation.
- Add one track with `POST /playlists/{playlistId}/relationships/items`, JSON:API payload `{ data: [{ id: trackId, type: "tracks" }], meta: { onDuplicates: "SKIP" } }`.
- The current API reference also documents `POST /playlists` for creation. Expose creation only after a real account test confirms the user's public app can use it; otherwise, existing playlists remain supported.

## Track Matching

- Query catalog with current track title and artist.
- Normalize case, Unicode composition, and surrounding/repeated whitespace for comparisons.
- Automatically resolve only one exact title + artist match. Return multiple candidates for explicit user selection; return no-match state when none match. Never add a merely similar result silently.
- Do not use album title as a hard match constraint because Windows metadata may omit or vary album values.

## Errors and Safety

- No tokens or client secret in API logs, user-visible errors, test fixtures, settings JSON, or repository files.
- Use bounded request timeouts; normalize HTTP/API failures to actionable, redacted errors.
- Do not retry a playlist write after an ambiguous timeout. Report uncertain outcome; `onDuplicates: SKIP` reduces duplicate additions when user retries.
- No fallback to `.env` for user access tokens beyond the approved auth store; no fallback to settings JSON.

## Testing Strategy

- `node:test` with injected fetch, auth, and env config adapters.
- Cover URL/query encoding, JSON:API request shapes, cursor pagination, candidate matching, duplicate-skip behavior, malformed responses, HTTP errors, timeout, and redaction.
- No live `.env`, real TIDAL credentials, or external network in automated tests.
- Manual Windows verification with the user's connected test account required before claiming playlist operations work.

## Success Criteria

1. User's playlists can be listed as a flat list of names/IDs.
2. Catalog search returns validated track candidates for current Windows metadata without changing current-track detection.
3. Adding a selected track uses the documented JSON:API relationship operation and safe duplicate handling.
4. Ambiguous or missing matches never silently add the wrong track.
5. Playlist creation is exposed only if the user's app can successfully create one; otherwise, it remains unavailable.
6. Errors and logs never expose client secret or tokens; `npm test` passes.

## Boundaries

- **Always:** Use user token for user-owned playlist operations and app token only for public catalog search. Keep `.env` plaintext risk explicit; do not inspect the existing file during agent work.
- **Ask first:** Expand OAuth scopes, add dependencies, or change auth storage.
- **Never:** Request `w_usr`/`r_usr` as user-selectable scopes, silently choose an ambiguous track, or attempt undocumented permission workarounds.

## Sources / Research

- TIDAL API reference, current spec `2026.12.16.1`: <https://tidal-music.github.io/tidal-api-reference/tidal-api-oas.json> — documents `GET /playlists`, `GET /searchResults`, `POST /playlists/{id}/relationships/items`, and `POST /playlists`.
- TIDAL authorization guide: <https://developer.tidal.com/documentation/api-sdk/api-sdk-authorization> — documents client-credentials for client-owned/public resources and authorization-code + PKCE for user-owned resources.

## Open Questions

1. The machine-readable OpenAPI lists internal `w_usr`/`r_usr` beside public playlist scopes. User reports internal scopes are not needed/selectable. Do not request them; test playlist writes with public scopes and fail cleanly if denied.
2. User-approved catalog search uses the app client secret from `.env`; `.env` remains plaintext until the planned Credential Manager migration.
