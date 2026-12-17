import { Dialog, Input, Listbox, fill, matchesShortcut, text, widthOf } from 'tui';
import { theme } from './theme.js';
import { matchTidalTracks } from '../tidal/track-match.js';

const FILTER_STAGES = new Set(['playlist-picker', 'track-picker']);

export function isPlaylistSendShortcut(key) {
  return matchesShortcut(key, 'alt+s');
}

function item(value, label, search = label) {
  return { value, label, search };
}

export function createPlaylistFlow({
  auth,
  api,
  settingsStore,
  onConnectionChange = () => {},
  onStatus = () => {},
  onSendComplete = () => {},
}) {
  const state = {
    open: false,
    stage: 'closed',
    source: 'menu',
    trackInfo: null,
    playlistPurpose: 'one-off',
    playlists: [],
    candidates: [],
    selectedPlaylist: null,
    query: '',
    highlighted: '',
    message: '',
  };
  let navigate = null;

  function setStage(stage, message = '') {
    state.stage = stage;
    state.message = message;
    state.query = '';
    state.highlighted = itemsForStage()[0]?.value ?? '';
  }

  function defaultPlaylist() {
    return settingsStore.settings.defaultPlaylist;
  }

  function itemsForStage() {
    switch (state.stage) {
      case 'connect-prompt':
        return [item('connect-tidal', 'Connect Tidal'), item('cancel', 'Cancel')];
      case 'services':
        return auth.isConnected()
          ? [item('disconnect-tidal', 'Disconnect Tidal'), item('close', 'Back')]
          : [item('connect-tidal', 'Connect Tidal'), item('close', 'Back')];
      case 'destination': {
        const playlist = defaultPlaylist();
        return [
          item('send-default', `Send to default: ${playlist.name}`),
          item('choose-another-playlist', 'Choose another playlist'),
          item('change-default-playlist', 'Change default playlist'),
          item('close', 'Cancel'),
        ];
      }
      case 'playlist-picker':
        return state.playlists.map((playlist) => item(
          `playlist:${playlist.id}`,
          playlist.name,
          `${playlist.name} ${playlist.id}`,
        ));
      case 'default-choice':
        return [
          item('set-default-and-send', 'Set as default and send'),
          item('send-once', 'Send once'),
          item('close', 'Cancel'),
        ];
      case 'track-picker':
        return state.candidates.map((track) => item(
          `track:${track.id}`,
          `${track.title} — ${track.artists.join(', ')}`,
          `${track.title} ${track.artists.join(' ')} ${track.id}`,
        ));
      case 'result':
        return [item('close', 'Close')];
      case 'connecting':
      case 'loading-playlists':
      case 'searching':
      case 'sending':
        return [item('cancel', 'Cancel')];
      default:
        return [];
    }
  }

  function filteredItems() {
    const query = state.query.trim().toLowerCase();
    return itemsForStage().filter((entry) =>
      !query || `${entry.label} ${entry.search}`.toLowerCase().includes(query),
    );
  }

  function close() {
    const wasConnecting = state.stage === 'connecting';
    state.open = false;
    state.stage = 'closed';
    state.trackInfo = null;
    state.selectedPlaylist = null;
    if (wasConnecting) void auth.cancelPending().catch(() => {});
  }

  function complete(message) {
    setStage('result', message);
    onStatus(message);
  }

  async function sendTrackToPlaylist(playlist, track = null) {
    if (!playlist || typeof playlist.id !== 'string' || typeof playlist.name !== 'string') {
      complete('Choose a valid Tidal playlist first');
      return;
    }
    state.selectedPlaylist = playlist;
    if (!track) {
      setStage('searching', `Finding ${state.trackInfo.title} by ${state.trackInfo.artist}…`);
      let candidates;
      try {
        candidates = await api.searchTracks(state.trackInfo);
      } catch (error) {
        complete(error.message);
        return;
      }
      const match = matchTidalTracks(state.trackInfo, candidates);
      if (match.kind === 'exact') {
        await sendResolvedTrack(playlist, match.track);
        return;
      }
      if (!match.candidates.length) {
        complete('No Tidal tracks found for current track');
        return;
      }
      state.candidates = match.candidates;
      setStage(
        'track-picker',
        match.kind === 'ambiguous'
          ? 'Choose exact Tidal recording'
          : 'No exact match; choose a result explicitly',
      );
      return;
    }
    await sendResolvedTrack(playlist, track);
  }

  async function sendResolvedTrack(playlist, track) {
    setStage('sending', `Adding ${track.title} to ${playlist.name}…`);
    try {
      const result = await api.addTrack({ playlistId: playlist.id, trackId: track.id });
      const message = result.alreadyPresent
        ? `${track.title} is already in ${playlist.name}`
        : `Added ${track.title} to ${playlist.name}`;
      complete(message);
      if (result.added) {
        try {
          onSendComplete({ trackTitle: track.title, playlistName: playlist.name });
        } catch {}
        close();
        onStatus(message);
      }
    } catch (error) {
      complete(error.message);
    }
  }

  async function loadPlaylists(purpose) {
    state.playlistPurpose = purpose;
    setStage('loading-playlists', 'Loading Tidal playlists…');
    try {
      state.playlists = await api.listPlaylists();
    } catch (error) {
      complete(error.message);
      return;
    }
    if (!state.playlists.length) {
      complete('No Tidal playlists found');
      return;
    }
    setStage('playlist-picker', 'Choose a playlist');
  }

  async function continueAfterConnection() {
    onConnectionChange(true);
    if (state.source === 'services') {
      setStage('services', 'Tidal connected');
      return;
    }
    const playlist = defaultPlaylist();
    if (state.source === 'hotkey' && playlist) {
      await sendTrackToPlaylist(playlist);
    } else if (state.source === 'menu' && playlist) {
      setStage('destination', 'Choose where to send this track');
    } else {
      await loadPlaylists('first-send');
    }
  }

  async function connectTidal() {
    setStage('connecting', 'Opening Tidal login in your browser…');
    try {
      await auth.connect();
      await continueAfterConnection();
    } catch (error) {
      onConnectionChange(auth.isConnected());
      complete(error.message);
    }
  }

  async function startSend(trackInfo, source = 'menu') {
    if (state.open) return;
    state.open = true;
    state.source = source;
    state.trackInfo = trackInfo;
    state.selectedPlaylist = null;
    if (!trackInfo || !trackInfo.title || !trackInfo.artist) {
      complete('No current track is available');
      return;
    }
    if (!auth.isConnected()) {
      setStage('connect-prompt', 'Connect Tidal to send this track');
      return;
    }
    if (source === 'hotkey' && defaultPlaylist()) {
      await sendTrackToPlaylist(defaultPlaylist());
    } else if (source === 'menu' && defaultPlaylist()) {
      setStage('destination', 'Choose where to send this track');
    } else {
      await loadPlaylists('first-send');
    }
  }

  function openServices() {
    if (state.open) return;
    state.open = true;
    state.source = 'services';
    setStage('services', auth.isConnected() ? 'Tidal connected' : 'Tidal not connected');
  }

  async function choose(value) {
    if (!state.open) return;
    if (value === 'close' || value === 'cancel') {
      close();
      return;
    }
    if (value === 'connect-tidal') {
      await connectTidal();
      return;
    }
    if (value === 'disconnect-tidal') {
      try {
        await auth.disconnect();
        onConnectionChange(false);
        complete('Tidal disconnected');
      } catch (error) {
        complete(error.message);
      }
      return;
    }
    if (value === 'send-default') {
      await sendTrackToPlaylist(defaultPlaylist());
      return;
    }
    if (value === 'choose-another-playlist') {
      await loadPlaylists('one-off');
      return;
    }
    if (value === 'change-default-playlist') {
      await loadPlaylists('change-default');
      return;
    }
    if (value.startsWith('playlist:')) {
      const playlist = state.playlists.find((entry) => entry.id === value.slice('playlist:'.length));
      if (!playlist) return;
      if (state.playlistPurpose === 'change-default') {
        const saved = settingsStore.update('defaultPlaylist', playlist);
        complete(saved.saved ? `Default playlist set to ${playlist.name}` : 'Could not save default playlist');
      } else if (state.playlistPurpose === 'first-send') {
        state.selectedPlaylist = playlist;
        setStage('default-choice', `Send to ${playlist.name}?`);
      } else {
        await sendTrackToPlaylist(playlist);
      }
      return;
    }
    if (value === 'set-default-and-send') {
      const playlist = state.selectedPlaylist;
      const saved = settingsStore.update('defaultPlaylist', playlist);
      await sendTrackToPlaylist(playlist);
      if (!saved.saved && state.stage === 'result') {
        complete(`${state.message}; default playlist was not saved`);
      }
      return;
    }
    if (value === 'send-once') {
      await sendTrackToPlaylist(state.selectedPlaylist);
      return;
    }
    if (value.startsWith('track:')) {
      const track = state.candidates.find((entry) => entry.id === value.slice('track:'.length));
      if (track) await sendResolvedTrack(state.selectedPlaylist, track);
    }
  }

  function handleShortcut(key, trackInfo, blocked = false) {
    if (blocked || state.open || !isPlaylistSendShortcut(key)) return false;
    void startSend(trackInfo, 'hotkey');
    return true;
  }

  function handleKey(key) {
    if (!state.open) return false;
    if (key.name === 'enter' && !FILTER_STAGES.has(state.stage)) {
      void choose(state.highlighted);
      return true;
    }
    if (key.name === 'escape') {
      close();
      onConnectionChange(auth.isConnected());
      return true;
    }
    const moves = ['up', 'down', 'pageup', 'pagedown'].includes(key.name);
    return moves && navigate !== null && navigate(key);
  }

  function setQuery(query) {
    state.query = query;
    state.highlighted = filteredItems()[0]?.value ?? '';
  }

  function draw(frame) {
    if (!state.open) return;

    const width = Math.max(1, Math.min(72, frame.rect.columns - 4));
    const height = Math.max(1, Math.min(14, frame.rect.rows - 2));
    const panel = {
      x: Math.max(0, Math.floor((frame.rect.columns - width) / 2)),
      y: Math.max(0, Math.floor((frame.rect.rows - height) / 2)),
      columns: width,
      rows: height,
    };
    const items = filteredItems();
    navigate = null;
    const title = state.stage === 'services' ? 'CONNECTED SERVICES' : 'SEND TO PLAYLIST';
    const showFilter = FILTER_STAGES.has(state.stage);

    Dialog.Root(
      frame,
      {
        id: 'tidal-playlist-flow',
        label: title,
        open: true,
        onOpenChange: (open) => { if (!open) close(); },
        keys: handleKey,
      },
      (root) => Dialog.Content(root, panel, () => {
        const inputField = {
          x: panel.x + 4,
          y: panel.y + 2,
          columns: Math.max(1, panel.columns - 8),
          rows: 1,
        };
        if (showFilter) {
          Input.Root(
            frame,
            {
              id: 'playlist-flow-search',
              label: state.stage === 'playlist-picker' ? 'Search playlists' : 'Search tracks',
              value: state.query,
              placeholder: state.stage === 'playlist-picker' ? 'Search playlists' : 'Search tracks',
              onValueChange: setQuery,
              onSubmit: () => choose(state.highlighted),
            },
            (input) => Input.Field(input, inputField),
          );
        }
        Listbox.Root(
          frame,
          {
            id: 'playlist-flow-results',
            label: title,
            items,
            highlighted: state.highlighted,
            onHighlight: (value) => { state.highlighted = value; },
            onValueChange: choose,
          },
          (list) => {
            navigate = list.api.navigate;
            const firstItemY = panel.y + (showFilter ? 4 : 3);
            const visibleRows = Math.max(0, panel.rows - (showFilter ? 6 : 5));
            const highlightedIndex = items.findIndex((entry) => entry.value === state.highlighted);
            const maxStart = Math.max(0, items.length - visibleRows);
            const start = Math.max(0, Math.min(highlightedIndex, maxStart));
            items.slice(start, start + visibleRows).forEach((entry, index) => {
              Listbox.Item(
                list,
                {
                  x: panel.x + 1,
                  y: firstItemY + index,
                  columns: Math.max(0, panel.columns - 2),
                  rows: 1,
                },
                () => {},
                entry,
              );
            });
          },
        );
      }),
    );

    const background = theme.colors.spectrumBackground;
    const surfaceStyle = frame.styles.style({ fg: theme.colors.track, bg: background });
    const borderStyle = frame.styles.style({ fg: theme.colors.panelBorder, bg: background });
    const titleStyle = frame.styles.style({ fg: theme.colors.panelTitle, bg: background, bold: true });
    const mutedStyle = frame.styles.style({ fg: theme.colors.status, bg: background });
    const selectedStyle = frame.styles.style({ fg: theme.colors.heading, bg: theme.colors.spectrumDistant, bold: true });
    fill(frame.cells, panel, surfaceStyle);
    const rule = '─'.repeat(Math.max(0, panel.columns));
    text(frame, panel.x, panel.y, `┌${rule.slice(1, -1)}┐`, borderStyle, panel);
    text(frame, panel.x + 2, panel.y, ` ${title} `, titleStyle, panel);
    text(frame, panel.x, panel.y + panel.rows - 1, `└${rule.slice(1, -1)}┘`, borderStyle, panel);
    if (state.message) text(frame, panel.x + 2, panel.y + 1, state.message, mutedStyle, panel);
    if (showFilter) {
      const label = state.query || (state.stage === 'playlist-picker' ? 'Search playlists' : 'Search tracks');
      text(frame, panel.x + 2, panel.y + 2, `› ${label}`, mutedStyle, panel);
      if (state.query) {
        const caretX = panel.x + 4 + Math.min(widthOf(state.query), Math.max(0, panel.columns - 8));
        text(frame, caretX, panel.y + 2, '▏', { fg: theme.colors.spectrum, bg: background }, panel);
      }
    }
    const firstItemY = panel.y + (showFilter ? 4 : 3);
    const visibleRows = Math.max(0, panel.rows - (showFilter ? 6 : 5));
    const highlightedIndex = items.findIndex((entry) => entry.value === state.highlighted);
    const maxStart = Math.max(0, items.length - visibleRows);
    const start = Math.max(0, Math.min(highlightedIndex, maxStart));
    items.slice(start, start + visibleRows).forEach((entry, index) => {
      const y = firstItemY + index;
      const selected = entry.value === state.highlighted;
      const row = { x: panel.x + 1, y, columns: Math.max(0, panel.columns - 2), rows: 1 };
      if (selected) fill(frame.cells, row, selectedStyle);
      text(frame, panel.x + 3, y, entry.label, selected ? selectedStyle : surfaceStyle, row);
    });
    if (!items.length && visibleRows > 0) {
      text(frame, panel.x + 3, firstItemY, 'No matching options', mutedStyle, panel);
    }
    const hints = '↑↓ navigate   enter select   esc cancel';
    text(frame, panel.x + 2, panel.y + panel.rows - 2, hints, mutedStyle, panel);
    frame.cursor = null;
  }

  return {
    startSend,
    openServices,
    choose,
    handleKey,
    handleShortcut,
    draw,
    close,
    get isOpen() { return state.open; },
    get stage() { return state.stage; },
    get message() { return state.message; },
  };
}
