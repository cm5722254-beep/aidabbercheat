import React, { useEffect, useRef } from 'react';
import {
  Sparkles,
  Trees,
  Sun,
  Moon,
  Swords,
  Flower2,
  Palette,
  X,
  Check,
  Play,
  Layers,
  Cherry,
  Upload,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { THEME_STYLES, getThemeStyle } from '../data/themes';
import { ChristmasLightsStrip } from './ChristmasDecor';

export const ANIMATION_MODES = [
  { id: 'auto', labelKm: 'តាម Theme', labelEn: 'Match Theme' },
  { id: 'snow', labelKm: 'ព្រិលធ្លាក់', labelEn: 'Snowfall' },
  { id: 'petals', labelKm: 'ផ្ការសាត់', labelEn: 'Blossoms' },
  { id: 'lanterns', labelKm: 'ប្រទីបហោះ', labelEn: 'Lanterns' },
  { id: 'fireworks', labelKm: 'កាំជ្រួចផ្ទុះ', labelEn: 'Fireworks' },
  { id: 'qi_aura', labelKm: 'ពន្លឺអមតៈ', labelEn: 'Spirit Qi' },
  { id: 'off', labelKm: 'បិទ', labelEn: 'Off' },
];

function ThemeIcon({ id, className = 'w-4 h-4' }) {
  switch (id) {
    case 'christmas':
      return <Trees className={className} />;
    case 'khmer_new_year':
      return <Sun className={className} />;
    case 'water_festival':
      return <Moon className={className} />;
    case 'new_year':
      return <Sparkles className={className} />;
    case 'japanese_anime':
      return <Cherry className={className} />;
    case 'donghua':
      return <Swords className={className} />;
    case 'ancient_china':
      return <Flower2 className={className} />;
    default:
      return <Layers className={className} />;
  }
}

export function ThemeWallpaperBackdrop({
  themeStyle = 'christmas',
  customBgUrl = '',
  bgOpacity = 0.42,
  paused = false,
}) {
  const th = getThemeStyle(themeStyle);
  const src = customBgUrl || th.image;
  if (!src) return null;
  const clampedOpacity = Math.max(0, Math.min(0.85, Number(bgOpacity ?? 0.42)));
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden theme-wallpaper-layer"
    >
      <img
        src={src}
        alt=""
        style={{ opacity: clampedOpacity }}
        className={`w-full h-full object-cover object-center select-none transition-opacity duration-300 ${
          paused ? '' : 'theme-bg-kenburns'
        }`}
      />
      <div className="absolute inset-0 theme-wallpaper-scrim" />
    </div>
  );
}

/**
 * Ultra-Light 24 FPS Pro Canvas Animation Engine
 * Supports 6 playable effects (snow, petals, lanterns, fireworks, qi_aura, auto)
 * Automatically pauses while dubbing/exporting (paused=true) so low/mid-spec PCs NEVER flicker!
 */
