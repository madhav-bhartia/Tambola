// Login / Register view with segmented tabs and inline error feedback

import { api } from '../api.js';
import { showToast } from '../ui.js';

export function createAuthView({ onAuthenticated }) {
  let mode = 'login'; // 'login' | 'register'
  let busy = false;

  const root = document.createElement('section');
  root.className = 'auth-wrapper view-container';
  root.setAttribute('aria-label', 'Account sign in');

  root.innerHTML = `
    <div class="auth-card card">
      <div class="auth-hero">
        <div class="auth-hero-mark" aria-hidden="true">T</div>
        <h1 class="page-title">Tambola Live</h1>
        <p class="text-sm text-secondary" style="margin-top: 6px;">
          Real-time multiplayer Housie with crisp caller sync and tactile tickets.
        </p>
      </div>

      <div class="segmented" role="tablist" aria-label="Authentication mode" style="margin-bottom: 1.25rem;">
        <button
          type="button"
          class="segmented-btn"
          role="tab"
          data-mode="login"
          aria-selected="true"
        >Sign In</button>
        <button
          type="button"
          class="segmented-btn"
          role="tab"
          data-mode="register"
          aria-selected="false"
        >Create Account</button>
      </div>

      <form class="form-stack" id="auth-form" novalidate>
        <div class="field">
          <label class="field-label" for="auth-username">Username</label>
          <input
            id="auth-username"
            name="username"
            type="text"
            class="input"
            autocomplete="username"
            placeholder="Enter your player name"
            maxlength="32"
            required
          />
        </div>

        <div class="field">
          <label class="field-label" for="auth-password">Password</label>
          <input
            id="auth-password"
            name="password"
            type="password"
            class="input"
            autocomplete="current-password"
            placeholder="Enter your password"
            required
          />
        </div>

        <div class="inline-error" id="auth-error" role="alert" hidden></div>

        <button type="submit" class="btn btn-primary btn-lg btn-block" id="auth-submit-btn">
          Sign In
        </button>
      </form>
    </div>
  `;

  const tabBtns = root.querySelectorAll('[data-mode]');
  const form = root.querySelector('#auth-form');
  const usernameInput = root.querySelector('#auth-username');
  const passwordInput = root.querySelector('#auth-password');
  const errorBox = root.querySelector('#auth-error');
  const submitBtn = root.querySelector('#auth-submit-btn');

  function setError(message) {
    if (!message) {
      errorBox.hidden = true;
      errorBox.textContent = '';
    } else {
      errorBox.hidden = false;
      errorBox.textContent = message;
    }
  }

  function setMode(nextMode) {
    mode = nextMode === 'register' ? 'register' : 'login';
    setError('');
    tabBtns.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.setAttribute('aria-selected', String(active));
    });
    passwordInput.setAttribute(
      'autocomplete',
      mode === 'register' ? 'new-password' : 'current-password'
    );
    submitBtn.textContent = mode === 'register' ? 'Create Account' : 'Sign In';
    usernameInput.focus();
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!busy) setMode(btn.dataset.mode);
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username) {
      setError('Please enter a username.');
      usernameInput.focus();
      return;
    }
    if (!password) {
      setError('Please enter a password.');
      passwordInput.focus();
      return;
    }

    busy = true;
    setError('');
    submitBtn.disabled = true;
    const prevLabel = submitBtn.textContent;
    submitBtn.textContent = mode === 'register' ? 'Creating account…' : 'Signing in…';

    try {
      if (mode === 'register') {
        const res = await api.register(username, password);
        showToast(res.message || `Welcome, ${username}!`, { type: 'success' });
        onAuthenticated({ player_id: res.player_id, username });
      } else {
        const res = await api.login(username, password);
        showToast(`Welcome back, ${res.username}!`, { type: 'success' });
        onAuthenticated({ player_id: res.player_id, username: res.username });
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      busy = false;
      submitBtn.disabled = false;
      submitBtn.textContent = prevLabel;
    }
  });

  return {
    el: root,
    update() {},
    destroy() {},
  };
}
