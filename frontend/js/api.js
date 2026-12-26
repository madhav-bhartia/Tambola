// REST API wrapper with structured error handling

export class ApiError extends Error {
  constructor(message, { status = 0, reason = 'REQUEST_FAILED', data = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.reason = reason;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const init = {
    method: options.method || 'GET',
    headers,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('Unable to reach the server. Check your connection and try again.', {
      status: 0,
      reason: 'NETWORK_ERROR',
    });
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    try {
      const text = await response.text();
      data = text ? { message: text } : null;
    } catch {
      data = null;
    }
  }

  if (!response.ok || (data && data.status === false)) {
    const message =
      (data && (data.message || data.detail)) ||
      `Request failed (${response.status})`;
    const reason = (data && data.reason) || `HTTP_${response.status}`;
    throw new ApiError(message, { status: response.status, reason, data });
  }

  return data;
}

export const api = {
  register(username, password) {
    return request('/api/auth/register', {
      method: 'POST',
      body: { username, password },
    });
  },

  login(username, password) {
    return request('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
  },

  listRooms() {
    return request('/api/rooms');
  },

  getHistory() {
    return request('/api/history');
  },

  createRoom(roomId, playerId, playerName) {
    return request('/api/rooms/create', {
      method: 'POST',
      body: { room_id: roomId, player_id: playerId, player_name: playerName },
    });
  },

  joinRoom(roomId, playerId, playerName) {
    return request(`/api/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      body: { player_id: playerId, player_name: playerName },
    });
  },

  leaveRoom(roomId, playerId) {
    return request(`/api/rooms/${encodeURIComponent(roomId)}/remove`, {
      method: 'POST',
      body: { player_id: playerId },
    });
  },

  updateSettings(roomId, payload) {
    return request(`/api/rooms/${encodeURIComponent(roomId)}/settingsUpdate`, {
      method: 'POST',
      body: payload,
    });
  },

  syncRoom(roomId, playerId) {
    return request(
      `/api/rooms/${encodeURIComponent(roomId)}/sync/${encodeURIComponent(playerId)}`
    );
  },
};
