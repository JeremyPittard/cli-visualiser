# Capability Map: Tidal Playlist Sending

Status: approved

| Module id | Responsibility | Depends on |
|---|---|---|
| `tidal-auth` | Authorize the Tidal account and manage user tokens; temporarily store Tidal config, app client secret, and tokens in ignored `.env` per user decision, with Credential Manager migration deferred | — |
| `playlist-api` | Search TIDAL's public catalog for the current track, list user playlists, add tracks, and create playlists only if supported by the user's app permissions | `tidal-auth` |
| `tui-playlist-controls` | Provide generic Send to playlist action, connection prompt/status, default playlist, focused-TUI `Alt+S`, and ad-hoc selection; TIDAL is first provider | `playlist-api` |

Build order: `tidal-auth` → `playlist-api` → `tui-playlist-controls`

## Cross-cutting constraints

- Current-track detection remains unchanged.
- Tidal secrets and authorization tokens must not be stored in app settings JSON or committed to source control. User explicitly accepts plaintext `.env` storage temporarily; Credential Manager migration is deferred.
- Playlist creation is conditional on verified Tidal API support; otherwise, users can select existing playlists only.
- Tidal API/SDK support for OAuth, playlist listing, track addition, and playlist creation must be verified before implementation.