export function ThemeCanvasOverlay({
  themeStyle = 'christmas',
  animationMode = 'auto',
  enabled = true,
  paused = false,
}) {
  const canvasRef = useRef(null);

  const resolvedMode = (() => {
    if (!enabled || paused || animationMode === 'off') return 'off';
    if (animationMode && animationMode !== 'auto') return animationMode;
    switch (themeStyle) {
      case 'christmas':
        return 'snow';
      case 'khmer_new_year':
      case 'japanese_anime':
      case 'ancient_china':
        return 'petals';
      case 'water_festival':
        return 'lanterns';
      case 'new_year':
        return 'fireworks';
      case 'donghua':
        return 'qi_aura';
      default:
        return 'off';
    }
  })();

  useEffect(() => {
    if (resolvedMode === 'off') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const COUNT = resolvedMode === 'lanterns' ? 20 : 28;
    const particles = Array.from({ length: COUNT }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.6 + Math.random() * 2.8,
      vx: (Math.random() - 0.5) * 0.7,
      vy: 0.75 + Math.random() * 1.35,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.025 + Math.random() * 0.03,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.055,
      alpha: 0.34 + Math.random() * 0.52,
      variant: i % 4,
    }));

    const bursts = [];
    let tick = 0;
    let lastTime = 0;
    const FRAME_MS = 42; // Smooth 24 FPS — zero GPU TDR flicker

    const render = (now) => {
      animId = window.requestAnimationFrame(render);
      if (now - lastTime < FRAME_MS) return;
      lastTime = now;
      tick += 1;

      ctx.clearRect(0, 0, width, height);
      const isLight = document.documentElement.classList.contains('light');

      if (resolvedMode === 'fireworks' && tick % 44 === 0) {
        const bx = width * (0.14 + Math.random() * 0.72);
        const by = height * (0.12 + Math.random() * 0.36);
        const colors = ['#fbbf24', '#f472b6', '#a78bfa', '#38bdf8', '#f87171'];
        const col = colors[Math.floor(Math.random() * colors.length)];
        for (let k = 0; k < 18; k++) {
          const ang = (Math.PI * 2 * k) / 18 + Math.random() * 0.18;
          const spd = 1.6 + Math.random() * 2.4;
          bursts.push({
            x: bx,
            y: by,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 32,
            maxLife: 32,
            col,
          });
        }
      }

      for (let b = bursts.length - 1; b >= 0; b--) {
        const sp = bursts[b];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.05;
        sp.life -= 1;
        if (sp.life <= 0) {
          bursts.splice(b, 1);
          continue;
        }
        ctx.globalAlpha = (sp.life / sp.maxLife) * (isLight ? 0.65 : 0.92);
        ctx.fillStyle = sp.col;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += p.phaseSpeed;
        p.rot += p.rotSpeed;

        if (resolvedMode === 'lanterns' || resolvedMode === 'qi_aura') {
          p.y -= p.vy * 0.85;
          p.x += Math.sin(p.phase) * 0.6;
          if (p.y < -16) {
            p.y = height + 16;
            p.x = Math.random() * width;
          }
        } else {
          p.y += p.vy;
          p.x += p.vx + Math.sin(p.phase) * 0.7;
          if (p.y > height + 16) {
            p.y = -16;
            p.x = Math.random() * width;
          }
        }
        if (p.x > width + 16) p.x = -16;
        if (p.x < -16) p.x = width + 16;

        const a = isLight ? Math.min(0.95, p.alpha * 1.05) : p.alpha;

        if (resolvedMode === 'snow') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (isLight ? 1.15 : 1.0), 0, Math.PI * 2);
          ctx.fillStyle =
            p.variant === 0
              ? isLight
                ? `rgba(217, 119, 6, ${a.toFixed(2)})`
                : `rgba(253, 224, 71, ${a.toFixed(2)})`
              : isLight
              ? `rgba(255, 255, 255, ${a.toFixed(2)})`
              : `rgba(241, 245, 249, ${a.toFixed(2)})`;
          ctx.fill();
          if (isLight) {
            ctx.strokeStyle = `rgba(100, 116, 139, ${(a * 0.45).toFixed(2)})`;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        } else if (resolvedMode === 'petals') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const isGold = themeStyle === 'khmer_new_year';
          ctx.fillStyle = isGold
            ? p.variant % 2 === 0
              ? `rgba(251, 191, 36, ${a.toFixed(2)})`
              : `rgba(254, 240, 138, ${a.toFixed(2)})`
            : p.variant === 0
            ? `rgba(244, 114, 182, ${a.toFixed(2)})`
            : p.variant === 1
            ? `rgba(251, 207, 232, ${a.toFixed(2)})`
            : `rgba(251, 113, 133, ${(a * 0.85).toFixed(2)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 2.3, p.r * 1.05, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (resolvedMode === 'lanterns') {
          const grd = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, p.r * 3.8);
          grd.addColorStop(0, `rgba(254, 240, 138, ${a.toFixed(2)})`);
          grd.addColorStop(0.5, `rgba(245, 158, 11, ${(a * 0.55).toFixed(2)})`);
          grd.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 3.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (resolvedMode === 'qi_aura') {
          const col = p.variant === 0 ? '34, 211, 238' : p.variant === 1 ? '52, 211, 153' : '167, 139, 250';
          const grd = ctx.createRadialGradient(p.x, p.y, 0.4, p.x, p.y, p.r * 3.4);
          grd.addColorStop(0, `rgba(${col}, ${a.toFixed(2)})`);
          grd.addColorStop(1, `rgba(${col}, 0)`);
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 3.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (resolvedMode === 'fireworks') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const cols = ['251, 191, 36', '236, 72, 153', '167, 139, 250', '56, 189, 248'];
          ctx.fillStyle = `rgba(${cols[p.variant]}, ${a.toFixed(2)})`;
          ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2.2, p.r * 1.0);
          ctx.restore();
        }
      }
    };

    animId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [resolvedMode, themeStyle]);

  if (resolvedMode === 'off') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[45]"
      style={{ width: '100vw', height: '100vh' }}
    />
  );
}

export function ThemeTopGarland({ themeStyle = 'christmas' }) {
  const th = getThemeStyle(themeStyle);
  return (
    <div
      className="theme-garland-bar shrink-0 relative z-10"
      style={{ background: th.garland, backgroundSize: '200% 100%' }}
    />
  );
}

export function ThemeUnderHeaderDecor({ themeStyle = 'christmas' }) {
  if (themeStyle === 'christmas') {
    return <ChristmasLightsStrip />;
  }
  return null;
}

export function ThemeSidebarCard({ themeStyle = 'christmas', customBgUrl = '', uiLang = 'km', onOpenPicker }) {
  const th = getThemeStyle(themeStyle);
  const previewSrc = customBgUrl || th.image;
  return (
    <button
      type="button"
      onClick={onOpenPicker}
      title={uiLang === 'km' ? 'ចុចដើម្បីប្តូរ Theme Style & Animation កម្មវិធី' : 'Click to customize Theme & Animations'}
      className="w-full text-left mb-3 rounded-xl border border-indigo-500/35 relative overflow-hidden cursor-pointer transition-all group shadow-md"
    >
      {previewSrc ? (
        <div className="relative h-20 w-full">
          <img
            src={previewSrc}
            alt={th.nameEn}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />
          <div className="absolute inset-x-2.5 bottom-2 flex items-end justify-between gap-1.5">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white theme-card-overlay-text drop-shadow truncate flex items-center gap-1">
                <ThemeIcon id={th.id} className="w-3 h-3 text-amber-300 shrink-0" />
                <span>{uiLang === 'km' ? th.nameKm : th.nameEn}</span>
              </div>
              <div className="text-[9.5px] text-zinc-200/90 theme-card-overlay-text truncate drop-shadow">
                {uiLang === 'km' ? th.subtitleKm : th.subtitleEn}
              </div>
            </div>
            <span className="p-1 rounded-md bg-black/50 border border-white/20 text-white shrink-0">
              <Palette className="w-3 h-3" />
            </span>
          </div>
        </div>
      ) : (
        <div className="px-2.5 py-2.5 bg-indigo-500/15 hover:bg-indigo-500/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg studio-btn-primary text-white flex items-center justify-center shrink-0">
              <ThemeIcon id={th.id} className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-indigo-200 truncate">{uiLang === 'km' ? th.nameKm : th.nameEn}</div>
              <div className="text-[10px] text-zinc-400 truncate">{uiLang === 'km' ? th.subtitleKm : th.subtitleEn}</div>
            </div>
          </div>
          <Palette className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
        </div>
      )}
    </button>
  );
}

export function ThemeLaunchSplash({ themeStyle = 'christmas', customBgUrl = '', appLogo, onDone }) {
  const th = getThemeStyle(themeStyle);
  const bgSrc = customBgUrl || th.image;

  useEffect(() => {
    const t = setTimeout(() => onDone?.(), 1450);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div
      onClick={onDone}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#090d14]/92 cursor-pointer"
    >
      <div className="relative w-full max-w-md mx-4 rounded-3xl border border-white/20 overflow-hidden shadow-2xl theme-splash-pop bg-zinc-900">
        {bgSrc && (
          <div className="relative h-44 w-full">
            <img src={bgSrc} alt={th.nameEn} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/35 to-transparent" />
          </div>
        )}
        <div className={`px-7 pb-6 ${bgSrc ? '-mt-10 relative z-10' : 'pt-7'} flex flex-col items-center text-center gap-3`}>
          <img
            src={appLogo}
            alt="AI Dubber Studio"
            className="w-16 h-16 rounded-2xl object-cover ring-2 ring-white/30 shadow-xl"
          />
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-indigo-500/25 border border-indigo-400/40 text-[11px] font-bold text-white">
              <ThemeIcon id={th.id} className="w-3.5 h-3.5" />
              <span>{th.nameKm} • {th.nameEn}</span>
            </div>
            <h2 className="text-lg font-extrabold tracking-tight text-white">AI Dubber Studio</h2>
            <p className="text-xs text-zinc-300">{th.subtitleKm}</p>
          </div>
          <div className="w-48 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
            <div className="h-full rounded-full theme-splash-bar" style={{ background: th.garland }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThemePickerModal({
  isOpen,
  currentTheme,
  animationMode = 'auto',
  bgOpacity = 0.42,
  customBgUrl = '',
  effectsEnabled,
  onSelectTheme,
  onChangeAnimationMode,
  onChangeBgOpacity,
  onChangeCustomBg,
  onToggleEffects,
  onReplayIntro,
  onClose,
  uiLang = 'km',
}) {
  const fileRef = useRef(null);
  if (!isOpen) return null;

  const handleCustomFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeCustomBg?.(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl studio-btn-primary text-white flex items-center justify-center">
              <Palette className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                {uiLang === 'km' ? 'Theme Studio & ផ្ទៃខាងក្រោយ + Animation ពិតៗ' : 'Theme, Wallpaper & Animation Studio'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {uiLang === 'km'
                  ? 'ជ្រើសរើសរូបភាព Theme ឬរូបផ្ទាល់ខ្លួន + លេង Animation ៦ បែប + កំណត់កម្រិតច្បាស់ផ្ទៃខាងក្រោយ'
                  : 'Pick an illustrated theme or custom wallpaper, mix 6 live animations, and tune backdrop clarity'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Theme Grid with Real Artwork Thumbnails */}
        <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {THEME_STYLES.map((th) => {
              const active = currentTheme === th.id;
              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => onSelectTheme(th.id)}
                  className={`text-left rounded-xl border transition-all cursor-pointer overflow-hidden flex flex-col group ${
                    active
                      ? 'border-amber-400 ring-2 ring-amber-400/40 bg-zinc-800/90 shadow-lg'
                      : 'border-zinc-800 bg-zinc-950/75 hover:border-zinc-600'
                  }`}
                >
                  <div className="relative h-24 w-full overflow-hidden bg-zinc-900">
                    {th.image ? (
                      <img
                        src={th.image}
                        alt={th.nameEn}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center"
                        style={{ background: th.garland }}
                      >
                        <Layers className="w-7 h-7 text-white/90" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    {active && (
                      <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    <span className="absolute bottom-1.5 left-2 inline-flex items-center gap-1 text-[10px] font-bold text-white theme-card-overlay-text drop-shadow">
                      <ThemeIcon id={th.id} className="w-3 h-3 text-amber-300" />
                      {th.nameKm}
                    </span>
                  </div>
                  <div className="p-2 space-y-1">
                    <div className="text-[10px] font-semibold text-zinc-300 truncate">{th.nameEn}</div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9.5px] text-zinc-400 truncate">{th.effectLabelKm}</span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {th.swatches.map((c, idx) => (
                          <span
                            key={idx}
                            className="w-2.5 h-2.5 rounded-full border border-white/25"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Animation & Background Detail Controls */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                {uiLang === 'km' ? 'Animation Effect (ជ្រើសលេងបានគ្រប់ Style):' : 'Live Animation Effect:'}
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ANIMATION_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeAnimationMode?.(m.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                      animationMode === m.id
                        ? 'studio-btn-primary text-white border-transparent'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {uiLang === 'km' ? m.labelKm : m.labelEn}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-zinc-800/80">
              <div>
                <div className="flex items-center justify-between text-[11px] text-zinc-300 mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <Sliders className="w-3 h-3 text-indigo-400" />
                    {uiLang === 'km' ? 'កម្រិតច្បាស់រូបភាព Background:' : 'Wallpaper Clarity:'}
                  </span>
                  <span className="font-mono font-bold text-amber-300">{Math.round((bgOpacity ?? 0.42) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.85"
                  step="0.02"
                  value={bgOpacity ?? 0.42}
                  onChange={(e) => onChangeBgOpacity?.(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>

              <div className="flex items-center justify-end gap-2 flex-wrap">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleCustomFile}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uiLang === 'km' ? 'ដាក់រូប Background ផ្ទាល់ខ្លួន' : 'Upload Custom Wallpaper'}
                </button>
                {customBgUrl && (
                  <button
                    type="button"
                    onClick={() => onChangeCustomBg?.('')}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-semibold text-rose-200 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {uiLang === 'km' ? 'ដករូបចេញ' : 'Reset'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950/70 flex items-center justify-between gap-3 flex-wrap">
          <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={effectsEnabled}
              onChange={(e) => onToggleEffects(e.target.checked)}
              className="accent-indigo-500 w-3.5 h-3.5 rounded"
            />
            <span>{uiLang === 'km' ? 'បើក Animation 24fps (ផ្អាកស្វ័យប្រវត្តិពេល Render)' : 'Enable 24fps Animation (Auto-Pauses while rendering)'}</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onReplayIntro?.();
              }}
              className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {uiLang === 'km' ? 'មើល Animation បើក App' : 'Preview Intro'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl studio-btn-primary text-xs font-semibold text-white cursor-pointer"
            >
              {uiLang === 'km' ? 'រួចរាល់' : 'Done'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
