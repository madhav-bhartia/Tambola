// Synthesized Web Audio API chimes & SpeechSynthesis number caller

import { getState } from './state.js';

let audioCtx = null;

function ensureContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio() {
  if (getState().soundEnabled) {
    ensureContext();
  }
}

function playTone({ freq, endFreq = null, duration = 0.12, gain = 0.12, type = 'sine', delay = 0 }) {
  if (!getState().soundEnabled) return;
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }

  vol.gain.setValueAtTime(0.0001, now);
  vol.gain.exponentialRampToValueAtTime(gain, now + 0.012);
  vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(vol);
  vol.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playStamp() {
  // Tactile ink dauber thump
  playTone({ freq: 210, endFreq: 95, duration: 0.075, gain: 0.14, type: 'triangle' });
}

export function playUnstamp() {
  playTone({ freq: 160, endFreq: 210, duration: 0.06, gain: 0.06, type: 'sine' });
}

export function playDraw() {
  // Crisp brass-ball pop
  playTone({ freq: 520, endFreq: 690, duration: 0.085, gain: 0.09, type: 'triangle' });
  playTone({ freq: 780, duration: 0.12, gain: 0.055, type: 'sine', delay: 0.045 });
}

export function playWin() {
  // Bright ascending triad chime
  playTone({ freq: 523.25, duration: 0.18, gain: 0.10, type: 'triangle', delay: 0 });
  playTone({ freq: 659.25, duration: 0.18, gain: 0.10, type: 'triangle', delay: 0.09 });
  playTone({ freq: 783.99, duration: 0.28, gain: 0.11, type: 'triangle', delay: 0.18 });
}

export function playGameOver() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    playTone({ freq, duration: 0.26 + idx * 0.06, gain: 0.10, type: 'triangle', delay: idx * 0.1 });
  });
}

export function playError() {
  playTone({ freq: 220, endFreq: 165, duration: 0.16, gain: 0.09, type: 'sawtooth' });
}

export function speakNumber(num) {
  if (!getState().voiceEnabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const n = Number(num);
  if (!Number.isInteger(n) || n < 1 || n > 90) return;

  try {
    window.speechSynthesis.cancel();
    const label = n < 10 ? `Single number ${n}` : String(n);
    const utterance = new SpeechSynthesisUtterance(label);
    utterance.rate = 0.96;
    utterance.pitch = 1.02;
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Graceful silent fallback
  }
}

export function speakText(text) {
  if (!getState().voiceEnabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Graceful silent fallback
  }
}

export function stopSpeech() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}
