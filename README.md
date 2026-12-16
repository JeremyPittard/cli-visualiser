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
| `Ctrl+P` or `/` | Open settings palette |
| `Q`, `Esc`, `Ctrl+C` | Quit |

Media controls are inactive in demo mode.

## Settings

Open the settings palette with `Ctrl+P` or `/`. Left/Right cycles censored-word substitutions and the current animation; Enter toggles censorship or opens a searchable animation list. The top-level palette also shows a faded `Send to playlist (coming soon)` item. Changes apply immediately and persist across launches.

Settings are saved in `%APPDATA%\tidal-spectrum-tui\settings.json`. A new install defaults to the `ridges` animation with censored-word substitutions enabled. The replacement word list remains built in; the palette does not edit it.

## Ridges animation

`ridges` animation shows a five-band spectral peak meter with a calibrated `-66` to `-18 dBFS` scale, Now Playing details (including genre and playback progress when Windows provides them), a 24-band spectrum analyzer (40 Hz–16 kHz), and controls. Playback progress interpolates between SMTC timeline updates while status is `PLAYING`, and resyncs on timeline changes, seeks, or pause. Codec, bitrate, file path, clipping, and source channel labels are omitted because current inputs do not provide reliable values.

`oscilloscope` animation draws a single live trace from raw audio samples in the spectrum panel. Change colors in [`src/ui/theme.js`](src/ui/theme.js); both animations use that theme.
