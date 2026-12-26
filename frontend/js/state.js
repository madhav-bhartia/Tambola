// Centralized reactive store with localStorage persistence

const KEYS = {
  THEME: 'tambola_theme',
  SESSION: 'tambola_session',
  ACTIVE_ROOM: 'tambola_active_room',
  AUDIO: 'tambola_audio_prefs',
  HIGHLIGHT_CALLED: 'tambola_highlight_called',
  MARKS_PREFIX: 'tambola_marks_',
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / privacy mode storage errors
  }
}

function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function loadTheme() {
  try {
    const saved = localStorage.getItem(KEYS.THEME);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Fallback to default
  }
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function loadAudioPrefs() {
  const saved = readJson(KEYS.AUDIO, {});
  const autoDrawSeconds = [4, 6, 8].includes(saved.autoDrawSeconds)
    ? saved.autoDrawSeconds
    : 6;
  return {
    soundEnabled: saved.soundEnabled !== false,
    voiceEnabled: saved.voiceEnabled !== false,
    autoDrawSeconds,
  };
}

export function loadMarksForRoom(roomId) {
  if (!roomId) return [];
  const saved = readJson(KEYS.MARKS_PREFIX + roomId, []);
  if (!Array.isArray(saved)) return [];
  return [...new Set(saved.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 90))];
}

export function saveMarksForRoom(roomId, marks) {
  if (!roomId) return;
  const clean = [...new Set(marks.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 90))];
  writeJson(KEYS.MARKS_PREFIX + roomId, clean);
}

export function clearMarksForRoom(roomId) {
  if (!roomId) return;
  removeKey(KEYS.MARKS_PREFIX + roomId);
}

const audioPrefs = loadAudioPrefs();

const initialState = {
  view: 'auth', // 'auth' | 'home' | 'lobby' | 'game' | 'summary'
  theme: loadTheme(),
  soundEnabled: audioPrefs.soundEnabled,
  voiceEnabled: audioPrefs.voiceEnabled,
  autoDrawSeconds: audioPrefs.autoDrawSeconds,
  autoDrawRunning: false,
  highlightCalled: readJson(KEYS.HIGHLIGHT_CALLED, true) !== false,

  session: readJson(KEYS.SESSION, null), // { player_id, username } | null
  activeRoomId: (() => {
    try {
      return localStorage.getItem(KEYS.ACTIVE_ROOM) || null;
    } catch {
      return null;
    }
  })(),

  wsStatus: 'disconnected', // 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

  room: null, // canonical room snapshot
  ticket: null, // 3x9 array of int | ""
  markedNumbers: [], // number[]
  lastClaimEvent: null, // latest PRIZE_CLAIM_RESULT
  gameOverInfo: null, // { reason, message, sweptByPlayer? }
  sweptByPrize: {}, // { [prizeKey]: fullHouseWinnerName }

  openRooms: [],
  history: [],
};

let state = initialState;
const listeners = new Set();

export function getState() {
  return state;
}

