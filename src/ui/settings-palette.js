import {
  Dialog,
  Input,
  Listbox,
  fill,
  matchesShortcut,
  text,
  widthOf,
} from "tui";
import { settings } from "../settings.js";
import { theme } from "./theme.js";

const ANIMATIONS = ["ridges", "oscilloscope"];

function formatAnimation(animation) {
  return animation === "oscilloscope" ? "Oscilloscope" : "Ridges";
}

function itemsForSettings(settingsState, page, tidalConnected) {
  if (page === "animations") {
    return ANIMATIONS.map((animation) => ({
      value: `animation:${animation}`,
      label: `${formatAnimation(animation)}${settingsState.animation === animation ? "  • Current" : ""}`,
      search: animation,
    }));
  }

  return [
    {
      value: "send-to-playlist",
      label: "Send to playlist",
      search: "tidal playlist current track send",
    },
    {
      value: "connected-services",
      label: `Connected services: Tidal ${tidalConnected ? "connected" : "not connected"}`,
      search: "tidal account connection status",
    },
    {
      value: "toggle-censorship",
      label: `Censored words: ${settingsState.useCensoredWordList ? "On" : "Off"}`,
      search: "censorship censor toggle",
    },
    {
      value: "animation",
      label: `Animation: ${formatAnimation(settingsState.animation)}`,
      search: "animation display",
    },
  ];
}

function clippedText(frame, x, y, value, style, rect) {
  text(frame, x, y, value, style, rect);
}

