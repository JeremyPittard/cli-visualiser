---
title: "Live Settings Palette and Oscilloscope Animation - Plan"
type: feat
date: "2026-12-17"
topic: live-settings-oscilloscope
execution: code
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
---
# Live Settings Palette and Oscilloscope Animation - Plan

## Goal Capsule

- **Objective:** Users change playback display settings without restarting the app.
- **Means:** Add a keyboard command palette and a second spectrum animation, with preferences saved between launches.
- **Product authority:** User choices in this brief govern palette scope, defaults, and animation behavior.
- **Open blockers:** None.

## Product Contract

### Summary

Add a searchable command palette for live censorship and animation controls. Offer `ridges` and an oscilloscope animation, apply changes immediately, and persist preferences in per-user JSON.

### Problem Frame

Changing `config.json` currently requires restarting the terminal app. That interrupts playback for settings that should change while the app is running.

### Key Decisions

- **Per-user JSON preferences** (session-settled: user-approved — chosen over SQLite because the preference set is small). Governs R5.
- **Ridges default.** Governs R6.
- **Built-in censor mappings.** Governs R2.

### Requirements

**Palette and preferences**

- R1. Users can open a searchable keyboard command palette from the main screen, styled with existing app colors and a Finder-style command list.
- R2. The palette lets users cycle the built-in censored-word setting between On and Off with Left/Right and toggle it with Enter, without editing the mapping.
- R3. The palette shows one animation control; Left/Right cycles the current choice, and Enter opens a searchable animation list.
- R4. Palette changes affect the running display immediately without requiring an app restart.
- R5. The app removes the project-level config file and persists user-selected settings between launches in a per-user JSON preferences file.
- R6. When no saved preferences exist, the app starts with `ridges` selected and censored-word substitutions enabled.

**Spectrum animations**

- R7. The animation list offers `ridges` and `oscilloscope`.
- R8. The oscilloscope animation draws one live trace from raw audio samples in the spectrum display area, using the existing spectrum color theme.
- R9. The top-level palette shows a faded `Send to playlist (coming soon)` item that does not perform an action.

### Key Flows

- F1. **Toggle censorship:** The user opens the palette from the main screen, searches for censored-word substitutions, and toggles or cycles them. The display updates immediately, and the preference is saved for the next launch. **Covers R1, R2, R4, R5.**
- F2. **Choose animation:** The user moves to the animation control and cycles choices with Left/Right, or presses Enter to search and select an animation. **Covers R3, R4, R7.**
- F3. **View oscilloscope:** The user selects `oscilloscope` while audio is active. The spectrum display changes from ridges to a live raw-sample trace. **Covers R4, R7, R8.**
- F4. **Preview playlist action:** The user searches for and selects the top-level playlist item. The item remains unavailable and performs no action. **Covers R9.**

### Acceptance Examples

- AE1. **Covers R4, R5, R7, R8.** Given the app is running with `ridges` selected, when the user selects `oscilloscope`, the trace appears without restarting and remains selected after relaunch.
- AE2. **Covers R2, R4–R6.** Given censored-word substitutions are enabled, when the user toggles them off, displayed track text returns to its original wording immediately and remains uncensored after relaunch.
- AE3. **Covers R3, R4, R7.** Given the settings palette is open, when the user highlights the animation control and presses Left or Right, the selected animation changes immediately; when the user presses Enter, the palette shows a searchable list of animations.
- AE4. **Covers R2, R4, R5.** Given censorship is enabled, when the user highlights its control and presses Left or Right, censorship toggles immediately and the choice persists after relaunch.
- AE5. **Covers R9.** Given the top-level palette is open, when the user selects `Send to playlist (coming soon)`, the item remains faded and no playlist action occurs.

### Scope Boundaries

- Custom censor mapping management remains out of scope (R2).
- SQLite-backed preferences are out of scope.
- Playlist delivery behavior is out of scope; the palette entry is a disabled placeholder.
- The palette is not a general command or file finder.

### Dependencies / Assumptions

- The existing censor-word mapping and enabled-by-default behavior remain unchanged.

### Sources / Research

- `src/settings.js` loads per-user preferences and exposes the live settings used by the app.
- `src/ui/view.js` reads animation and censorship settings while rendering; `src/ui/settings-palette.js` handles live changes and animation selection.
- `src/audio.js` receives raw PCM and emits RMS, frequency-band levels, and the samples used by the oscilloscope trace.
- [Vercel TUI Finder example](https://github.com/vercel-labs/tui/blob/main/examples/finder.ts) — palette interaction and styling reference.
