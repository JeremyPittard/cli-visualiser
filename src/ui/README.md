# TUI layout customization

The terminal screen is drawn by `view.js` using Vercel Labs `tui`:

- `view.js` — ridges and oscilloscope animations, five-band meter, and status presentation
- `settings-palette.js` — searchable in-app settings palette
- `theme.js` — hex color palette shared by the app and palette
- `word-replacements.js` — built-in whole-word substitution helper

Open settings with `Ctrl+P` or `/`. The palette cycles censored-word substitutions and the current animation with Left/Right. Enter toggles censorship or opens a searchable animation list. Top-level palette includes one generic **Send to playlist** action and a **Connected services** status row. Disconnected sends prompt Tidal browser authorization. `Alt+S` sends to the saved default playlist while the TUI is focused. Changes apply immediately and persist in a per-user JSON file under `%APPDATA%\tidal-spectrum-tui\settings.json`; the replacement mapping remains built in. Matching ignores case, replaces whole words, and preserves all-caps/title-case style.

`src/index.js` owns audio/session state and keyboard behavior. Keep design changes in `src/ui/` so they do not touch those integrations. `tui` requires Node.js 24 or later.