export function createSettingsPalette(
  onSelect,
  settingsState = settings,
  isTidalConnected = () => false,
) {
  const state = {
    open: false,
    page: "settings",
    query: "",
    highlighted: "animation",
  };
  let navigate = null;

  function filteredItems() {
    const query = state.query.trim().toLowerCase();
    return itemsForSettings(
      settingsState,
      state.page,
      isTidalConnected(),
    ).filter(
      (item) =>
        !query ||
        `${item.label} ${item.search ?? ""}`.toLowerCase().includes(query),
    );
  }

  function close() {
    state.open = false;
    state.page = "settings";
  }

  function choose(value) {
    const item = filteredItems().find((candidate) => candidate.value === value);
    if (!item || item.disabled) return;

    if (state.page === "settings" && value === "animation") {
      state.page = "animations";
      state.query = "";
      state.highlighted = `animation:${settingsState.animation}`;
      return;
    }

    if (state.page === "animations") {
      onSelect(value);
      state.page = "settings";
      state.query = "";
      state.highlighted = "animation";
      return;
    }

    if (
      value === "toggle-censorship" ||
      value === "send-to-playlist" ||
      value === "connected-services"
    ) {
      onSelect(value);
      if (value !== "toggle-censorship") close();
    }
  }

  function setQuery(query) {
    state.query = query;
    state.highlighted = filteredItems()[0]?.value ?? "";
  }

  function cycleControl(direction) {
    if (state.highlighted === "toggle-censorship") {
      onSelect("toggle-censorship");
      return;
    }
    if (state.highlighted !== "animation") return;

    const current = ANIMATIONS.indexOf(settingsState.animation);
    const next = (current + direction + ANIMATIONS.length) % ANIMATIONS.length;
    const animation = ANIMATIONS[next];
    if (animation) onSelect(`animation:${animation}`);
  }

  function handleShortcut(key) {
    if (
      !state.open &&
      (matchesShortcut(key, "ctrl+p") || matchesShortcut(key, "/"))
    ) {
      state.open = true;
      state.page = "settings";
      setQuery("");
      state.highlighted = "animation";
      return true;
    }
    return false;
  }

  function drawSurface(frame, panel, items) {
    const background = theme.colors.spectrumBackground;
    const surfaceStyle = frame.styles.style({
      fg: theme.colors.track,
      bg: background,
    });
    const borderStyle = frame.styles.style({
      fg: theme.colors.panelBorder,
      bg: background,
    });
    const titleStyle = frame.styles.style({
      fg: theme.colors.panelTitle,
      bg: background,
      bold: true,
    });
    const inputStyle = frame.styles.style({
      fg: theme.colors.heading,
      bg: background,
    });
    const mutedStyle = frame.styles.style({
      fg: theme.colors.status,
      bg: background,
    });
    const selectedStyle = frame.styles.style({
      fg: theme.colors.heading,
      bg: theme.colors.spectrumDistant,
      bold: true,
    });
    const disabledStyle = frame.styles.style({
      fg: theme.colors.spectrumDistant,
      bg: background,
      dim: true,
    });
    const disabledSelectedStyle = frame.styles.style({
      fg: theme.colors.status,
      bg: theme.colors.spectrumDistant,
      dim: true,
    });
    const normalStyle = frame.styles.style({
      fg: theme.colors.track,
      bg: background,
    });

    fill(frame.cells, panel, surfaceStyle);
    const rule = "─".repeat(Math.max(0, panel.columns));
    const title = state.page === "animations" ? " ANIMATIONS " : " SETTINGS ";
    clippedText(
      frame,
      panel.x,
      panel.y,
      `┌${rule.slice(1, -1)}┐`,
      borderStyle,
      panel,
    );
    clippedText(frame, panel.x + 2, panel.y, title, titleStyle, panel);
    clippedText(
      frame,
      panel.x,
      panel.y + panel.rows - 1,
      `└${rule.slice(1, -1)}┘`,
      borderStyle,
      panel,
    );

    const queryLabel =
      state.query ||
      (state.page === "animations" ? " Search animations" : " Search settings");
    const queryStyle = state.query ? inputStyle : mutedStyle;
    const inputCaretStyle = frame.styles.style({
      fg: theme.colors.spectrum,
      bg: background,
    });
    clippedText(frame, panel.x + 2, panel.y + 1, "›", inputCaretStyle, panel);
    clippedText(frame, panel.x + 4, panel.y + 1, queryLabel, queryStyle, panel);
    if (state.open) {
      const caret =
        panel.x +
        4 +
        Math.min(widthOf(state.query), Math.max(0, panel.columns - 8));
      clippedText(frame, caret, panel.y + 1, "▏", inputCaretStyle, panel);
      frame.cursor = null;
    }

    const firstItemY = panel.y + 3;
    const visibleRows = Math.max(0, panel.rows - 5);
    items.slice(0, visibleRows).forEach((item, index) => {
      const y = firstItemY + index;
      const selected = item.value === state.highlighted;
      const rowRect = {
        x: panel.x + 1,
        y,
        columns: Math.max(0, panel.columns - 2),
        rows: 1,
      };
      const rowStyle = item.disabled
        ? selected
          ? disabledSelectedStyle
          : disabledStyle
        : selected
          ? selectedStyle
          : normalStyle;
      if (selected) fill(frame.cells, rowRect, rowStyle);
      clippedText(frame, panel.x + 3, y, item.label, rowStyle, rowRect);
    });

    if (!items.length && visibleRows > 0) {
      clippedText(
        frame,
        panel.x + 3,
        firstItemY,
        "No settings match",
        mutedStyle,
        panel,
      );
    }
    const hints =
      state.page === "animations"
        ? "↑↓ navigate   enter select   esc back"
        : "↑↓ navigate   ←→ cycle   enter open/select   esc close";
    clippedText(
      frame,
      panel.x + 2,
      panel.y + panel.rows - 2,
      hints,
      mutedStyle,
      panel,
    );
  }

  function draw(frame) {
    if (!state.open) return;

    const width = Math.max(1, Math.min(64, frame.rect.columns - 4));
    const height = Math.max(1, Math.min(10, frame.rect.rows - 2));
    const panel = {
      x: Math.max(0, Math.floor((frame.rect.columns - width) / 2)),
      y: Math.max(0, Math.floor((frame.rect.rows - height) / 2)),
      columns: width,
      rows: height,
    };
    const items = filteredItems();
    navigate = null;

    Dialog.Root(
      frame,
      {
        id: "settings-palette",
        label: "Settings",
        open: true,
        onOpenChange: (open) => {
          if (!open) close();
        },
        keys: (key) => {
          if (key.name === "escape") {
            if (state.page === "animations") {
              state.page = "settings";
              state.query = "";
              state.highlighted = "animation";
            } else {
              close();
            }
            return true;
          }
          if (
            state.page === "settings" &&
            ["animation", "toggle-censorship"].includes(state.highlighted) &&
            key.name === "left"
          ) {
            cycleControl(-1);
            return true;
          }
          if (
            state.page === "settings" &&
            ["animation", "toggle-censorship"].includes(state.highlighted) &&
            key.name === "right"
          ) {
            cycleControl(1);
            return true;
          }
          const moves = ["up", "down", "pageup", "pagedown"].includes(key.name);
          return moves && navigate !== null && navigate(key);
        },
      },
      (root) =>
        Dialog.Content(root, panel, () => {
          const field = {
            x: panel.x + 4,
            y: panel.y + 1,
            columns: Math.max(1, panel.columns - 8),
            rows: 1,
          };
          Input.Root(
            frame,
            {
              id: "settings-search",
              label:
                state.page === "animations"
                  ? "Search animations"
                  : "Search settings",
              value: state.query,
              placeholder:
                state.page === "animations"
                  ? "Search animations"
                  : "Search settings",
              onValueChange: setQuery,
              onSubmit: () => choose(state.highlighted),
            },
            (input) => Input.Field(input, field),
          );
          Listbox.Root(
            frame,
            {
              id: "settings-results",
              label: state.page === "animations" ? "Animations" : "Settings",
              items,
              highlighted: state.highlighted,
              onHighlight: (value) => {
                state.highlighted = value;
              },
              onValueChange: choose,
            },
            (list) => {
              navigate = list.api.navigate;
              const firstItemY = panel.y + 3;
              const visibleRows = Math.max(0, panel.rows - 5);
              items.slice(0, visibleRows).forEach((item, index) => {
                Listbox.Item(
                  list,
                  {
                    x: panel.x + 1,
                    y: firstItemY + index,
                    columns: Math.max(0, panel.columns - 2),
                    rows: 1,
                  },
                  () => {},
                  item,
                );
              });
            },
          );
        }),
    );

    drawSurface(frame, panel, items);
  }

  return {
    draw,
    handleShortcut,
    close,
    get isOpen() {
      return state.open;
    },
  };
}
