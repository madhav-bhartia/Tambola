// Summary View: Complete winner podium (including swept prizes), match stats, Back to Home

import { getState } from '../state.js';
import { escapeHtml, icons, PRIZE_LABEL_MAP, PRIZE_META } from '../ui.js';

export function createSummaryView({ onBackHome }) {
  const root = document.createElement('section');
  root.className = 'view-container';
  root.setAttribute('aria-label', 'Match summary');

  root.innerHTML = `
    <div class="summary-wrapper">
      <div class="summary-hero">
        <div class="summary-crown" aria-hidden="true">${icons.crown}</div>
        <h1 class="page-title">Match Complete</h1>
        <p class="text-sm text-secondary" id="summary-subtitle" style="margin-top: 6px;">
          All Full Houses have been claimed.
        </p>
      </div>

      <div class="stats-row" id="summary-stats"></div>

      <div class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="section-title">Winner Podium</h2>
            <p class="card-subtitle">Every prize outcome from this match</p>
          </div>
          <span class="pill pill-gold mono" id="summary-room-badge">Room</span>
        </div>
        <div class="podium-grid" id="summary-podium"></div>
      </div>

      <div style="display:flex; justify-content:center;">
        <button type="button" class="btn btn-primary btn-lg" id="summary-home-btn">
          Back to Home
        </button>
      </div>
    </div>
  `;

  const subtitleEl = root.querySelector('#summary-subtitle');
  const statsEl = root.querySelector('#summary-stats');
  const roomBadgeEl = root.querySelector('#summary-room-badge');
  const podiumEl = root.querySelector('#summary-podium');
  const homeBtn = root.querySelector('#summary-home-btn');

  homeBtn.addEventListener('click', () => onBackHome());

  function update(state) {
    const room = state.room || {};
    const settings = room.settings || {};
    const winners = room.winners || {};
    const fhWinners = Array.isArray(winners.full_house) ? winners.full_house : [];
    const players = Array.isArray(room.players) ? room.players : [];
    const drawn = Array.isArray(room.drawn_numbers) ? room.drawn_numbers : [];
    const sweptByPrize = state.sweptByPrize || {};

    const hostPlayer = players.find((p) => p.id === room.host_id || p.is_host);
    subtitleEl.textContent =
      state.gameOverInfo?.message || 'Thanks for playing Tambola Live!';
    roomBadgeEl.textContent = room.room_id || 'Match';

    statsEl.innerHTML = `
      <div class="stat-box">
        <div class="stat-label">Numbers Drawn</div>
        <div class="stat-value">${drawn.length} / 90</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Players</div>
        <div class="stat-value">${players.length || '—'}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Full House Slots</div>
        <div class="stat-value">${fhWinners.length} / ${settings.max_full_houses ?? 1}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Host</div>
        <div class="stat-value" style="font-size: 1.05rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          ${escapeHtml(hostPlayer?.name || 'Host')}
        </div>
      </div>
    `;

    // Build swept prizes per player name so Full House card displays swept badges clearly
    const sweptByWinnerName = {};
    Object.entries(sweptByPrize).forEach(([prizeKey, winnerName]) => {
      if (!winnerName) return;
      if (!sweptByWinnerName[winnerName]) sweptByWinnerName[winnerName] = [];
      sweptByWinnerName[winnerName].push(PRIZE_LABEL_MAP[prizeKey] || prizeKey);
    });

    const cards = [];

    // Grand Full House podium card
    const fhWinnerRows = fhWinners.length
      ? fhWinners
          .map((w, idx) => {
            const name = w?.name || 'Player';
            const swept = sweptByWinnerName[name] || [];
            const sweptHtml = swept.length
              ? `<div class="podium-swept">${swept
                  .map((label) => `<span class="pill pill-sage">Swept: ${escapeHtml(label)}</span>`)
                  .join('')}</div>`
              : '';
            return `
              <div style="display:flex; flex-direction:column; gap:4px; padding:8px 0; border-top:${idx > 0 ? '1px solid var(--border-subtle)' : 'none'};">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <span class="pill pill-gold">#${idx + 1}</span>
                  <span class="podium-winner">${escapeHtml(name)}</span>
                </div>
                ${sweptHtml}
              </div>
            `;
          })
          .join('')
      : `<div class="text-sm text-secondary">No Full House winner this match.</div>`;

    cards.push(`
      <div class="podium-card is-grand">
        <span class="podium-rank">Full House Champion${fhWinners.length > 1 ? 's' : ''}</span>
        ${fhWinnerRows}
      </div>
    `);

    // Secondary prizes
    PRIZE_META.filter((p) => p.isSingle).forEach((prize) => {
      const enabled = settings[prize.enabledKey] !== false;
      const winner = winners[prize.key] || null;
      const wasSwept = Boolean(sweptByPrize[prize.key]);

      let bodyHtml;
      if (!enabled) {
        bodyHtml = `<span class="pill">Disabled</span>`;
      } else if (winner) {
        bodyHtml = `
          <div class="podium-winner">${escapeHtml(winner.name || 'Player')}</div>
          ${wasSwept ? '<span class="pill pill-sage" style="align-self:flex-start;">Swept via Full House</span>' : ''}
        `;
      } else {
        bodyHtml = `<span class="text-sm text-muted">Unclaimed</span>`;
      }

      cards.push(`
        <div class="podium-card">
          <span class="podium-rank" style="color: var(--text-secondary);">${escapeHtml(prize.label)}</span>
          ${bodyHtml}
        </div>
      `);
    });

    podiumEl.innerHTML = cards.join('');
  }

  update(getState());

  return {
    el: root,
    update,
    destroy() {},
  };
}
