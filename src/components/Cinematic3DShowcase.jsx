import React, { useEffect, useState } from 'react';
import {
  Clapperboard,
  FolderOpen,
  Sparkles,
  Film,
  AudioWaveform,
  SlidersHorizontal,
  Scissors,
  KeyRound,
  Settings as SettingsIcon,
  ShieldCheck,
  Layers,
  Star,
  HelpCircle,
  ChevronRight,
  Play,
  X,
  ArrowRight,
  Palette,
} from 'lucide-react';
import { getThemeStyle } from '../data/themes';
import { playSfx } from '../lib/sfx';

export const FEATURE_3D_REELS = [
  {
    id: 'studio',
    titleKm: 'ស្ទូឌីយោបញ្ចូលសំឡេង AI',
    titleEn: 'AI Dubbing Studio',
    descKm: 'បកប្រែភាសាខ្មែរធម្មជាតិ 2026 + បែងចែកតួអង្គប្រុស/ស្រី + អក្សររត់ខ្មែរ LibASS ច្បាស់ ១០០%',
    descEn: 'Natural 2026 Khmer translation, speaker diarization & crisp LibASS Khmer subtitles',
    accentFrom: '#ef4444',
    accentTo: '#f59e0b',
    icon: Clapperboard,
    visualType: 'waveform',
  },
  {
    id: 'batch',
    titleKm: 'ដំណើរការជាឈុត (១ Folder)',
    titleEn: 'Batch Folder Engine',
    descKm: 'ធ្វើវីដេអូ 1→1,000 ភាគស្វ័យប្រវត្តិ ចេញតែ MP4 សុទ្ធសាធ + ការពារកុំព្យូទ័រក្តៅ/ភ្លឹប ១០០%',
    descEn: 'Auto-dub 1,000+ episodes to clean MP4 with Ultra-Cool Zero-Shutdown Shield',
    accentFrom: '#10b981',
    accentTo: '#06b6d4',
    icon: FolderOpen,
    visualType: 'stack',
  },
  {
    id: 'recap',
    titleKm: 'សង្ខេបរឿង AI Viral',
    titleEn: 'AI Viral Recap Studio',
    descKm: 'វិភាគសាច់រឿង → សរសេរ Script អ្នកនិទានខ្មែរ → បញ្ចូលសំឡេង & Export សម្រាប់ Reels / TikTok',
    descEn: 'Auto-analyze full episodes into viral Khmer narrated recaps in one click',
    accentFrom: '#8b5cf6',
    accentTo: '#ec4899',
    icon: Sparkles,
    visualType: 'prism',
  },
  {
    id: 'editor',
    titleKm: 'កាត់តវីដេអូ CapCut Pro',
    titleEn: 'CapCut Pro Video Editor',
    descKm: 'Timeline កាត់តពិតប្រាកដ + អក្សររត់ + Logo Sponsor + បែបផែនពណ៌កុន ១០០%',
    descEn: 'Real multi-track timeline editor with text styles, sponsor overlays & color grading',
    accentFrom: '#0ea5e9',
    accentTo: '#6366f1',
    icon: Film,
    visualType: 'timeline',
  },
  {
    id: 'voices',
    titleKm: 'បណ្ណាល័យសំឡេង & Clone',
    titleEn: 'Voice Clone AI Bank',
    descKm: 'ដុងហ័រ ២ សំឡេងពិសេស + Auto 33 Clone + Clone តួអង្គដើមផ្ទាល់ (VoxCPM2 GPU)',
    descEn: 'Donghua 2-voice lock, 33-character clone cast & zero-shot original actor cloning',
    accentFrom: '#f59e0b',
    accentTo: '#ec4899',
    icon: AudioWaveform,
    visualType: 'orb',
  },
];

