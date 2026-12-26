// Home view: Create Room, Join by ID, Live Open Rooms list, Recent Match History

import { api } from '../api.js';
import { getState, setState } from '../state.js';
import {
  escapeHtml,
  formatTimestamp,
  generateRoomCode,
  icons,
  PRIZE_LABEL_MAP,
  showToast,
} from '../ui.js';

export function createHomeView({ onCreateRoom, onJoinRoom }) {
  let busy = false;
  let refreshTimer = null;

  const root = document.createElement('section');
  root.className = 'view-container';
  root.setAttribute('aria-label', 'Home dashboard');

  root.innerHTML = `
    <div class="view-header">
      <div class="view-header-meta">
        <h1 class="page-title" id="home-greeting">Welcome</h1>
        <p class="text-sm text-secondary">
          Host a fresh table or jump into an open room with your friends.
        </p>
      </div>
      <div class="view-header-actions">
        <button type="button" class="btn btn-secondary btn-sm" id="home-refresh-btn">
          ${icons.refresh}
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <div class="home-actions-grid">
      <div class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="section-title">Create Room</h2>
            <p class="card-subtitle">Start a new lobby as the host and configure prizes.</p>
          </div>
          <span class="pill pill-gold">Host</span>
        </div>

        <form class="form-stack" id="create-room-form" novalidate>
          <div class="field">
            <label class="field-label" for="create-room-id">Room ID</label>
            <div class="input-row">
              <input
                id="create-room-id"
                type="text"
                class="input mono"
                placeholder="e.g. FAMILY-90"
                maxlength="24"
                autocomplete="off"
                required
              />
              <button
                type="button"
                class="btn btn-secondary"
                id="generate-room-btn"
                title="Generate random room code"
              >Random</button>
            </div>
          </div>
          <div class="inline-error" id="create-room-error" role="alert" hidden></div>
          <button type="submit" class="btn btn-primary btn-block" id="create-room-btn">
            Create &amp; Enter Lobby
          </button>
        </form>
      </div>

      <div class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="section-title">Join Room</h2>
            <p class="card-subtitle">Enter a room code shared by your host.</p>
          </div>
          <span class="pill pill-sage">Player</span>
        </div>

        <form class="form-stack" id="join-room-form" novalidate>
          <div class="field">
            <label class="field-label" for="join-room-id">Room ID</label>
            <input
              id="join-room-id"
              type="text"
              class="input mono"
              placeholder="Paste room code"
              maxlength="24"
              autocomplete="off"
              required
            />
          </div>
          <div class="inline-error" id="join-room-error" role="alert" hidden></div>
          <button type="submit" class="btn btn-secondary btn-block" id="join-room-btn">
            Join Room
          </button>
        </form>
      </div>
    </div>

    <div class="home-lists-grid">
      <div class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="section-title">Open Rooms</h2>
            <p class="card-subtitle">Live waiting lobbies ready to join</p>
          </div>
          <span class="pill tabular-nums" id="open-rooms-count">0</span>
        </div>
        <div id="open-rooms-list" class="list-stack" aria-live="polite">
          <div class="empty-state">Loading open rooms…</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="section-title">Recent Match History</h2>
            <p class="card-subtitle">Completed games &amp; winners</p>
          </div>
          <span class="pill tabular-nums" id="history-count">0</span>
        </div>
        <div id="history-list" class="list-stack">
          <div class="empty-state">Loading match history…</div>
        </div>
      </div>
    </div>
  `;

  const greetingEl = root.querySelector('#home-greeting');
  const refreshBtn = root.querySelector('#home-refresh-btn');
  const createForm = root.querySelector('#create-room-form');
  const createInput = root.querySelector('#create-room-id');
  const createError = root.querySelector('#create-room-error');
  const createBtn = root.querySelector('#create-room-btn');
  const generateBtn = root.querySelector('#generate-room-btn');
  const joinForm = root.querySelector('#join-room-form');
  const joinInput = root.querySelector('#join-room-id');
  const joinError = root.querySelector('#join-room-error');
  const joinBtn = root.querySelector('#join-room-btn');
  const roomsCountEl = root.querySelector('#open-rooms-count');
  const roomsListEl = root.querySelector('#open-rooms-list');
  const historyCountEl = root.querySelector('#history-count');
  const historyListEl = root.querySelector('#history-list');

  createInput.value = generateRoomCode();

  function setError(el, message) {
    if (!message) {
      el.hidden = true;
      el.textContent = '';
    } else {
      el.hidden = false;
      el.textContent = message;
    }
  }

  function renderRooms(rooms) {
    roomsCountEl.textContent = String(rooms.length);
    if (!rooms.length) {
      roomsListEl.innerHTML = `
        <div class="empty-state">
          <strong>No open rooms right now</strong>
          Create a new room above to start a match.
        </div>
      `;
      return;
    }

    roomsListEl.innerHTML = rooms
      .map(
        (room) => `
          <div class="list-item">
            <div class="list-item-main">
              <div class="list-item-title">
                <span class="mono">${escapeHtml(room.room_id)}</span>
                <span class="pill pill-sage">Waiting</span>
              </div>
              <div class="list-item-meta">
                <span>Host: ${escapeHtml(room.host_name || 'Host')}</span>
                <span>•</span>
                <span class="tabular-nums">${room.player_count ?? 1} player${room.player_count === 1 ? '' : 's'}</span>
                <span>•</span>
                <span class="tabular-nums">${room.max_full_houses ?? 1} FH</span>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-join-room="${escapeHtml(room.room_id)}"
            >Join</button>
          </div>
        `
      )
      .join('');

    roomsListEl.querySelectorAll('[data-join-room]').forEach((btn) => {
      btn.addEventListener('click', () => handleJoin(btn.dataset.joinRoom));
    });
  }

  function renderHistory(matches) {
    historyCountEl.textContent = String(matches.length);
    if (!matches.length) {
      historyListEl.innerHTML = `
        <div class="empty-state">
          <strong>No finished matches yet</strong>
          Complete a game to see winners logged here.
        </div>
      `;
      return;
    }

    historyListEl.innerHTML = matches
      .slice(0, 10)
      .map((match) => {
        const w = match.winners || {};
        const badges = [];
        const fhList = Array.isArray(w.full_house) ? w.full_house : [];
        if (fhList.length) {
          const names = fhList.map((p) => (typeof p === 'object' ? p.name : p)).filter(Boolean);
          if (names.length) {
            badges.push(`<span class="pill pill-gold">Full House: ${escapeHtml(names.join(', '))}</span>`);
          }
        }
        ['early_5', 'first_row', 'second_row', 'third_row', 'corners'].forEach((key) => {
          const entry = w[key];
          if (!entry) return;
          const name = typeof entry === 'object' ? entry.name : entry;
          if (!name) return;
          badges.push(
            `<span class="pill">${escapeHtml(PRIZE_LABEL_MAP[key] || key)}: ${escapeHtml(name)}</span>`
          );
        });

        return `
          <div class="list-item" style="align-items: flex-start;">
            <div class="list-item-main">
              <div class="list-item-title">
                <span class="mono">${escapeHtml(match.room_id)}</span>
                <span class="text-xs text-muted">${escapeHtml(formatTimestamp(match.played_at))}</span>
              </div>
              <div class="list-item-meta">
                <span>Host: ${escapeHtml(match.host_name || 'Host')}</span>
              </div>
              ${badges.length ? `<div class="history-winners">${badges.join('')}</div>` : '<div class="text-xs text-muted">No winners recorded</div>'}
            </div>
          </div>
        `;
      })
      .join('');
  }

  async function loadDashboardData({ silent = false } = {}) {
    if (!silent) {
      refreshBtn.disabled = true;
    }
    try {
      const [roomsRes, historyRes] = await Promise.all([
        api.listRooms().catch(() => ({ rooms: getState().openRooms })),
        api.getHistory().catch(() => ({ matches: getState().history })),
      ]);
      const openRooms = Array.isArray(roomsRes?.rooms) ? roomsRes.rooms : [];
      const history = Array.isArray(historyRes?.matches) ? historyRes.matches : [];
      setState({ openRooms, history }, { type: 'home-data' });
    } finally {
      if (!silent) {
        refreshBtn.disabled = false;
      }
    }
  }

  async function handleJoin(rawId) {
    if (busy) return;
    const roomId = String(rawId || '').trim();
    if (!roomId) {
      setError(joinError, 'Please enter a Room ID.');
      joinInput.focus();
      return;
    }

    busy = true;
    setError(joinError, '');
    setError(createError, '');
    joinBtn.disabled = true;
    try {
      await onJoinRoom(roomId);
    } catch (err) {
      const msg = err.message || 'Could not join room.';
      setError(joinError, msg);
      showToast(msg, { type: 'error' });
    } finally {
      busy = false;
      joinBtn.disabled = false;
    }
  }

  generateBtn.addEventListener('click', () => {
    createInput.value = generateRoomCode();
    setError(createError, '');
    createInput.focus();
  });

  createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const roomId = createInput.value.trim();
    if (!roomId) {
      setError(createError, 'Please enter a Room ID.');
      createInput.focus();
      return;
    }

    busy = true;
    setError(createError, '');
    setError(joinError, '');
    createBtn.disabled = true;
    const prevText = createBtn.textContent;
    createBtn.textContent = 'Creating…';

    try {
      await onCreateRoom(roomId);
    } catch (err) {
      setError(createError, err.message || 'Could not create room.');
    } finally {
      busy = false;
      createBtn.disabled = false;
      createBtn.textContent = prevText;
    }
  });

  joinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    handleJoin(joinInput.value);
  });

  refreshBtn.addEventListener('click', () => loadDashboardData());

  function update(state) {
    const name = state.session?.username || 'Player';
    greetingEl.textContent = `Welcome, ${name}`;
    renderRooms(state.openRooms || []);
    renderHistory(state.history || []);
  }

  update(getState());
  loadDashboardData();
  refreshTimer = setInterval(() => loadDashboardData({ silent: true }), 10000);

  return {
    el: root,
    update,
    destroy() {
      clearInterval(refreshTimer);
    },
  };
}