export function setState(patch, meta = {}) {
  const next = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
  state = next;
  for (const listener of listeners) {
    try {
      listener(state, meta);
    } catch (err) {
      console.error('Store listener error:', err);
    }
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setTheme(theme) {
  const valid = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = valid;
  try {
    localStorage.setItem(KEYS.THEME, valid);
  } catch {
    // Ignore
  }
  setState({ theme: valid }, { type: 'theme' });
}

export function setAudioPrefs(patch) {
  const next = {
    soundEnabled: patch.soundEnabled ?? state.soundEnabled,
    voiceEnabled: patch.voiceEnabled ?? state.voiceEnabled,
    autoDrawSeconds: patch.autoDrawSeconds ?? state.autoDrawSeconds,
  };
  writeJson(KEYS.AUDIO, next);
  setState(next, { type: 'prefs' });
}

export function setHighlightCalled(enabled) {
  const value = Boolean(enabled);
  writeJson(KEYS.HIGHLIGHT_CALLED, value);
  setState({ highlightCalled: value }, { type: 'highlight' });
}

export function setSession(session) {
  if (session && session.player_id) {
    writeJson(KEYS.SESSION, session);
    setState({ session }, { type: 'session' });
  } else {
    removeKey(KEYS.SESSION);
    removeKey(KEYS.ACTIVE_ROOM);
    setState({ session: null, activeRoomId: null }, { type: 'session' });
  }
}

export function setActiveRoomId(roomId) {
  if (roomId) {
    try {
      localStorage.setItem(KEYS.ACTIVE_ROOM, roomId);
    } catch {
      // Ignore
    }
  } else {
    removeKey(KEYS.ACTIVE_ROOM);
  }
  setState({ activeRoomId: roomId || null }, { type: 'room-id' });
}

export function setMarkedNumbers(marks) {
  const clean = [...new Set(marks.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 90))];
  if (state.activeRoomId) {
    saveMarksForRoom(state.activeRoomId, clean);
  }
  setState({ markedNumbers: clean }, { type: 'marks' });
}

export function toggleMarkedNumber(num) {
  const n = Number(num);
  if (!Number.isInteger(n) || n < 1 || n > 90) return false;
  const exists = state.markedNumbers.includes(n);
  const next = exists
    ? state.markedNumbers.filter((x) => x !== n)
    : [...state.markedNumbers, n];
  setMarkedNumbers(next);
  return !exists;
}

export function resetRoomState({ keepMarks = false } = {}) {
  const roomId = state.activeRoomId;
  if (!keepMarks && roomId) {
    clearMarksForRoom(roomId);
  }
  setActiveRoomId(null);
  setState({
    room: null,
    ticket: null,
    markedNumbers: [],
    lastClaimEvent: null,
    gameOverInfo: null,
    sweptByPrize: {},
    autoDrawRunning: false,
    wsStatus: 'disconnected',
  }, { type: 'room-reset' });
}

export function isCurrentPlayerHost(s = state) {
  return Boolean(s.session && s.room && s.room.host_id === s.session.player_id);
}

export function normalizeSnapshot(payload, existingRoom = null) {
  if (!payload) return existingRoom;
  const winners = payload.winners ?? payload.game?.winners ?? existingRoom?.winners ?? {
    early_5: null,
    first_row: null,
    second_row: null,
    third_row: null,
    corners: null,
    full_house: [],
  };

  const drawn = payload.drawn_numbers ?? payload.game?.drawn_numbers ?? existingRoom?.drawn_numbers ?? [];
  const currentNumber =
    payload.current_number !== undefined
      ? payload.current_number
      : payload.game?.current_number !== undefined
        ? payload.game.current_number
        : drawn.length
          ? drawn[drawn.length - 1]
          : null;
  const remainingCount =
    payload.remaining_count !== undefined
      ? payload.remaining_count
      : payload.game?.remaining_count !== undefined
        ? payload.game.remaining_count
        : Math.max(0, 90 - drawn.length);

  const settings = payload.settings ?? existingRoom?.settings ?? {
    max_full_houses: 1,
    early_5_enabled: true,
    first_row_enabled: true,
    second_row_enabled: true,
    third_row_enabled: true,
    corners_enabled: true,
  };

  return {
    room_id: payload.room_id ?? existingRoom?.room_id ?? '',
    host_id: payload.host_id ?? existingRoom?.host_id ?? '',
    status: payload.status ?? existingRoom?.status ?? 'waiting',
    players: Array.isArray(payload.players) ? payload.players : (existingRoom?.players ?? []),
    settings: {
      max_full_houses: settings.max_full_houses ?? 1,
      early_5_enabled: settings.early_5_enabled !== false,
      first_row_enabled: settings.first_row_enabled !== false,
      second_row_enabled: settings.second_row_enabled !== false,
      third_row_enabled: settings.third_row_enabled !== false,
      corners_enabled: settings.corners_enabled !== false,
    },
    drawn_numbers: Array.isArray(drawn) ? drawn : [],
    current_number: currentNumber ?? null,
    remaining_count: Number.isFinite(remainingCount) ? remainingCount : Math.max(0, 90 - drawn.length),
    winners: {
      early_5: winners.early_5 ?? null,
      first_row: winners.first_row ?? null,
      second_row: winners.second_row ?? null,
      third_row: winners.third_row ?? null,
      corners: winners.corners ?? null,
      full_house: Array.isArray(winners.full_house) ? winners.full_house : [],
    },
  };
}
