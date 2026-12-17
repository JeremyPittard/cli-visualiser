# Capability Map: Tidal Playlist Sending

Status: approved

| Module id | Responsibility | Depends on |
|---|---|---|
| `tidal-auth` | Store Tidal client credentials in Windows Credential Manager; authorize the Tidal account and manage access tokens | — |
| `playlist-api` | List playlists, add the current track, and create playlists only if supported by Tidal's current API | `tidal-auth` |
| `tui-playlist-controls` | Select and persist a default playlist, send with a focused-TUI hotkey, and support ad-hoc playlist selection | `playlist-api` |

Build order: `tidal-auth` → `playlist-api` → `tui-playlist-controls`

## Cross-cutting constraints

- Current-track detection remains unchanged.
- Tidal secrets and authorization tokens must not be stored in app settings JSON or committed to source control.
- Playlist creation is conditional on verified Tidal API support; otherwise, users can select existing playlists only.
- Tidal API/SDK support for OAuth, playlist listing, track addition, and playlist creation must be verified before implementation.
