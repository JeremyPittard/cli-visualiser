# Tidal Spectrum TUI

Full-screen terminal spectrum meter for Windows system audio. Shows current track details, a 24-band spectrum meter, and a clock. Reads track metadata from Windows Now Playing and uses Vercel Labs [`tui`](https://tui-sdk.dev/) for terminal rendering.

## Requirements

- Windows with a current media session for Now Playing metadata
- Node.js 24 or newer
- Terminal with ANSI support

## Install and run

```sh
npm install
npm start
```

Run synthetic demo mode without audio capture or a Windows media session:

```sh
npm run demo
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
| `Q`, `Esc`, `Ctrl+C` | Quit |

Media controls are inactive in demo mode.

## Configuration

Edit [`config.json`](config.json) and restart the app to apply changes.

```json
{
  "useCensoredWordList": true,
  "censoredWords": {
    "word": "replacement"
  },
  "animationType": "vu"
}
```

- `useCensoredWordList`: enables or disables substitutions in displayed track, artist, and album text. Defaults to `true`.
- `censoredWords`: maps whole words to replacement text. Matching ignores case and preserves uppercase/title case where possible.
- `animationType`: `"peak"` renders spectrum bars with held peak markers; `"vu"` renders a single analog RMS needle dial; `"ecg"` renders an ECG-style trace of frequency bands (audio spectrum, not heart data).

## Layout

Track, artist, and album appear at top left; local 24-hour clock sits at top right. Spectrum meter fills space below. Press `Q` to quit.
