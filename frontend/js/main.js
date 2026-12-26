// Application bootstrap, session restore, router, WS event dispatch, and global controls

import { api } from './api.js';
import {
  playDraw,
  playError,
  playGameOver,
  playWin,
  speakNumber,
  speakText,
  stopSpeech,
  unlockAudio,
} from './audio.js';
import {
  getState,
  isCurrentPlayerHost,
  loadMarksForRoom,
  normalizeSnapshot,
  resetRoomState,
  setActiveRoomId,
  setAudioPrefs,
  setMarkedNumbers,
  setSession,
  setState,
  setTheme,
  subscribe,
} from './state.js';
import { escapeHtml, icons, PRIZE_LABEL_MAP, showToast } from './ui.js';
import { createAuthView } from './views/authView.js';
import { createGameView } from './views/gameView.js';
import { createHomeView } from './views/homeView.js';
import { createLobbyView } from './views/lobbyView.js';
import { createSummaryView } from './views/summaryView.js';
import { TambolaSocket } from './ws.js';

const mainEl = document.getElementById('app-main');
const brandHomeBtn = document.getElementById('brand-home-btn');
const topbarRoomSlot = document.getElementById('topbar-room-slot');
const topbarUserEl = document.getElementById('topbar-user');
const topbarUsernameEl = document.getElementById('topbar-username');
const logoutBtn = document.getElementById('logout-btn');
const soundBtn = document.getElementById('toggle-sound-btn');
const voiceBtn = document.getElementById('toggle-voice-btn');
const themeBtn = document.getElementById('toggle-theme-btn');

let activeViewName = null;
let activeView = null;
let autoDrawTimer = null;

function stopAutoDraw() {
  if (autoDrawTimer !== null) {
    clearInterval(autoDrawTimer);
    autoDrawTimer = null;
  }
  if (getState().autoDrawRunning) {
    setState({ autoDrawRunning: false }, { type: 'auto-draw' });
  }
}

function startAutoDraw(seconds) {
  stopAutoDraw();
  const state = getState();
  if (!isCurrentPlayerHost(state) || state.room?.status !== 'active') return;
  if ((state.room?.remaining_count ?? 90) <= 0) return;

  const intervalMs = Math.max(2000, Number(seconds || state.autoDrawSeconds || 6) * 1000);
  setState({ autoDrawRunning: true }, { type: 'auto-draw' });

  autoDrawTimer = setInterval(() => {
    const s = getState();
    if (!isCurrentPlayerHost(s) || s.room?.status !== 'active') {
      stopAutoDraw();
      return;
    }
    if ((s.room?.remaining_count ?? 0) <= 0) {
      stopAutoDraw();
      return;
    }
    triggerDrawNumber();
  }, intervalMs);
}

function triggerDrawNumber() {
  const sent = socket.sendDrawNumber();
  if (!sent) {
    showToast('Connection lost. Reconnecting…', { type: 'error', duration: 2400 });
  }
}

