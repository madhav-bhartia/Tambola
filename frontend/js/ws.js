// WebSocket client with auto-reconnect and typed action helpers

const MAX_RECONNECT_ATTEMPTS = 6;
const BASE_DELAY_MS = 900;

export class TambolaSocket {
  constructor({ onEvent, onStatus }) {
    this.onEvent = onEvent;
    this.onStatus = onStatus;
    this.ws = null;
    this.roomId = null;
    this.playerId = null;
    this.manualClose = false;
    this.attempts = 0;
    this.reconnectTimer = null;
  }

  connect(roomId, playerId) {
    this.disconnect();
    this.roomId = roomId;
    this.playerId = playerId;
    this.manualClose = false;
    this.attempts = 0;
    this._open();
  }

  _open() {
    if (!this.roomId || !this.playerId) return;
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${protocol}://${location.host}/ws/rooms/${encodeURIComponent(this.roomId)}/${encodeURIComponent(this.playerId)}`;

    this._setStatus(this.attempts > 0 ? 'reconnecting' : 'connecting');

    let socket;
    try {
      socket = new WebSocket(url);
    } catch {
      this._scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.addEventListener('open', () => {
      if (this.ws !== socket) return;
      this.attempts = 0;
      this._setStatus('connected');
    });

    socket.addEventListener('message', (event) => {
      if (this.ws !== socket) return;
      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
      if (this.onEvent) {
        this.onEvent(payload);
      }
    });

    socket.addEventListener('close', () => {
      if (this.ws !== socket) return;
      this.ws = null;
      if (this.manualClose) {
        this._setStatus('disconnected');
        return;
      }
      this._scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      // Close event handles reconnect cleanly
    });
  }

  _scheduleReconnect() {
    if (this.manualClose || this.attempts >= MAX_RECONNECT_ATTEMPTS) {
      this._setStatus('disconnected');
      return;
    }
    this.attempts += 1;
    const delay = Math.min(8000, BASE_DELAY_MS * Math.pow(1.6, this.attempts - 1));
    this._setStatus('reconnecting');
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (!this.manualClose) {
        this._open();
      }
    }, delay);
  }

  _setStatus(status) {
    if (this.onStatus) this.onStatus(status);
  }

  disconnect() {
    this.manualClose = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close(1000, 'Client disconnect');
      } catch {
        // Ignore
      }
    }
    this._setStatus('disconnected');
  }

  isOpen() {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  send(payload) {
    if (!this.isOpen()) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  sendUpdateSettings({ max_full_houses, early_5, first_row, second_row, third_row, corners }) {
    return this.send({
      action: 'UPDATE_SETTINGS',
      max_full_houses,
      early_5,
      first_row,
      second_row,
      third_row,
      corners,
    });
  }

  sendStartGame() {
    return this.send({ action: 'START_GAME' });
  }

  sendDrawNumber() {
    return this.send({ action: 'DRAW_NUMBER' });
  }

  sendClaimPrize(claimType, markedNumbers) {
    return this.send({
      action: 'CLAIM_PRIZE',
      claim_type: claimType,
      marked_numbers: markedNumbers,
    });
  }
}