const FEATURE_META_MAP = {
  studio: { titleKm: 'ស្ទូឌីយោបញ្ចូលសំឡេង AI', titleEn: 'AI Dubbing Studio', icon: Clapperboard, c1: '#ef4444', c2: '#f59e0b' },
  batch: { titleKm: 'ដំណើរការជាឈុត (Folder)', titleEn: 'Batch Folder Engine', icon: FolderOpen, c1: '#10b981', c2: '#06b6d4' },
  recap: { titleKm: 'សង្ខេបរឿង AI Viral', titleEn: 'AI Viral Recap Studio', icon: Sparkles, c1: '#8b5cf6', c2: '#ec4899' },
  editor: { titleKm: 'កាត់តវីដេអូ CapCut Pro', titleEn: 'CapCut Pro Editor', icon: Film, c1: '#0ea5e9', c2: '#6366f1' },
  tools: { titleKm: 'កាត់ & តវីដេអូ', titleEn: 'Video Tools', icon: Scissors, c1: '#f97316', c2: '#ef4444' },
  queue: { titleKm: 'ប្រវត្តិ Export', titleEn: 'Export History', icon: Layers, c1: '#14b8a6', c2: '#3b82f6' },
  voices: { titleKm: 'បណ្ណាល័យសំឡេង & Clone', titleEn: 'Voice Clone Bank', icon: AudioWaveform, c1: '#f59e0b', c2: '#ec4899' },
  visual: { titleKm: 'បែបផែន & អក្សររត់', titleEn: 'Visual & Subtitles', icon: SlidersHorizontal, c1: '#06b6d4', c2: '#8b5cf6' },
  poster: { titleKm: 'បង្កើតផ្ទាំងរូប AI', titleEn: 'AI Poster Studio', icon: Palette, c1: '#ec4899', c2: '#f59e0b' },
  favorites: { titleKm: 'ចំណូលចិត្ត', titleEn: 'Favorites', icon: Star, c1: '#eab308', c2: '#f97316' },
  pool: { titleKm: 'គណនី & API Pool', titleEn: 'Gemini API Key Pool', icon: KeyRound, c1: '#6366f1', c2: '#06b6d4' },
  settings: { titleKm: 'ការកំណត់ប្រព័ន្ធ', titleEn: 'System Settings', icon: SettingsIcon, c1: '#64748b', c2: '#38bdf8' },
  admin: { titleKm: 'Admin Control Panel', titleEn: 'AWS EC2 Admin', icon: ShieldCheck, c1: '#dc2626', c2: '#f59e0b' },
  about: { titleKm: 'ណែនាំ & ច្បាប់', titleEn: 'Guide & Info', icon: HelpCircle, c1: '#0ea5e9', c2: '#10b981' },
};