const socket = new TambolaSocket({
  onStatus(wsStatus) {
    setState({ wsStatus }, { type: 'ws-status' });
    if (wsStatus === 'disconnected' && getState().autoDrawRunning) {
      stopAutoDraw();
    }
  },

  onEvent(payload) {
    if (!payload || typeof payload !== 'object') return;
    const event = payload.event;
    const prev = getState();

    switch (event) {
      case 'ROOM_STATE': {
        const room = normalizeSnapshot(payload, prev.room);
        const patch = { room };
        if (prev.view === 'home' || prev.view === 'auth') {
          patch.view = room.status === 'active' ? 'game' : room.status === 'ended' ? 'summary' : 'lobby';
        }
        setState(patch, { type: 'ws-room-state' });
        if (!isCurrentPlayerHost(getState())) {
          stopAutoDraw();
        }
        break;
      }

      case 'GAME_STARTED': {
        const room = normalizeSnapshot(payload, prev.room);
        const savedMarks = prev.markedNumbers.length
          ? prev.markedNumbers
          : loadMarksForRoom(room.room_id);
        setState(
          {
            room,
            ticket: Array.isArray(payload.ticket) ? payload.ticket : prev.ticket,
            markedNumbers: savedMarks,
            sweptByPrize: {},
            gameOverInfo: null,
            view: 'game',
          },
          { type: 'ws-game-started' }
        );
        if (prev.view !== 'game') {
          showToast('Match started! Good luck!', { type: 'gold', duration: 3000 });
        }
        break;
      }

      case 'NUMBER_DRAWN': {
        const room = normalizeSnapshot(payload, prev.room);
        const drawnNum = payload.number ?? room.current_number;
        setState({ room, view: 'game' }, { type: 'ws-number-drawn' });
        if (drawnNum !== null && drawnNum !== undefined) {
          playDraw();
          speakNumber(drawnNum);
        }
        if ((room.remaining_count ?? 90) <= 0) {
          stopAutoDraw();
        }
        break;
      }

      case 'PRIZE_CLAIM_RESULT': {
        const room = normalizeSnapshot(payload, prev.room);
        const sweptList = Array.isArray(payload.swept_prizes) ? payload.swept_prizes : [];
        const sweptByPrize = { ...prev.sweptByPrize };
        const winnerName = payload.player_name || 'Player';
        sweptList.forEach((prizeKey) => {
          sweptByPrize[prizeKey] = winnerName;
        });

        setState(
          {
            room,
            sweptByPrize,
            lastClaimEvent: payload,
          },
          { type: 'ws-prize-claim' }
        );

        const prizeLabel = PRIZE_LABEL_MAP[payload.claim_type] || payload.claim_type;
        let toastMsg = payload.message || `${winnerName} won ${prizeLabel}!`;
        if (sweptList.length && !toastMsg.toLowerCase().includes('swept')) {
          const sweptNames = sweptList.map((k) => PRIZE_LABEL_MAP[k] || k).join(', ');
          toastMsg += ` (Swept: ${sweptNames})`;
        }
        showToast(toastMsg, {
          type: payload.claim_type === 'full_house' ? 'gold' : 'success',
          duration: 5200,
        });
        playWin();
        speakText(`${winnerName} won ${prizeLabel}`);
        break;
      }

      case 'GAME_OVER': {
        stopAutoDraw();
        const room = normalizeSnapshot(
          { ...payload, status: 'ended' },
          prev.room
        );
        setState(
          {
            room,
            gameOverInfo: {
              reason: payload.reason || 'GAME_OVER',
              message: payload.message || 'Game Over!',
            },
            view: 'summary',
          },
          { type: 'ws-game-over' }
        );
        playGameOver();
        showToast(payload.message || 'Game Over!', { type: 'gold', duration: 4800 });
        break;
      }

      case 'ERROR': {
        playError();
        showToast(payload.message || 'Action could not be completed.', {
          type: 'error',
          duration: 4200,
        });
        break;
      }

      default:
        break;
    }
  },
});

function renderTopbar(state) {
  // Sound button
  soundBtn.innerHTML = state.soundEnabled ? icons.soundOn : icons.soundOff;
  soundBtn.setAttribute('aria-pressed', String(state.soundEnabled));
  soundBtn.title = state.soundEnabled ? 'Mute sound effects' : 'Enable sound effects';

  // Voice button
  voiceBtn.innerHTML = state.voiceEnabled ? icons.voiceOn : icons.voiceOff;
  voiceBtn.setAttribute('aria-pressed', String(state.voiceEnabled));
  voiceBtn.title = state.voiceEnabled ? 'Mute voice caller' : 'Enable voice caller';

  // Theme button (shows sun when dark -> click for light, moon when light -> click for dark)
  const isLight = state.theme === 'light';
  themeBtn.innerHTML = isLight ? icons.moon : icons.sun;
  themeBtn.setAttribute('aria-pressed', String(isLight));
  themeBtn.setAttribute(
    'aria-label',
    isLight ? 'Switch to dark theme' : 'Switch to light theme'
  );
  themeBtn.title = isLight ? 'Switch to dark theme' : 'Switch to light theme';

  // User chip
  if (state.session?.username) {
    topbarUserEl.hidden = false;
    topbarUsernameEl.textContent = state.session.username;
  } else {
    topbarUserEl.hidden = true;
    topbarUsernameEl.textContent = '';
  }

  // Room badge in topbar when inside lobby/game/summary
  if (state.room?.room_id && ['lobby', 'game', 'summary'].includes(state.view)) {
    const label =
      state.view === 'game' ? 'Live' :
      state.view === 'summary' ? 'Ended' : 'Lobby';
    const cls =
      state.view === 'game' ? 'pill-crimson' :
      state.view === 'summary' ? 'pill-gold' : 'pill-sage';
    topbarRoomSlot.hidden = false;
    topbarRoomSlot.innerHTML = `
      <span class="pill ${cls}">
        <span class="mono">${escapeHtml(state.room.room_id)}</span>
        <span>· ${label}</span>
      </span>
    `;
  } else {
    topbarRoomSlot.hidden = true;
    topbarRoomSlot.innerHTML = '';
  }
}

