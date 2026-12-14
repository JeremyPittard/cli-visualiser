# TUI layout customization

The terminal screen is drawn as a frame by `view.js` using Vercel Labs `tui`:

- `view.js` — peak-archive layout, five-band meter, spectrum bars, and status presentation
- `theme.js` — hex color palette
- `word-replacements.js` — whole-word substitution helper
- `config.json` — user settings and censored-word mappings

Edit `config.json` to choose `layout` (`peak-archive`), add or change `censoredWords`, or turn the list on or off with `useCensoredWordList`. Matching ignores case, replaces whole words, and preserves all-caps/title-case style. Customize every UI color in `theme.js`.

`src/index.js` owns audio/session state and keyboard behavior. Keep design changes in `src/ui/` so they do not touch those integrations. `tui` requires Node.js 24 or later.
