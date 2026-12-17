# Spec: Playlist Controls — V1

Status: approved  
Capability: `tui-playlist-controls`  
Capability map: [`capability-map.md`](capability-map.md)  
Depends on: [`SPEC-tidal-auth.md`](SPEC-tidal-auth.md), [`SPEC-playlist-api.md`](SPEC-playlist-api.md)

## Objective

Provide one clean, platform-neutral **Send to playlist** entry in the local TUI. TIDAL is the only V1 provider; design provider boundaries so other platforms can be added later without putting provider-specific actions in the main menu. User primarily runs this for personal use.

## User Flow

- Main settings menu shows **Send to playlist**; it does not show separate top-level Connect/Disconnect Tidal entries.
- If TIDAL is disconnected, selecting **Send to playlist** prompts **Connect Tidal** or **Cancel**. On successful auth, continue into send flow; cancel makes no API call.
- If connected, user can send to the saved default playlist or choose another existing playlist for a one-off send. One-off choice does not change default. Playlist picker shows a flat list of names.
- If no default exists, prompt user to pick a playlist and offer to save it as default.
- `Alt+S` sends the current track to the default playlist. Hotkey works only while TUI is focused. If no default exists, open the same playlist picker and offer to save the selection.
- If no current track exists, do not call TIDAL; show a concise status.
- Keep playback/send hotkeys visible while status messages appear as a toast in the controls panel. Clear the toast after about 3.5 seconds. After a confirmed add, show a brief shader-based send confirmation behind the toast. Duplicate skips show status but no new-send animation.
- Track lookup uses title + artist. Auto-send only one exact normalized match. For multiple or no exact matches, show candidate results and require explicit choice; never silently send a fuzzy match.
- Expose playlist creation only if the `playlist-api` capability has verified the connected app can create one. Otherwise, show existing playlists only.
- Keep disconnect available under a **Connected services** submenu, not as a top-level settings item.

## Connection Status

- Show a visible, non-secret status indicator in the TUI, such as `TIDAL: Connected` / `TIDAL: Needs connection`.
- Keep status generic enough to become `Connected services` when more providers are added.
- Never show tokens, client secret, or raw provider response.

## Persistence and Boundaries

- Persist default playlist ID/name and non-secret UI preferences in `%APPDATA%` settings JSON.
- OAuth tokens and TIDAL client secret remain in user-approved plaintext `.env` for now; Credential Manager migration is deferred.
- Current-track detection and playback controls remain unchanged.
- No global hotkeys or other providers in V1.

## Testing Strategy

- `node:test` for menu choices, connection prompt/resume/cancel, status indicator, default persistence, `Alt+S` dispatch, ad-hoc non-mutation, no-current-track, match disambiguation, and redacted status/errors.
- Inject provider/API/auth dependencies; tests use fixture tracks/playlists and never call TIDAL.
- Manual Windows verification with connected TIDAL account: connect prompt, default send with `Alt+S`, ad-hoc send, restart persistence, disconnected state, and disconnect.

## Success Criteria

1. Main menu presents one **Send to playlist** action, not provider-specific Connect/Disconnect top-level items.
2. Disconnected send prompts for TIDAL connection; successful connection continues into playlist selection/send.
3. TUI visibly indicates TIDAL connection state without secret values.
4. User can set a default playlist, send to it via focused-only `Alt+S`, or choose a different playlist ad hoc.
5. No track, no match, ambiguous match, disconnected auth, network failure, or rejected API call produces safe status and no unintended write.
6. Successful sends show a brief controls-panel shader confirmation and a toast that clears after a few seconds; keyboard controls remain visible. Duplicate skips do not claim a new send.
7. Current-track detection remains unchanged; default selection persists; `npm test` passes.

## Open Questions / Proposed Defaults

- `Alt+S` is the user-approved hotkey.
- Proposed no-default behavior: open playlist picker and offer to save selected playlist.
- Proposed matching behavior: auto-send only one exact normalized title + artist match; otherwise require explicit candidate selection.
- Future providers get added behind the generic send action; no multi-provider chooser is needed until a second provider exists.
