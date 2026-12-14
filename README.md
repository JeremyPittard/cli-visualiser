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
  "layout": "peak-archive",
  "censoredWords": {
    "word": "replacement"
  }
}
```

- `useCensoredWordList`: enables or disables substitutions in displayed track, artist, and album text. Defaults to `true`.
- `censoredWords`: maps whole words to replacement text. Matching ignores case and preserves uppercase/title case where possible.
- `layout`: selects meter layout. Currently supports `"peak-archive"`.

## Layout

`peak-archive` layout shows a five-band spectral peak meter with a calibrated `-66` to `-18 dBFS` scale, Now Playing details (including genre and playback progress when Windows provides them), a 24-band spectrum analyzer (40 Hz–16 kHz), and controls. Playback progress interpolates between SMTC timeline updates while status is `PLAYING`, and resyncs on timeline changes, seeks, or pause. Codec, bitrate, file path, clipping, and source channel labels are omitted because current inputs do not provide reliable values. Change palette in [`src/ui/theme.js`](src/ui/theme.js); all UI colors come from that theme.
