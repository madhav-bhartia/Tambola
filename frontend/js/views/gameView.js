// Active Game View: Caller ball, Host Draw + Auto-Draw, 9x3 Ticket, 1-90 Board, Prize Claims

import {
  getState,
  isCurrentPlayerHost,
  setAudioPrefs,
  setHighlightCalled,
  setMarkedNumbers,
  toggleMarkedNumber,
} from '../state.js';
import { playStamp, playUnstamp } from '../audio.js';
import { escapeHtml, icons, PRIZE_META, showToast } from '../ui.js';

export function createGameView({
  onDrawNumber,
  onClaimPrize,
  onLeaveRoom,
  onToggleAutoDraw,
  onChangeAutoDrawInterval,
}) {
  let boardExpandedMobile = false;
  let lastRenderedCurrent = null;
  let lastStampedNum = null;
  let stampedTimer = null;
  let confirmClear = false;
  let confirmClearTimer = null;

  const root = document.createElement('section');
  root.className = 'view-container';
  root.setAttribute('aria-label', 'Active Tambola game');

  root.innerHTML = `
    <div class="view-header">
      <div class="view-header-meta">
        <div style="display:flex; align-items:center; gap: 10px; flex-wrap:wrap;">
          <h1 class="page-title">Room <span class="mono" id="game-room-id">—</span></h1>
          <span class="pill" id="game-ws-pill">
            <span class="status-dot" id="game-ws-dot"></span>
            <span id="game-ws-label">Live</span>
          </span>
        </div>
        <div class="roster-strip" id="game-roster-strip" aria-label="Players in room"></div>
      </div>

      <div class="view-header-actions">
        <button type="button" class="btn btn-danger-outline btn-sm" id="game-leave-btn">
          Leave Room
        </button>
      </div>
    </div>

    <div class="caller-card" aria-label="Number caller">
      <div class="caller-stage">
        <div class="caller-ball-area">
          <div class="ball-stage is-empty" id="current-ball-stage" aria-live="polite" aria-atomic="true">
            <span class="ball-number" id="current-ball-number">—</span>
          </div>

          <div class="caller-meta">
            <div class="caller-stats-line">
              <span class="pill pill-crimson tabular-nums" id="drawn-count-pill">0 / 90 drawn</span>
              <span class="pill tabular-nums" id="remaining-count-pill">90 left</span>
              <span class="pill pill-gold" id="auto-status-pill" hidden>Auto-draw ON</span>
            </div>
            <div class="recent-balls" id="recent-balls-row" aria-label="Last 5 numbers drawn"></div>
          </div>
        </div>

        <div class="host-draw-controls" id="host-draw-controls" hidden>
          <button type="button" class="btn btn-primary btn-lg btn-draw" id="draw-number-btn">
            Draw Next Number
          </button>
          <div class="auto-draw-bar">
            <div class="interval-group" role="group" aria-label="Auto-draw interval">
              <button type="button" class="interval-btn" data-interval="4" aria-pressed="false">4s</button>
              <button type="button" class="interval-btn" data-interval="6" aria-pressed="true">6s</button>
              <button type="button" class="interval-btn" data-interval="8" aria-pressed="false">8s</button>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="auto-draw-toggle-btn">
              ${icons.play}
              <span>Auto-Draw</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="game-layout">
      <div class="game-primary-col">
        <div class="ticket-card" aria-label="Your Tambola ticket">
          <div class="ticket-toolbar">
            <div class="ticket-title-group">
              <h2 class="section-title">Your Ticket</h2>
              <span class="pill tabular-nums" id="ticket-marked-pill">0 / 15 marked</span>
            </div>
            <div class="ticket-controls">
              <button
                type="button"
                class="assist-toggle is-on"
                id="highlight-called-btn"
                aria-pressed="true"
              >
                <span class="assist-dot" aria-hidden="true"></span>
                <span>Highlight Called</span>
              </button>
              <button type="button" class="btn btn-ghost btn-sm" id="clear-marks-btn">
                Clear Marks
              </button>
            </div>
          </div>

          <div class="ticket-frame">
            <div class="ticket-grid" id="ticket-grid" role="grid" aria-label="3 by 9 Tambola ticket"></div>
          </div>

          <div class="ticket-legend">
            <div class="legend-group">
              <span class="legend-item"><span class="legend-swatch marked" aria-hidden="true"></span>Stamped</span>
              <span class="legend-item"><span class="legend-swatch called" aria-hidden="true"></span>Called &amp; unmarked</span>
            </div>
            <span class="text-xs text-muted">Tap a number to stamp it</span>
          </div>
        </div>

        <div class="card" aria-label="Prize claims">
          <div class="card-header card-header-tight">
            <div>
              <h2 class="section-title">Prizes &amp; Claims</h2>
              <p class="card-subtitle">Stamp your matching numbers, then hit Claim.</p>
            </div>
            <span class="pill pill-gold prize-counter" id="fh-counter-pill">FH 0 / 1</span>
          </div>
          <div class="prize-grid" id="prize-grid"></div>
        </div>
      </div>

      <div class="game-secondary-col">
        <div class="board-card is-collapsed" id="master-board-card" aria-label="1 to 90 master board">
          <div class="board-header">
            <div style="display:flex; align-items:center; gap: 8px;">
              <h2 class="section-title">Caller Board (1–90)</h2>
              <span class="pill tabular-nums" id="board-count-pill">0/90</span>
            </div>
            <button
              type="button"
              class="btn btn-secondary btn-sm board-toggle-btn"
              id="board-toggle-btn"
              aria-expanded="false"
              aria-controls="board-body"
            >
              <span>Show Board</span>
              ${icons.chevronDown}
            </button>
          </div>
          <div class="board-body" id="board-body">
            <div class="board-grid" id="master-board-grid"></div>
            <div class="board-legend">
              <span><span class="board-dot latest" aria-hidden="true"></span>Latest</span>
              <span><span class="board-dot called" aria-hidden="true"></span>Called</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const roomIdEl = root.querySelector('#game-room-id');
  const wsDot = root.querySelector('#game-ws-dot');
  const wsLabel = root.querySelector('#game-ws-label');
  const rosterStripEl = root.querySelector('#game-roster-strip');
  const leaveBtn = root.querySelector('#game-leave-btn');
  const ballStage = root.querySelector('#current-ball-stage');
  const ballNumberEl = root.querySelector('#current-ball-number');
  const drawnCountPill = root.querySelector('#drawn-count-pill');
  const remainingCountPill = root.querySelector('#remaining-count-pill');
  const autoStatusPill = root.querySelector('#auto-status-pill');
  const recentBallsEl = root.querySelector('#recent-balls-row');
  const hostControlsEl = root.querySelector('#host-draw-controls');
  const drawBtn = root.querySelector('#draw-number-btn');
  const intervalBtns = Array.from(root.querySelectorAll('[data-interval]'));
  const autoToggleBtn = root.querySelector('#auto-draw-toggle-btn');
  const ticketMarkedPill = root.querySelector('#ticket-marked-pill');
  const highlightBtn = root.querySelector('#highlight-called-btn');
  const clearMarksBtn = root.querySelector('#clear-marks-btn');
  const ticketGridEl = root.querySelector('#ticket-grid');
  const fhCounterPill = root.querySelector('#fh-counter-pill');
  const prizeGridEl = root.querySelector('#prize-grid');
  const boardCardEl = root.querySelector('#master-board-card');
  const boardCountPill = root.querySelector('#board-count-pill');
  const boardToggleBtn = root.querySelector('#board-toggle-btn');
  const boardGridEl = root.querySelector('#master-board-grid');

  // Pre-build 1-90 board cells once for fast updates
  const boardCellEls = new Map();
  for (let n = 1; n <= 90; n++) {
    const cell = document.createElement('div');
    cell.className = 'board-cell';
    cell.textContent = String(n);
    cell.dataset.num = String(n);
    boardGridEl.appendChild(cell);
    boardCellEls.set(n, cell);
  }

  leaveBtn.addEventListener('click', () => onLeaveRoom());

  drawBtn.addEventListener('click', () => {
    const room = getState().room;
    if (!room || room.remaining_count <= 0) return;
    onDrawNumber();
  });

  intervalBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = Number(btn.dataset.interval);
      setAudioPrefs({ autoDrawSeconds: sec });
      onChangeAutoDrawInterval(sec);
    });
  });

  autoToggleBtn.addEventListener('click', () => {
    onToggleAutoDraw();
  });

  highlightBtn.addEventListener('click', () => {
    const next = !getState().highlightCalled;
    setHighlightCalled(next);
  });

  clearMarksBtn.addEventListener('click', () => {
    if (!getState().markedNumbers.length) return;
    if (!confirmClear) {
      confirmClear = true;
      clearMarksBtn.textContent = 'Confirm Clear?';
      clearTimeout(confirmClearTimer);
      confirmClearTimer = setTimeout(() => {
        confirmClear = false;
        clearMarksBtn.textContent = 'Clear Marks';
      }, 2800);
      return;
    }
    confirmClear = false;
    clearTimeout(confirmClearTimer);
    clearMarksBtn.textContent = 'Clear Marks';
    setMarkedNumbers([]);
    showToast('Cleared ticket stamps.', { type: 'info', duration: 1800 });
  });

  boardToggleBtn.addEventListener('click', () => {
    boardExpandedMobile = !boardExpandedMobile;
    boardCardEl.classList.toggle('is-collapsed', !boardExpandedMobile);
    boardToggleBtn.setAttribute('aria-expanded', String(boardExpandedMobile));
    boardToggleBtn.querySelector('span').textContent = boardExpandedMobile ? 'Hide Board' : 'Show Board';
  });

  // Cache ticket DOM buttons so stamping & number draws preserve keyboard focus and animations
  let renderedTicketKey = null;
  const ticketCellEls = new Map();

  function renderTicket(state) {
    const ticket = state.ticket;
    const markedSet = new Set(state.markedNumbers || []);
    const drawnSet = new Set(state.room?.drawn_numbers || []);
    const latest = state.room?.current_number ?? null;
    const assist = Boolean(state.highlightCalled);

    if (!Array.isArray(ticket) || ticket.length !== 3) {
      ticketMarkedPill.textContent = 'Waiting for ticket…';
      if (renderedTicketKey !== 'EMPTY') {
        renderedTicketKey = 'EMPTY';
        ticketCellEls.clear();
        ticketGridEl.innerHTML = '';
        for (let i = 0; i < 27; i++) {
          const cell = document.createElement('div');
          cell.className = 'ticket-cell is-empty';
          ticketGridEl.appendChild(cell);
        }
      }
      return;
    }

    const ticketKey = JSON.stringify(ticket);
    if (ticketKey !== renderedTicketKey) {
      renderedTicketKey = ticketKey;
      ticketCellEls.clear();
      const frag = document.createDocumentFragment();
      for (let r = 0; r < 3; r++) {
        const row = Array.isArray(ticket[r]) ? ticket[r] : [];
        for (let c = 0; c < 9; c++) {
          const val = row[c];
          const isEmpty = val === '' || val === null || val === undefined;
          if (isEmpty) {
            const emptyCell = document.createElement('div');
            emptyCell.className = 'ticket-cell is-empty';
            emptyCell.setAttribute('role', 'gridcell');
            emptyCell.setAttribute('aria-hidden', 'true');
            frag.appendChild(emptyCell);
            continue;
          }

          const num = Number(val);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ticket-cell is-number';
          btn.setAttribute('role', 'gridcell');

          const span = document.createElement('span');
          span.className = 'ticket-num';
          span.textContent = String(num);
          btn.appendChild(span);

          btn.addEventListener('click', () => {
            const nowMarked = toggleMarkedNumber(num);
            if (nowMarked) {
              lastStampedNum = num;
              clearTimeout(stampedTimer);
              stampedTimer = setTimeout(() => {
                lastStampedNum = null;
                btn.classList.remove('just-stamped');
              }, 340);
              playStamp();
            } else {
              lastStampedNum = null;
              btn.classList.remove('just-stamped');
              playUnstamp();
            }
          });

          ticketCellEls.set(num, btn);
          frag.appendChild(btn);
        }
      }
      ticketGridEl.innerHTML = '';
      ticketGridEl.appendChild(frag);
    }

    let validMarkedCount = 0;
    for (const [num, btn] of ticketCellEls.entries()) {
      const isMarked = markedSet.has(num);
      if (isMarked) validMarkedCount += 1;
      const isCalled = drawnSet.has(num);
      const isCalledUnmarked = assist && isCalled && !isMarked;
      const isLatestUnmarked = assist && latest === num && !isMarked;

      btn.classList.toggle('is-marked', isMarked);
      btn.classList.toggle('just-stamped', isMarked && lastStampedNum === num);
      btn.classList.toggle('is-called-unmarked', isCalledUnmarked);
      btn.classList.toggle('is-latest-unmarked', isLatestUnmarked);
      btn.setAttribute('aria-pressed', String(isMarked));
      btn.setAttribute(
        'aria-label',
        `Number ${num}${isMarked ? ', stamped' : ''}${isCalled ? ', called' : ''}`
      );
    }

    ticketMarkedPill.textContent = `${validMarkedCount} / 15 marked`;
  }

  function renderPrizes(state) {
    const room = state.room;
    const settings = room?.settings || {};
    const winners = room?.winners || {};
    const fhWinners = Array.isArray(winners.full_house) ? winners.full_house : [];
    const maxFh = Math.min(5, Math.max(1, Number(settings.max_full_houses ?? 1)));
    const myId = state.session?.player_id;
    const hasDrawn = (room?.drawn_numbers?.length || 0) > 0;

    fhCounterPill.textContent = `Full House ${fhWinners.length} / ${maxFh}`;

    prizeGridEl.innerHTML = PRIZE_META.map((prize) => {
      if (prize.isSingle) {
        const enabled = settings[prize.enabledKey] !== false;
        const winner = winners[prize.key] || null;
        const swept = Boolean(state.sweptByPrize?.[prize.key]);

        let statusClass = '';
        let badgeHtml = '';
        let footerHtml = '';

        if (!enabled) {
          statusClass = 'is-disabled';
          badgeHtml = `<span class="pill">Disabled</span>`;
          footerHtml = `<span class="text-xs text-muted">Off for this match</span>`;
        } else if (winner) {
          statusClass = 'is-claimed';
          badgeHtml = `<span class="pill pill-sage">${swept ? 'Swept' : 'Claimed'}</span>`;
          footerHtml = `<span class="text-xs" style="font-weight:650; color: var(--accent-sage-text);">Winner: ${escapeHtml(winner.name || 'Player')}</span>`;
        } else {
          badgeHtml = `<span class="pill pill-gold">Enabled</span>`;
          footerHtml = `
            <span class="text-xs text-muted">Open</span>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-claim-type="${prize.key}"
              ${hasDrawn ? '' : 'disabled'}
            >Claim</button>
          `;
        }

        return `
          <div class="prize-item ${statusClass}">
            <div class="prize-head">
              <span class="prize-name">${escapeHtml(prize.label)}</span>
              ${badgeHtml}
            </div>
            <p class="prize-desc">${escapeHtml(prize.desc)}</p>
            <div class="prize-footer">${footerHtml}</div>
          </div>
        `;
      }

      // Full House (multi-winner up to maxFh)
      const isFull = fhWinners.length >= maxFh;
      const alreadyWon = fhWinners.some((w) => w.id === myId);
      const canClaim = !isFull && !alreadyWon && hasDrawn;

      const winnersChips = fhWinners.length
        ? `<div class="prize-winners-list">${fhWinners
            .map(
              (w, idx) =>
                `<span class="pill pill-gold">#${idx + 1} ${escapeHtml(w.name || 'Player')}</span>`
            )
            .join('')}</div>`
        : `<span class="text-xs text-muted">No Full House winners yet</span>`;

      return `
        <div class="prize-item is-full-house ${isFull ? 'is-claimed' : ''}">
          <div class="prize-head">
            <span class="prize-name">${escapeHtml(prize.label)}</span>
            <span class="pill ${isFull ? 'pill-sage' : 'pill-gold'} prize-counter">${fhWinners.length} / ${maxFh} claimed</span>
          </div>
          <p class="prize-desc">All 15 numbers on your ticket. Also sweeps any remaining unclaimed enabled prizes!</p>
          ${winnersChips}
          <div class="prize-footer">
            <span class="text-xs text-secondary">
              ${alreadyWon ? 'You already claimed Full House' : isFull ? 'All Full House slots filled' : 'Grand prize open'}
            </span>
            ${
              alreadyWon || isFull
                ? ''
                : `<button
                    type="button"
                    class="btn btn-gold btn-sm"
                    data-claim-type="full_house"
                    ${canClaim ? '' : 'disabled'}
                  >Claim Full House</button>`
            }
          </div>
        </div>
      `;
    }).join('');

    prizeGridEl.querySelectorAll('[data-claim-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.claimType;
        onClaimPrize(type);
      });
    });
  }

  function renderBoard(state) {
    const drawn = state.room?.drawn_numbers || [];
    const drawnSet = new Set(drawn);
    const latest = state.room?.current_number ?? null;

    boardCountPill.textContent = `${drawn.length}/90`;

    for (let n = 1; n <= 90; n++) {
      const cell = boardCellEls.get(n);
      if (!cell) continue;
      cell.classList.toggle('is-called', drawnSet.has(n));
      cell.classList.toggle('is-latest', latest === n);
    }
  }

  function update(state) {
    const room = state.room;
    const isHost = isCurrentPlayerHost(state);
    const drawn = room?.drawn_numbers || [];
    const current = room?.current_number ?? null;
    const remaining = room?.remaining_count ?? Math.max(0, 90 - drawn.length);

    roomIdEl.textContent = room?.room_id || state.activeRoomId || '—';

    // WS pill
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

    // Roster strip
    const players = Array.isArray(room?.players) ? room.players : [];
    rosterStripEl.innerHTML = players
      .map((p) => {
        const online = p.is_connected !== false;
        return `
          <span class="roster-chip ${online ? '' : 'is-disconnected'}">
            <span class="status-dot ${online ? 'online' : 'offline'}"></span>
            <span>${escapeHtml(p.name || 'Player')}${p.is_host ? ' ★' : ''}</span>
          </span>
        `;
      })
      .join('');

    // Caller ball
    if (current !== null) {
      ballStage.classList.remove('is-empty');
      ballNumberEl.textContent = String(current);
      if (current !== lastRenderedCurrent) {
        ballStage.classList.remove('is-fresh');
        void ballStage.offsetWidth; // trigger fresh CSS animation cleanly
        ballStage.classList.add('is-fresh');
        lastRenderedCurrent = current;
      }
    } else {
      ballStage.classList.add('is-empty');
      ballStage.classList.remove('is-fresh');
      ballNumberEl.textContent = '—';
      lastRenderedCurrent = null;
    }

    drawnCountPill.textContent = `${drawn.length} / 90 drawn`;
    remainingCountPill.textContent = `${remaining} left`;
    autoStatusPill.hidden = !state.autoDrawRunning;

    // Recent 5 numbers (excluding the very latest ball if we have more, or previous 5)
    const prevFive = drawn.length > 1
      ? drawn.slice(Math.max(0, drawn.length - 6), drawn.length - 1).reverse()
      : [];
    const slots = [];
    for (let i = 0; i < 5; i++) {
      if (prevFive[i] !== undefined) {
        slots.push(`<span class="recent-ball">${prevFive[i]}</span>`);
      } else {
        slots.push(`<span class="recent-ball is-empty">·</span>`);
      }
    }
    recentBallsEl.innerHTML = `<span class="recent-label">Recent</span>${slots.join('')}`;

    // Host controls
    hostControlsEl.hidden = !isHost;
    drawBtn.disabled = remaining <= 0;
    drawBtn.textContent = remaining <= 0 ? 'All 90 Numbers Drawn' : 'Draw Next Number';

    intervalBtns.forEach((btn) => {
      const sec = Number(btn.dataset.interval);
      btn.setAttribute('aria-pressed', String(sec === state.autoDrawSeconds));
    });

    autoToggleBtn.disabled = remaining <= 0 && !state.autoDrawRunning;
    if (state.autoDrawRunning) {
      autoToggleBtn.className = 'btn btn-gold btn-sm';
      autoToggleBtn.innerHTML = `${icons.pause}<span>Pause (${state.autoDrawSeconds}s)</span>`;
    } else {
      autoToggleBtn.className = 'btn btn-secondary btn-sm';
      autoToggleBtn.innerHTML = `${icons.play}<span>Auto-Draw</span>`;
    }

    // Highlight Called toggle state
    highlightBtn.classList.toggle('is-on', Boolean(state.highlightCalled));
    highlightBtn.setAttribute('aria-pressed', String(Boolean(state.highlightCalled)));

    renderTicket(state);
    renderPrizes(state);
    renderBoard(state);
  }

  update(getState());

  return {
    el: root,
    update,
    destroy() {
      clearTimeout(stampedTimer);
      clearTimeout(confirmClearTimer);
    },
  };
}