function mountView(viewName) {
  if (activeView) {
    activeView.destroy?.();
    activeView = null;
  }
  activeViewName = viewName;

  switch (viewName) {
    case 'auth':
      activeView = createAuthView({
        onAuthenticated(session) {
          setSession(session);
          setState({ view: 'home' }, { type: 'nav' });
        },
      });
      break;

    case 'home':
      activeView = createHomeView({
        onCreateRoom: handleCreateRoom,
        onJoinRoom: handleJoinRoom,
      });
      break;

    case 'lobby':
      activeView = createLobbyView({
        onUpdateSettings: handleUpdateSettings,
        onStartGame: handleStartGame,
        onLeaveRoom: handleLeaveRoom,
      });
      break;

    case 'game':
      activeView = createGameView({
        onDrawNumber: triggerDrawNumber,
        onClaimPrize: handleClaimPrize,
        onLeaveRoom: handleLeaveRoom,
        onToggleAutoDraw() {
          if (getState().autoDrawRunning) {
            stopAutoDraw();
          } else {
            startAutoDraw(getState().autoDrawSeconds);
          }
        },
        onChangeAutoDrawInterval(seconds) {
          if (getState().autoDrawRunning) {
            startAutoDraw(seconds);
          }
        },
      });
      break;

    case 'summary':
      activeView = createSummaryView({
        onBackHome: handleBackHomeFromSummary,
      });
      break;

    default:
      activeView = createHomeView({
        onCreateRoom: handleCreateRoom,
        onJoinRoom: handleJoinRoom,
      });
      break;
  }

  mainEl.innerHTML = '';
  mainEl.appendChild(activeView.el);
}

subscribe((state) => {
  renderTopbar(state);
  if (state.view !== activeViewName) {
    mountView(state.view);
  } else if (activeView) {
    activeView.update(state);
  }
});

// --- Room Actions ---

async function handleCreateRoom(roomId) {
  const { session } = getState();
  if (!session) return;

  const res = await api.createRoom(roomId, session.player_id, session.username);
  const room = normalizeSnapshot(res);
  setActiveRoomId(room.room_id || roomId);
  setState(
    {
      room,
      ticket: null,
      markedNumbers: [],
      sweptByPrize: {},
      gameOverInfo: null,
      view: 'lobby',
    },
    { type: 'room-created' }
  );
  socket.connect(room.room_id || roomId, session.player_id);
  showToast(`Room ${room.room_id || roomId} created.`, { type: 'success' });
}

async function handleJoinRoom(roomId) {
  const { session } = getState();
  if (!session) return;

  const res = await api.joinRoom(roomId, session.player_id, session.username);
  const room = normalizeSnapshot(res);
  const actualId = room.room_id || roomId;
  setActiveRoomId(actualId);
  setState(
    {
      room,
      ticket: null,
      markedNumbers: loadMarksForRoom(actualId),
      sweptByPrize: {},
      gameOverInfo: null,
      view: room.status === 'active' ? 'game' : 'lobby',
    },
    { type: 'room-joined' }
  );
  socket.connect(actualId, session.player_id);
  showToast(`Joined room ${actualId}.`, { type: 'success' });
}

async function handleUpdateSettings(settingsPayload) {
  const state = getState();
  const roomId = state.room?.room_id || state.activeRoomId;
  if (!roomId || !state.session) return;

  const sent = socket.sendUpdateSettings(settingsPayload);
  if (!sent) {
    try {
      const res = await api.updateSettings(roomId, {
        player_id: state.session.player_id,
        ...settingsPayload,
      });
      setState({ room: normalizeSnapshot(res, state.room) }, { type: 'settings-rest' });
    } catch (err) {
      playError();
      showToast(err.message || 'Could not update settings.', { type: 'error' });
    }
  }
}

