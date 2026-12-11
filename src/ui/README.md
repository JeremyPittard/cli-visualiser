# TUI layout customization

The terminal screen is drawn as a frame by `view.js` using Vercel Labs `tui`:

- `view.js` — screen layout, text, spectrum bars, and status presentation
- `theme.js` — hex color palette

`src/index.js` owns audio/session state and keyboard behavior. Keep design changes in `src/ui/` so they do not touch those integrations. `tui` requires Node.js 24 or later.
