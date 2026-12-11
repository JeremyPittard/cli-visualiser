# TUI layout customization

The terminal screen is drawn as a frame by `view.js` using Vercel Labs `tui`:

- `view.js` — screen layout, text, spectrum bars, and status presentation
- `theme.js` — hex color palette
- `word-replacements.js` — whole-word substitution helper
- `config.json` — user settings and censored-word mappings

Edit `config.json` to add or change `censoredWords`, turn the list on or off with `useCensoredWordList`, or choose `animationType`. Matching ignores case, replaces whole words, and preserves all-caps/title-case style. Only `peak` animation is currently supported.

`src/index.js` owns audio/session state and keyboard behavior. Keep design changes in `src/ui/` so they do not touch those integrations. `tui` requires Node.js 24 or later.