function handleStartGame() {
  const sent = socket.sendStartGame();
  if (!sent) {
    showToast('Still connecting to room. Try again in a moment.', { type: 'error' });
  }
}

function handleClaimPrize(claimType) {
  const { markedNumbers } = getState();
  const sent = socket.sendClaimPrize(claimType, markedNumbers);
  if (!sent) {
    showToast('Connection lost. Reconnecting…', { type: 'error' });
  }
}

async function handleLeaveRoom() {
  stopAutoDraw();
  stopSpeech();
  socket.disconnect();

  const { room, activeRoomId, session } = getState();
  const roomId = room?.room_id || activeRoomId;
  if (roomId && session && room?.status !== 'ended') {
    try {
      await api.leaveRoom(roomId, session.player_id);
    } catch {
      // Room might already be ended/removed
    }
  }

  resetRoomState();
  setState({ view: 'home' }, { type: 'left-room' });
}

function handleBackHomeFromSummary() {
  stopAutoDraw();
  stopSpeech();
  socket.disconnect();
  resetRoomState();
  setState({ view: 'home' }, { type: 'summary-home' });
}

// --- Global Topbar Listeners ---

document.addEventListener('pointerdown', unlockAudio, { once: true });

soundBtn.addEventListener('click', () => {
  const next = !getState().soundEnabled;
  setAudioPrefs({ soundEnabled: next });
  if (next) unlockAudio();
  showToast(next ? 'Sound effects on.' : 'Sound effects muted.', { duration: 1500 });
});

voiceBtn.addEventListener('click', () => {
  const next = !getState().voiceEnabled;
  setAudioPrefs({ voiceEnabled: next });
  if (!next) stopSpeech();
  showToast(next ? 'Voice caller on.' : 'Voice caller muted.', { duration: 1500 });
});

themeBtn.addEventListener('click', () => {
  const next = getState().theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
});

brandHomeBtn.addEventListener('click', () => {
  const state = getState();
  if (!state.session) return;
  if (state.view === 'summary') {
    handleBackHomeFromSummary();
  } else if (state.view === 'lobby' || state.view === 'game') {
    showToast('Use "Leave Room" to return to Home.', { duration: 2200 });
  }
});

logoutBtn.addEventListener('click', async () => {
  stopAutoDraw();
  stopSpeech();
  socket.disconnect();
  const { room, activeRoomId, session } = getState();
  const roomId = room?.room_id || activeRoomId;
  if (roomId && session && room?.status === 'waiting') {
    try {
      await api.leaveRoom(roomId, session.player_id);
    } catch {
      // Ignore cleanup errors
    }
  }
  resetRoomState();
  setSession(null);
  setState({ view: 'auth', openRooms: [], history: [] }, { type: 'logout' });
});

// --- Bootstrap & Session Restore ---

async function bootstrap() {
  renderTopbar(getState());
  const { session, activeRoomId } = getState();

  if (!session || !session.player_id) {
    setState({ view: 'auth' }, { type: 'boot' });
    return;
  }

  if (!activeRoomId) {
    setState({ view: 'home' }, { type: 'boot' });
    return;
  }

  try {
    const sync = await api.syncRoom(activeRoomId, session.player_id);
    const room = normalizeSnapshot(sync);
    const savedMarks = loadMarksForRoom(activeRoomId);
    const serverMarks = Array.isArray(sync.game?.marked_numbers) ? sync.game.marked_numbers : [];
    const mergedMarks = [...new Set([...savedMarks, ...serverMarks])];

    setActiveRoomId(room.room_id || activeRoomId);
    setMarkedNumbers(mergedMarks);

    const nextView =
      room.status === 'active' ? 'game' :
      room.status === 'ended' ? 'summary' : 'lobby';

    setState(
      {
        room,
        ticket: Array.isArray(sync.game?.ticket) ? sync.game.ticket : null,
        view: nextView,
      },
      { type: 'boot-restored' }
    );

    if (nextView === 'lobby' || nextView === 'game') {
      socket.connect(room.room_id || activeRoomId, session.player_id);
    }
    showToast(`Reconnected to room ${room.room_id || activeRoomId}.`, {
      type: 'success',
      duration: 2400,
    });
  } catch {
    resetRoomState({ keepMarks: false });
    setState({ view: 'home' }, { type: 'boot-fallback' });
  }
}

bootstrap();
