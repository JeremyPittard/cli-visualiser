# Tidal Spectrum TUI

Full-screen terminal spectrum display for Windows system audio. Shows a five-band peak meter, current track details, a 24-band spectrum analyzer, and a clock. Reads available metadata from Windows Now Playing and uses Vercel Labs [`tui`](https://tui-sdk.dev/) for terminal rendering.

## Requirements

- Windows with a current media session for Now Playing metadata
- Node.js 24 or newer
- Terminal with ANSI truecolor support

## Install and run

```sh
npm install
npm start
```

Run tests:

```sh
npm test
```

## Controls

| Key | Action |
| --- | --- |
| `Space` | Play or pause current media |
| `N` | Next track |
| `B` | Previous track |
| `Alt+S` | Send current track to default TIDAL playlist (TUI focused) |
| `Ctrl+P` or `/` | Open settings palette |
| `Q`, `Esc`, `Ctrl+C` | Quit |

## Settings

Open the settings palette with `Ctrl+P` or `/`. It includes one **Send to playlist** action, a TIDAL connection status under **Connected services**, censorship controls, and animation selection. Changes apply immediately and persist across launches.

Settings are saved in `%APPDATA%\tidal-spectrum-tui\settings.json`. A new install defaults to the `ridges` animation with censored-word substitutions enabled. The replacement word list remains built in; the palette does not edit it.

## TIDAL connection

1. If `.env` does not exist, copy `.env.example` to `.env`. If it already exists, ensure the three TIDAL configuration keys are set (update existing lines rather than duplicating them) and preserve unrelated entries.
2. Set `TIDAL_CLIENT_ID`, `TIDAL_CLIENT_SECRET`, and `TIDAL_REDIRECT_URI`. Register the exact loopback URI from `.env` in your TIDAL app settings; the example uses `http://127.0.0.1:17834/tidal/callback`.
3. Enable `playlists.read`, `playlists.write`, and `user.read` for the TIDAL app. Disconnect/reconnect TIDAL after changing requested scopes.
4. Start the TUI and choose **Send to playlist**. If disconnected, confirm **Connect Tidal**; login opens in your browser and the app waits for the registered loopback redirect.

`Alt+S` sends current track to the saved default playlist while the TUI is focused. Successful adds trigger a brief shader confirmation and a toast in the controls panel; the toast clears after a few seconds while keyboard shortcuts stay visible. **Send to playlist** also supports choosing a playlist for one-off sends and setting a default. TIDAL account authorization uses OAuth authorization-code + PKCE and does not send the client secret; the client secret is used only for client-credentials catalog search. The app stores it and OAuth tokens in `.env` as plaintext, per the user's temporary storage choice. `.env` is ignored by Git, but ignore rules do not encrypt it or protect it from local access/backups. Never commit or share it. **Connected services** provides disconnect; it clears saved auth tokens but keeps client configuration. Windows Credential Manager migration is deferred.

## Ridges animation

`ridges` animation shows a five-band spectral peak meter with a calibrated `-66` to `-18 dBFS` scale, Now Playing details (including genre and playback progress when Windows provides them), a 24-band spectrum analyzer (40 Hz–16 kHz), and controls. Playback progress interpolates between SMTC timeline updates while status is `PLAYING`, and resyncs on timeline changes, seeks, or pause. Codec, bitrate, file path, clipping, and source channel labels are omitted because current inputs do not provide reliable values.

`oscilloscope` animation draws a single live trace from raw audio samples in the spectrum panel. Change colors in [`src/ui/theme.js`](src/ui/theme.js); both animations use that theme.