function Holo3DStageVisual({ type, c1, c2, Icon }) {
  return (
    <div className="relative w-44 h-44 flex items-center justify-center holo3d-scene">
      {/* Outer 3D Orbital Halo */}
      <div
        className="absolute inset-2 rounded-full border-2 holo3d-orbit-a"
        style={{ borderColor: `${c1}88`, boxShadow: `0 0 28px ${c1}55` }}
      />
      <div
        className="absolute inset-6 rounded-full border holo3d-orbit-b"
        style={{ borderColor: `${c2}aa`, boxShadow: `0 0 22px ${c2}55` }}
      />

      {/* Ambient Volumetric Core Glow */}
      <div
        className="absolute w-24 h-24 rounded-full blur-2xl opacity-55"
        style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
      />

      {/* Central Floating 3D Glass Prism Card */}
      <div
        className="relative z-10 w-24 h-24 rounded-2xl flex flex-col items-center justify-center gap-2 border border-white/30 shadow-2xl holo3d-prism"
        style={{
          background: `linear-gradient(135deg, ${c1}dd, ${c2}dd)`,
          boxShadow: `0 18px 40px ${c1}55, inset 0 1px 0 rgba(255,255,255,0.45)`,
        }}
      >
        <Icon className="w-10 h-10 text-white drop-shadow-lg" />
        {type === 'waveform' && (
          <div className="flex items-end gap-1 h-4">
            {[0, 1, 2, 3, 4].map((b) => (
              <span
                key={b}
                className="w-1 rounded-full bg-white/95 holo3d-eq-bar"
                style={{ animationDelay: `${b * 0.12}s` }}
              />
            ))}
          </div>
        )}
        {type === 'timeline' && (
          <div className="w-14 space-y-1">
            <div className="h-1.5 w-full rounded-full bg-white/90" />
            <div className="h-1.5 w-9 rounded-full bg-amber-200/95 ml-3" />
          </div>
        )}
        {type === 'stack' && (
          <div className="flex items-center gap-1">
            <span className="w-3 h-1.5 rounded-full bg-white/95" />
            <span className="w-3 h-1.5 rounded-full bg-white/75" />
            <span className="w-3 h-1.5 rounded-full bg-white/55" />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Interactive 3D Cinematic Feature Showcase Reel shown on App Startup (or via 3D Tour)
 * Auto-plays through all 5 core features like a 3D video promo before user clicks to enter!
 */
export function Cinematic3DLaunchShowcase({
  themeStyle = 'christmas',
  customBgUrl = '',
  appLogo,
  uiLang = 'km',
  onEnterFeature,
  onClose,
}) {
  const [slideIdx, setSlideIdx] = useState(0);
  const th = getThemeStyle(themeStyle);
  const bgSrc = customBgUrl || th.image;
  const active = FEATURE_3D_REELS[slideIdx];
  const Icon = active.icon;

  // Auto-advance reel every 3.4s like a real promo video
  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % FEATURE_3D_REELS.length);
    }, 3400);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="fixed inset-0 z-[92] flex items-center justify-center bg-[#070a12]/94 p-4 select-none">
      {/* Background Theme Wallpaper with subtle dark vignette */}
      {bgSrc && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <img src={bgSrc} alt="" className="w-full h-full object-cover opacity-25 scale-105 theme-bg-kenburns" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070a12]/80 via-[#070a12]/65 to-[#070a12]/95" />
        </div>
      )}

      {/* Main 3D Cinematic Showcase Stage */}
      <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-white/15 bg-zinc-950/90 shadow-2xl overflow-hidden theme-splash-pop">
        {/* Top Glowing Garland Bar */}
        <div className="h-1 w-full" style={{ background: th.garland }} />

        {/* Header Row */}
        <div className="px-6 pt-4 pb-3 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <img src={appLogo} alt="AI Dubber Studio" className="w-8 h-8 rounded-xl object-cover ring-1 ring-white/25" />
            <div>
              <div className="text-xs font-extrabold text-white tracking-tight flex items-center gap-1.5">
                <span>AI Dubber Studio</span>
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/35 text-[9.5px] font-bold text-amber-200">
                  3D Cinema Showcase
                </span>
              </div>
              <div className="text-[10px] text-zinc-400">{th.nameKm} • {th.subtitleKm}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playSfx('click');
              onClose?.();
            }}
            className="px-2.5 py-1 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            {uiLang === 'km' ? 'រំលង' : 'Skip'}
          </button>
        </div>

        {/* 3D Animated Feature Stage */}
        <div className="px-6 py-6 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center min-h-[250px]">
          <div className="sm:col-span-5 flex items-center justify-center">
            <Holo3DStageVisual
              key={active.id}
              type={active.visualType}
              c1={active.accentFrom}
              c2={active.accentTo}
              Icon={Icon}
            />
          </div>

          <div key={active.id + '_txt'} className="sm:col-span-7 space-y-3 holo3d-text-enter">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white border border-white/20"
              style={{ background: `linear-gradient(135deg, ${active.accentFrom}55, ${active.accentTo}55)` }}
            >
              <Play className="w-2.5 h-2.5 fill-current" />
              <span>Feature {slideIdx + 1} / {FEATURE_3D_REELS.length}</span>
            </div>

            <h2 className="text-xl font-extrabold text-white leading-snug">
              {uiLang === 'km' ? active.titleKm : active.titleEn}
            </h2>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {uiLang === 'km' ? active.descKm : active.descEn}
            </p>

            {/* Video-like Progress Indicator Bar */}
            <div className="pt-1 flex items-center gap-1.5">
              {FEATURE_3D_REELS.map((f, idx) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSlideIdx(idx);
                    playSfx('tab');
                  }}
                  className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden cursor-pointer"
                  title={f.titleKm}
                >
                  <div
                    className={`h-full rounded-full ${idx === slideIdx ? 'holo3d-slide-progress' : ''}`}
                    style={{
                      width: idx < slideIdx ? '100%' : idx === slideIdx ? '100%' : '0%',
                      background: `linear-gradient(90deg, ${f.accentFrom}, ${f.accentTo})`,
                    }}
                  />
                </button>
              ))}
            </div>

            <div className="pt-2 flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  playSfx('success');
                  onEnterFeature?.(active.id);
                }}
                className="px-4 py-2 rounded-xl studio-btn-primary text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <span>{uiLang === 'km' ? 'ចូលប្រើមុខងារនេះភ្លាម' : 'Open This Feature'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSlideIdx((prev) => (prev + 1) % FEATURE_3D_REELS.length);
                  playSfx('tab');
                }}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer"
              >
                <span>{uiLang === 'km' ? 'មុខងារបន្ទាប់' : 'Next'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Feature Selector Strip */}
        <div className="px-5 py-3 border-t border-white/10 bg-black/45 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {FEATURE_3D_REELS.map((f, idx) => {
              const FIcon = f.icon;
              const isCur = idx === slideIdx;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSlideIdx(idx);
                    playSfx('tab');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer border transition-all ${
                    isCur
                      ? 'bg-white/15 border-white/35 text-white shadow'
                      : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <FIcon className="w-3 h-3" style={{ color: isCur ? f.accentTo : undefined }} />
                  <span>{uiLang === 'km' ? f.titleKm.split(' ')[0] : f.titleEn.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              playSfx('success');
              onClose?.();
            }}
            className="px-4 py-1.5 rounded-xl studio-btn-emerald text-xs font-bold text-white cursor-pointer"
          >
            {uiLang === 'km' ? 'ចាប់ផ្តើមប្រើ Studio' : 'Start Studio'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Snappy 520ms 3D Cinematic Feature Transition Overlay
 * Plays a crisp 3D holographic feature card animation whenever switching between features!
 */
export function Feature3DTransition({ tabId, uiLang = 'km', onDone }) {
  useEffect(() => {
    if (!tabId) return;
    const t = setTimeout(() => onDone?.(), 540);
    return () => clearTimeout(t);
  }, [tabId, onDone]);

  if (!tabId) return null;
  const meta = FEATURE_META_MAP[tabId] || FEATURE_META_MAP.studio;
  const Icon = meta.icon;

  return (
    <div className="fixed inset-0 z-[75] pointer-events-none flex items-center justify-center holo3d-trans-backdrop">
      <div
        className="px-7 py-5 rounded-3xl border border-white/25 shadow-2xl flex items-center gap-4 holo3d-trans-card"
        style={{
          background: 'rgba(12, 16, 28, 0.90)',
          boxShadow: `0 22px 60px ${meta.c1}44, 0 0 0 1px ${meta.c2}44`,
        }}
      >
        <div className="relative w-14 h-14 flex items-center justify-center">
          <span
            className="absolute inset-0 rounded-2xl blur-md opacity-70"
            style={{ background: `linear-gradient(135deg, ${meta.c1}, ${meta.c2})` }}
          />
          <span
            className="relative w-12 h-12 rounded-2xl flex items-center justify-center text-white border border-white/30 holo3d-prism-fast"
            style={{ background: `linear-gradient(135deg, ${meta.c1}, ${meta.c2})` }}
          >
            <Icon className="w-6 h-6" />
          </span>
        </div>
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
            AI Dubber Studio 3D
          </div>
          <div className="text-base font-extrabold text-white">
            {uiLang === 'km' ? meta.titleKm : meta.titleEn}
          </div>
        </div>
      </div>
    </div>
  );
}
