// Studio-grade Web Audio API Sound Effects Engine (Zero external files, ultra-low latency, 4 pleasant themes)

export const SFX_THEMES = [
  { id: 'crystal', label: 'Crystal Glass (ពិរោះថ្លា)' },
  { id: 'anime_chime', label: 'Anime Chime (សំឡេងរឿង Anime)' },
  { id: 'soft_pop', label: 'Soft Pop (ស្រាលស្រស់ស្រាយ)' },
  { id: 'studio_pro', label: 'Studio Pro (ទំនើបស្ទូឌីយោ)' },
];

let audioCtx = null;
let lastClickMs = 0;

const sfxState = {
  enabled: true,
  theme: 'crystal',
  volume: 0.45,
};

export function configureSfx({ enabled, theme, volume } = {}) {
  if (typeof enabled === 'boolean') sfxState.enabled = enabled;
  if (theme) sfxState.theme = theme;
  if (typeof volume === 'number' && Number.isFinite(volume)) {
    sfxState.volume = Math.max(0.05, Math.min(1.0, volume));
  }
}

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(ctx, { freq = 660, freqEnd = null, type = 'sine', start = 0, duration = 0.08, gain = 0.16 }) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }
  const peak = Math.max(0.001, gain * sfxState.volume);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(peak, now + Math.min(0.012, duration * 0.25));
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.015);
}

export function playSfx(kind = 'click', overrideTheme = null) {
  if (!sfxState.enabled && !overrideTheme) return;
  const ctx = getCtx();
  if (!ctx) return;

  // Debounce rapid clicks so it always feels crisp & never noisy
  if (kind === 'click') {
    const nowMs = Date.now();
    if (nowMs - lastClickMs < 45) return;
    lastClickMs = nowMs;
  }

  const theme = overrideTheme || sfxState.theme || 'crystal';

  try {
    if (kind === 'click') {
      if (theme === 'anime_chime') {
        playTone(ctx, { freq: 988, freqEnd: 1175, type: 'sine', duration: 0.055, gain: 0.14 });
      } else if (theme === 'soft_pop') {
        playTone(ctx, { freq: 420, freqEnd: 620, type: 'triangle', duration: 0.05, gain: 0.16 });
      } else if (theme === 'studio_pro') {
        playTone(ctx, { freq: 760, freqEnd: 520, type: 'sine', duration: 0.04, gain: 0.15 });
      } else {
        // crystal
        playTone(ctx, { freq: 880, freqEnd: 1046, type: 'sine', duration: 0.045, gain: 0.13 });
      }
      return;
    }

    if (kind === 'tab') {
      if (theme === 'anime_chime') {
        playTone(ctx, { freq: 659, freqEnd: 880, type: 'sine', duration: 0.075, gain: 0.15 });
      } else if (theme === 'soft_pop') {
        playTone(ctx, { freq: 340, freqEnd: 540, type: 'triangle', duration: 0.07, gain: 0.16 });
      } else {
        playTone(ctx, { freq: 587, freqEnd: 784, type: 'sine', duration: 0.065, gain: 0.14 });
      }
      return;
    }

    if (kind === 'stepDone' || kind === 'notify') {
      const notes =
        theme === 'anime_chime'
          ? [784, 1046.5, 1318.5]
          : theme === 'soft_pop'
          ? [523.25, 659.25]
          : theme === 'studio_pro'
          ? [659.25, 987.77]
          : [783.99, 1174.66];
      notes.forEach((f, idx) => {
        playTone(ctx, { freq: f, type: 'sine', start: idx * 0.07, duration: 0.18, gain: 0.18 });
      });
      return;
    }

    if (kind === 'success') {
      // Refreshing uplifting major-9th studio completion chord!
      const notes =
        theme === 'anime_chime'
          ? [587.33, 739.99, 880.0, 1174.66, 1479.98]
          : theme === 'soft_pop'
          ? [523.25, 659.25, 783.99, 1046.5]
          : theme === 'studio_pro'
          ? [440.0, 554.37, 659.25, 880.0]
          : [523.25, 659.25, 783.99, 987.77, 1174.66];
      notes.forEach((f, idx) => {
        playTone(ctx, {
          freq: f,
          type: idx === notes.length - 1 ? 'triangle' : 'sine',
          start: idx * 0.065,
          duration: 0.34,
          gain: 0.2,
        });
      });
      return;
    }

    if (kind === 'error') {
      playTone(ctx, { freq: 310, freqEnd: 240, type: 'triangle', start: 0, duration: 0.14, gain: 0.18 });
      playTone(ctx, { freq: 240, freqEnd: 185, type: 'triangle', start: 0.13, duration: 0.18, gain: 0.16 });
    }
  } catch {
    // AudioContext blocked or unavailable — fail silently
  }
}
