// Lobby view: Copyable Room ID, Live Player Roster, Host Prize Controls & max_full_houses Stepper

import { getState, isCurrentPlayerHost } from '../state.js';
import {
  copyToClipboard,
  escapeHtml,
  getInitials,
  icons,
  showToast,
} from '../ui.js';

const TOGGLE_PRIZES = [
  { key: 'early_5', enabledKey: 'early_5_enabled', label: 'Early 5', desc: 'First 5 called numbers on a ticket' },
  { key: 'first_row', enabledKey: 'first_row_enabled', label: 'Top Line (1st Row)', desc: 'All 5 numbers in the top row' },
  { key: 'second_row', enabledKey: 'second_row_enabled', label: 'Middle Line (2nd Row)', desc: 'All 5 numbers in the middle row' },
  { key: 'third_row', enabledKey: 'third_row_enabled', label: 'Bottom Line (3rd Row)', desc: 'All 5 numbers in the bottom row' },
  { key: 'corners', enabledKey: 'corners_enabled', label: 'Four Corners', desc: 'First & last of top and bottom rows' },
];

export function createLobbyView({ onUpdateSettings, onStartGame, onLeaveRoom }) {
  const root = document.createElement('section');
  root.className = 'view-container';
  root.setAttribute('aria-label', 'Room lobby');

  root.innerHTML = `
    <div class="view-header">
      <div class="view-header-meta">
        <div style="display:flex; align-items:center; gap: 10px; flex-wrap:wrap;">
          <h1 class="page-title">Room Lobby</h1>
          <span class="pill" id="lobby-ws-pill">
            <span class="status-dot" id="lobby-ws-dot"></span>
            <span id="lobby-ws-label">Connecting…</span>
          </span>
        </div>
        <p class="text-sm text-secondary" id="lobby-role-hint">
          Share the room code so players can join before the host starts.
        </p>
      </div>

      <div class="view-header-actions">
        <div class="room-code-bar">
          <span class="room-code-label">Room</span>
          <span class="room-code-value" id="lobby-room-code">—</span>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            id="copy-room-btn"
            aria-label="Copy Room ID"
          >
            ${icons.copy}
            <span>Copy</span>
          </button>
        </div>
        <button type="button" class="btn btn-danger-outline btn-sm" id="lobby-leave-btn">
          Leave Room
        </button>
      </div>
    </div>

    <div class="lobby-grid">
      <div class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="section-title">Players</h2>
            <p class="card-subtitle">Live roster synced across every device</p>
          </div>
          <span class="pill tabular-nums" id="lobby-player-count">0</span>
        </div>
        <div id="lobby-roster" class="list-stack" aria-live="polite"></div>

        <div style="margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid var(--border-subtle);" id="lobby-action-footer">
          <button type="button" class="btn btn-primary btn-lg btn-block" id="start-game-btn" hidden>
            ${icons.play}
            <span>Start Match</span>
          </button>
          <p class="text-sm text-secondary" id="waiting-for-host-msg" style="text-align:center;" hidden>
            Waiting for the host to start the match…
          </p>
        </div>
      </div>

      <div class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="section-title">Match Rules &amp; Prizes</h2>
            <p class="card-subtitle" id="settings-subtitle">
              Configure enabled prizes and Full House winners (1–5).
            </p>
          </div>
          <span class="pill pill-gold" id="settings-mode-pill">Live</span>
        </div>

        <div class="list-stack" id="lobby-settings-list">
          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">Full House Winners</span>
              <span class="setting-desc">How many players can win Full House (1–5)</span>
            </div>
            <div class="stepper" role="group" aria-label="Max Full House winners">
              <button type="button" class="stepper-btn" id="fh-dec-btn" aria-label="Decrease Full House winners">−</button>
              <span class="stepper-value" id="fh-value">1</span>
              <button type="button" class="stepper-btn" id="fh-inc-btn" aria-label="Increase Full House winners">+</button>
            </div>
          </div>

          ${TOGGLE_PRIZES.map(
            (p) => `
              <div class="setting-row">
                <div class="setting-info">
                  <span class="setting-label">${escapeHtml(p.label)}</span>
                  <span class="setting-desc">${escapeHtml(p.desc)}</span>
                </div>
                <label class="switch" aria-label="Toggle ${escapeHtml(p.label)}">
                  <input type="checkbox" data-prize-toggle="${p.key}" checked />
                  <span class="switch-track"><span class="switch-thumb"></span></span>
                </label>
              </div>
            `
          ).join('')}
        </div>
      </div>
    </div>
  `;

  const roomCodeEl = root.querySelector('#lobby-room-code');
  const copyBtn = root.querySelector('#copy-room-btn');
  const leaveBtn = root.querySelector('#lobby-leave-btn');
  const wsDot = root.querySelector('#lobby-ws-dot');
  const wsLabel = root.querySelector('#lobby-ws-label');
  const roleHintEl = root.querySelector('#lobby-role-hint');
  const playerCountEl = root.querySelector('#lobby-player-count');
  const rosterEl = root.querySelector('#lobby-roster');
  const startBtn = root.querySelector('#start-game-btn');
  const waitingMsg = root.querySelector('#waiting-for-host-msg');
  const settingsSubtitle = root.querySelector('#settings-subtitle');
  const settingsModePill = root.querySelector('#settings-mode-pill');
  const fhDecBtn = root.querySelector('#fh-dec-btn');
  const fhIncBtn = root.querySelector('#fh-inc-btn');
  const fhValueEl = root.querySelector('#fh-value');
  const toggleInputs = Array.from(root.querySelectorAll('[data-prize-toggle]'));

  function collectSettingsFromRoom(room) {
    const s = room?.settings || {};
    return {
      max_full_houses: s.max_full_houses ?? 1,
      early_5: s.early_5_enabled !== false,
      first_row: s.first_row_enabled !== false,
      second_row: s.second_row_enabled !== false,
      third_row: s.third_row_enabled !== false,
      corners: s.corners_enabled !== false,
    };
  }

  function pushSettingsPatch(patch) {
    const state = getState();
    if (!isCurrentPlayerHost(state)) return;
    const next = {
      ...collectSettingsFromRoom(state.room),
      ...patch,
    };
    next.max_full_houses = Math.min(5, Math.max(1, Number(next.max_full_houses) || 1));
    onUpdateSettings(next);
  }

  copyBtn.addEventListener('click', async () => {
    const roomId = getState().room?.room_id || getState().activeRoomId || '';
    if (!roomId) return;
    const ok = await copyToClipboard(roomId);
    if (ok) {
      copyBtn.innerHTML = `${icons.check}<span>Copied</span>`;
      showToast(`Copied room code: ${roomId}`, { type: 'success', duration: 2200 });
      setTimeout(() => {
        copyBtn.innerHTML = `${icons.copy}<span>Copy</span>`;
      }, 1800);
    } else {
      showToast(`Room code: ${roomId}`, { type: 'info' });
    }
  });

  leaveBtn.addEventListener('click', () => onLeaveRoom());

  startBtn.addEventListener('click', () => {
    startBtn.disabled = true;
    onStartGame();
    setTimeout(() => {
      startBtn.disabled = false;
    }, 900);
  });

  fhDecBtn.addEventListener('click', () => {
    const cur = getState().room?.settings?.max_full_houses ?? 1;
    if (cur > 1) pushSettingsPatch({ max_full_houses: cur - 1 });
  });

  fhIncBtn.addEventListener('click', () => {
    const cur = getState().room?.settings?.max_full_houses ?? 1;
    if (cur < 5) pushSettingsPatch({ max_full_houses: cur + 1 });
  });

  toggleInputs.forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.prizeToggle;
      pushSettingsPatch({ [key]: input.checked });
    });
  });

  function update(state) {
    const room = state.room;
    const isHost = isCurrentPlayerHost(state);
    const roomId = room?.room_id || state.activeRoomId || '—';
    roomCodeEl.textContent = roomId;

    // WS connection status pill
    wsDot.className = 'status-dot';
    if (state.wsStatus === 'connected') {
      wsDot.classList.add('online');
      wsLabel.textContent = 'Live';
    } else if (state.wsStatus === 'connecting' || state.wsStatus === 'reconnecting') {
      wsDot.classList.add('warn');
      wsLabel.textContent = state.wsStatus === 'reconnecting' ? 'Reconnecting…' : 'Connecting…';
    } else {
      wsDot.classList.add('offline');
      wsLabel.textContent = 'Offline';
    }

    roleHintEl.textContent = isHost
      ? 'You are the host. Adjust prize rules and start when everyone is ready.'
      : 'Rules update live as the host changes them.';

    // Roster
    const players = Array.isArray(room?.players) ? room.players : [];
    playerCountEl.textContent = String(players.length);
    const myId = state.session?.player_id;

    rosterEl.innerHTML = players.length
      ? players
          .map((p) => {
            const isYou = p.id === myId;
            const connected = p.is_connected !== false;
            return `
              <div class="list-item">
                <div class="player-row-left">
                  <div class="avatar ${p.is_host ? 'is-host' : ''}">${escapeHtml(getInitials(p.name))}</div>
                  <div class="list-item-main">
                    <div class="list-item-title">
                      <span>${escapeHtml(p.name || 'Player')}</span>
                      ${isYou ? '<span class="pill">You</span>' : ''}
                      ${p.is_host ? '<span class="pill pill-gold">Host</span>' : ''}
                    </div>
                    <div class="list-item-meta">
                      <span class="status-dot ${connected ? 'online' : 'offline'}"></span>
                      <span>${connected ? 'Connected' : 'Reconnecting'}</span>
                    </div>
                  </div>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="empty-state">Waiting for players to join…</div>`;

    // Host vs guest controls
    startBtn.hidden = !isHost;
    waitingMsg.hidden = isHost;
    settingsModePill.textContent = isHost ? 'Host Controls' : 'Read-Only';
    settingsModePill.className = isHost ? 'pill pill-gold' : 'pill';
    settingsSubtitle.textContent = isHost
      ? 'Toggle prizes on/off and set Full House winners (1–5). Changes sync immediately.'
      : 'Synced live from the host.';

    const s = room?.settings || {};
    const maxFh = Math.min(5, Math.max(1, Number(s.max_full_houses ?? 1)));
    fhValueEl.textContent = String(maxFh);
    fhDecBtn.disabled = !isHost || maxFh <= 1;
    fhIncBtn.disabled = !isHost || maxFh >= 5;

    toggleInputs.forEach((input) => {
      const def = TOGGLE_PRIZES.find((p) => p.key === input.dataset.prizeToggle);
      input.checked = def ? s[def.enabledKey] !== false : true;
      input.disabled = !isHost;
    });
  }

  update(getState());

  return {
    el: root,
    update,
    destroy() {},
  };
}
