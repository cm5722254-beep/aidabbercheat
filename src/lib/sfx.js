// Celestial Studio-Grade Web Audio API Harmonic Sound Effects Engine
// Zero external audio files, ultra-low latency, lush bell/harp overtones

export const SFX_THEMES = [
  { id: 'crystal', label: 'Celestial Cloud Harp (ពិរោះថ្លាសួគ៌ា)' },
  { id: 'anime_chime', label: 'Anime Chime (សំឡេងរឿង Anime)' },
  { id: 'soft_pop', label: 'Soft Cloud Pop (ស្រាលស្រស់ស្រាយ)' },
  { id: 'studio_pro', label: 'Studio Pro (ទំនើបស្ទូឌីយោ)' },
];

let audioCtx = null;
let lastClickMs = 0;

const sfxState = {
  enabled: true,
  theme: 'crystal',
  volume: 0.48,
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

function playTone(ctx, { freq = 660, freqEnd = null, type = 'sine', start = 0, duration = 0.09, gain = 0.16 }) {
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
  amp.gain.linearRampToValueAtTime(peak, now + Math.min(0.012, duration * 0.22));
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playHarmonicBell(ctx, freq, start = 0, duration = 0.22, gain = 0.14) {
  playTone(ctx, { freq, type: 'sine', start, duration, gain });
  playTone(ctx, { freq: freq * 2.0, type: 'sine', start, duration: duration * 0.65, gain: gain * 0.28 });
}

export function playSfx(kind = 'click', overrideTheme = null) {
  if (!sfxState.enabled && !overrideTheme) return;
  const ctx = getCtx();
  if (!ctx) return;

  if (kind === 'click') {
    const nowMs = Date.now();
    if (nowMs - lastClickMs < 55) return;
    lastClickMs = nowMs;
  }

  const theme = overrideTheme || sfxState.theme || 'crystal';

  try {
    if (kind === 'click') {
      if (theme === 'anime_chime') {
        playHarmonicBell(ctx, 1046.5, 0, 0.085, 0.12);
      } else if (theme === 'soft_pop') {
        playTone(ctx, { freq: 440, freqEnd: 680, type: 'triangle', duration: 0.055, gain: 0.15 });
      } else if (theme === 'studio_pro') {
        playTone(ctx, { freq: 760, freqEnd: 540, type: 'sine', duration: 0.045, gain: 0.14 });
      } else {
        // Celestial crystal glass droplet
        playTone(ctx, { freq: 880, freqEnd: 1174.66, type: 'sine', duration: 0.06, gain: 0.12 });
        playTone(ctx, { freq: 1760, type: 'sine', start: 0.008, duration: 0.045, gain: 0.035 });
      }
      return;
    }

    if (kind === 'toggle') {
      // Smooth Eclipse Day/Night celestial sweep
      playHarmonicBell(ctx, 587.33, 0, 0.16, 0.14);
      playHarmonicBell(ctx, 880.0, 0.06, 0.22, 0.15);
      return;
    }

    if (kind === 'open') {
      // Airy ascending cloud harp chord for modals
      [523.25, 659.25, 987.77].forEach((f, idx) => {
        playHarmonicBell(ctx, f, idx * 0.045, 0.24, 0.12);
      });
      return;
    }

    if (kind === 'tab') {
      if (theme === 'anime_chime') {
        playHarmonicBell(ctx, 659.25, 0, 0.1, 0.12);
        playHarmonicBell(ctx, 987.77, 0.04, 0.12, 0.11);
      } else if (theme === 'soft_pop') {
        playTone(ctx, { freq: 360, freqEnd: 580, type: 'triangle', duration: 0.075, gain: 0.15 });
      } else {
        playTone(ctx, { freq: 587.33, freqEnd: 880.0, type: 'sine', duration: 0.08, gain: 0.13 });
        playTone(ctx, { freq: 1174.66, type: 'sine', start: 0.03, duration: 0.09, gain: 0.05 });
      }
      return;
    }

    if (kind === 'stepDone' || kind === 'notify') {
      const notes =
        theme === 'anime_chime'
          ? [783.99, 1046.5, 1318.51]
          : theme === 'soft_pop'
          ? [523.25, 659.25, 783.99]
          : theme === 'studio_pro'
          ? [659.25, 987.77]
          : [783.99, 1174.66, 1567.98];
      notes.forEach((f, idx) => {
        playHarmonicBell(ctx, f, idx * 0.065, 0.22, 0.14);
      });
      return;
    }

    if (kind === 'success') {
      // Uplifting Celestial Major-9th Harp Arpeggio
      const notes =
        theme === 'anime_chime'
          ? [587.33, 739.99, 880.0, 1174.66, 1479.98]
          : theme === 'soft_pop'
          ? [523.25, 659.25, 783.99, 1046.5]
          : theme === 'studio_pro'
          ? [440.0, 554.37, 659.25, 880.0]
          : [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
      notes.forEach((f, idx) => {
        playHarmonicBell(ctx, f, idx * 0.06, 0.38, 0.15);
      });
      return;
    }

    if (kind === 'error') {
      playTone(ctx, { freq: 310, freqEnd: 240, type: 'triangle', start: 0, duration: 0.14, gain: 0.17 });
      playTone(ctx, { freq: 240, freqEnd: 185, type: 'triangle', start: 0.13, duration: 0.18, gain: 0.15 });
    }
  } catch {
    // AudioContext blocked or unavailable — fail silently
  }
}
