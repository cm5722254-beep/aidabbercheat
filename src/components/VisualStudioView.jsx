import React, { useState } from 'react';
import {
  Type,
  Palette,
  Image as ImageIcon,
  Film,
  RotateCcw,
  Shield,
  Sliders,
  Upload,
  X,
  Sparkles,
} from 'lucide-react';

const KHMER_FONTS = [
  { id: 'Khmer Mondulkiri', label: 'Khmer Mondulkiri (មណ្ឌលគិរី — ជើងអក្សរច្បាស់ស្អាត)' },
  { id: 'Khmer OS Siemreap', label: 'Khmer OS Siemreap (សៀមរាប OS — ជើងអក្សរត្រឹមត្រូវ)' },
  { id: 'Noto Sans Khmer', label: 'Noto Sans Khmer (ទំនើប ច្បាស់ល្អ)' },
  { id: 'Battambang', label: 'Khmer Battambang (បាត់ដំបង — ពេញនិយម)' },
  { id: 'Siemreap', label: 'Khmer Siemreap (សៀមរាប — ស្អាតទន់ភ្លន់)' },
  { id: 'Khmer', label: 'Khmer NiDA / OS (ខ្មែរ NiDA — ស្តង់ដារ)' },
  { id: 'Moul', label: 'Khmer Moul (មូល — សម្រាប់ចំណងជើង)' },
];

const SUB_PRESETS = [
  { id: 'drama_yellow', label: 'Drama Yellow', primary: '#FFE033', outline: '#000000' },
  { id: 'tiktok_bold', label: 'TikTok Bold White', primary: '#FFFFFF', outline: '#000000' },
  { id: 'cinema_box', label: 'Cinema Dark Box', primary: '#FFFFFF', outline: '#000000' },
  { id: 'gold_luxury', label: 'Gold Luxury', primary: '#FFC845', outline: '#2B1600' },
  { id: 'neon_cyan', label: 'Neon Cyan', primary: '#E0FFFF', outline: '#00A8CC' },
];

const COLOR_PRESETS = [
  { id: 'none', label: 'Original' },
  { id: 'cinema_warm', label: 'Cinema Warm' },
  { id: 'drama_vivid', label: 'Drama Vivid' },
  { id: 'cool_film', label: 'Cool Film' },
  { id: 'bright_clean', label: 'Bright Clean' },
  { id: 'vintage', label: 'Vintage' },
];

const POSITIONS = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'top-center', label: 'Top Center' },
  { id: 'bottom-center', label: 'Bottom Center' },
  { id: 'center', label: 'Center' },
];

export const DEFAULT_SUBTITLE_STYLE = {
  fontName: 'Noto Sans Khmer',
  preset: 'drama_yellow',
  fontSize: 22,
  position: 'bottom',
  marginV: 28,
  primaryColor: '#FFE033',
  outlineColor: '#000000',
  outlineWidth: 3,
};

export const DEFAULT_VIDEO_EFFECTS = {
  colorPreset: 'none',
  brightness: 0.0,
  contrast: 1.0,
  saturation: 1.0,
  gamma: 1.0,
  sharpen: 0.0,
  mirrorFlip: false,
  zoomPercent: 100,
  slimFacePercent: 100,
  aspectRatio: 'original',
  tiktokTitle: '',
  subMaskMode: 'none',
  subMaskY: 80,
  subMaskHeight: 12,
  subMaskColor: '#000000',
  subMaskOpacity: 0.85,
  cropTop: 0,
  cropBottom: 0,
  cropLeft: 0,
  cropRight: 0,
};

export const DEFAULT_BRANDING = {
  logoPath: '',
  logoPosition: 'top-right',
  logoScale: 14,
  logoOpacity: 0.85,
  sponsorPath: '',
  sponsorGreenScreen: false,
  sponsorKeyColor: '0x00ff00',
  sponsorSimilarity: 0.22,
  sponsorBlend: 0.08,
  sponsorPosition: 'bottom-left',
  sponsorScale: 32,
  sponsorStartSec: 0,
  sponsorLoop: true,
};

export default function VisualStudioView({
  burnSubtitles,
  onToggleBurnSubtitles,
  subtitleStyle,
  onChangeSubtitleStyle,
  videoEffects,
  onChangeVideoEffects,
  branding,
  onChangeBranding,
}) {
  const [tab, setTab] = useState('subtitles');

  const sub = { ...DEFAULT_SUBTITLE_STYLE, ...subtitleStyle };
  const fx = { ...DEFAULT_VIDEO_EFFECTS, ...videoEffects };
  const br = { ...DEFAULT_BRANDING, ...branding };

  const setSub = (patch) => onChangeSubtitleStyle({ ...sub, ...patch });
  const setFx = (patch) => onChangeVideoEffects({ ...fx, ...patch });
  const setBr = (patch) => onChangeBranding({ ...br, ...patch });

  const pickLogo = async () => {
    const p = await window.studioAPI?.openImage('Select Watermark / Logo Image');
    if (p) setBr({ logoPath: p });
  };

  const pickSponsor = async () => {
    const p = await window.studioAPI?.openSponsor();
    if (p) setBr({ sponsorPath: p });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-5 gap-4">
      <div className="flex items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-zinc-100 tracking-tight flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-400" /> Video Effects, Khmer Subtitles &amp; Sponsor Studio
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Applies automatically to both Single Video Export and Batch Folder Dubbing (1,000+ episodes)
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 rounded-xl p-1">
          {[
            { id: 'subtitles', label: 'Khmer Subtitles', icon: Type },
            { id: 'branding', label: 'Logo & Sponsor', icon: ImageIcon },
            { id: 'effects', label: 'Anti-Copyright & Color', icon: Palette },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  tab === t.id
                    ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-1 space-y-4">
        {/* TAB 1: KHMER SUBTITLES */}
        {tab === 'subtitles' && (
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-7 bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between bg-zinc-950/70 border border-zinc-800 rounded-lg px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">Burn Khmer Subtitles into Video</div>
                  <div className="text-[11px] text-zinc-500">Hardcode styled Khmer captions directly onto exported MP4</div>
                </div>
                <input
                  type="checkbox"
                  checked={burnSubtitles}
                  onChange={(e) => onToggleBurnSubtitles(e.target.checked)}
                  className="w-4 h-4 accent-indigo-500 cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Khmer Font Family (Bundled — Works on All PCs)</label>
                <select
                  value={sub.fontName}
                  onChange={(e) => setSub({ fontName: e.target.value })}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                >
                  {KHMER_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Subtitle Style Preset</label>
                <div className="grid grid-cols-3 gap-2">
                  {SUB_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setSub({ preset: p.id, primaryColor: p.primary, outlineColor: p.outline })}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                        sub.preset === p.id
                          ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Font Size ({sub.fontSize}px)</label>
                  <input
                    type="range"
                    min="14"
                    max="42"
                    value={sub.fontSize}
                    onChange={(e) => setSub({ fontSize: parseInt(e.target.value, 10) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Outline Thickness ({sub.outlineWidth}px)</label>
                  <input
                    type="range"
                    min="0"
                    max="6"
                    value={sub.outlineWidth}
                    onChange={(e) => setSub({ outlineWidth: parseInt(e.target.value, 10) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Position</label>
                  <select
                    value={sub.position}
                    onChange={(e) => setSub({ position: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="bottom">Bottom (Standard Drama)</option>
                    <option value="center">Center (TikTok Viral)</option>
                    <option value="top">Top</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Vertical Margin ({sub.marginV}px)</label>
                  <input
                    type="range"
                    min="10"
                    max="150"
                    value={sub.marginV}
                    onChange={(e) => setSub({ marginV: parseInt(e.target.value, 10) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-300">
                  <span>Text Color</span>
                  <input
                    type="color"
                    value={sub.primaryColor}
                    onChange={(e) => setSub({ primaryColor: e.target.value })}
                    className="w-7 h-6 bg-transparent cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-300">
                  <span>Outline Color</span>
                  <input
                    type="color"
                    value={sub.outlineColor}
                    onChange={(e) => setSub({ outlineColor: e.target.value })}
                    className="w-7 h-6 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Live Preview Box */}
            <div className="col-span-5 bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-5 flex flex-col gap-3">
              <div className="text-xs font-semibold text-zinc-300">Live Khmer Caption Preview</div>
              <div className="flex-1 min-h-[240px] rounded-xl bg-gradient-to-br from-zinc-950 via-indigo-950/30 to-zinc-900 border border-zinc-800 relative flex items-center justify-center p-4 overflow-hidden">
                <div
                  className={`absolute left-4 right-4 text-center font-bold leading-relaxed ${
                    sub.position === 'top' ? 'top-6' : sub.position === 'center' ? '' : 'bottom-6'
                  }`}
                  style={{
                    color: sub.primaryColor,
                    fontSize: `${Math.min(28, Math.max(14, sub.fontSize))}px`,
                    backgroundColor: sub.preset === 'cinema_box' ? 'rgba(0,0,0,0.65)' : 'transparent',
                    padding: sub.preset === 'cinema_box' ? '6px 12px' : '0',
                    borderRadius: '8px',
                    textShadow:
                      sub.outlineWidth > 0
                        ? `0 0 ${sub.outlineWidth * 2}px ${sub.outlineColor}, 1px 1px 2px ${sub.outlineColor}, -1px -1px 2px ${sub.outlineColor}`
                        : 'none',
                  }}
                >
                  ហេ៎! ឯងចង់ទៅណាហ្នឹង? ឈប់សិន!
                </div>
              </div>
              <div className="text-[11px] text-zinc-500">
                Font: <span className="text-zinc-300">{sub.fontName}</span> • Status:{' '}
                <span className={burnSubtitles ? 'text-emerald-400' : 'text-amber-400'}>
                  {burnSubtitles ? 'Enabled on Export' : 'Disabled (Enable checkbox to burn in)'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: LOGO & SPONSOR / GREEN SCREEN */}
        {tab === 'branding' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Logo / Watermark Card */}
            <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-indigo-400" />
                  <h2 className="text-sm font-semibold text-zinc-100">Logo / Watermark / Poster Overlay</h2>
                </div>
                {br.logoPath && (
                  <button
                    onClick={() => setBr({ logoPath: '' })}
                    className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={pickLogo}
                  className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-indigo-400" /> Choose Logo / Image
                </button>
                <div className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-400 truncate">
                  {br.logoPath ? br.logoPath.split(/[\\/]/).pop() : 'No logo selected'}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Position</label>
                  <select
                    value={br.logoPosition}
                    onChange={(e) => setBr({ logoPosition: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    {POSITIONS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Size ({br.logoScale}% width)</label>
                  <input
                    type="range"
                    min="5"
                    max="45"
                    value={br.logoScale}
                    onChange={(e) => setBr({ logoScale: parseInt(e.target.value, 10) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">Opacity ({Math.round(br.logoOpacity * 100)}%)</label>
                  <input
                    type="range"
                    min="0.15"
                    max="1"
                    step="0.05"
                    value={br.logoOpacity}
                    onChange={(e) => setBr({ logoOpacity: parseFloat(e.target.value) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Sponsor Video & Green Screen Card */}
            <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Film className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-zinc-100">Sponsor Video / Green Screen Overlay</h2>
                </div>
                {br.sponsorPath && (
                  <button
                    onClick={() => setBr({ sponsorPath: '' })}
                    className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={pickSponsor}
                  className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-400" /> Choose Sponsor Clip
                </button>
                <div className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-400 truncate">
                  {br.sponsorPath ? br.sponsorPath.split(/[\\/]/).pop() : 'No sponsor video / green screen selected'}
                </div>
              </div>

              <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
                <div>
                  <div className="text-xs font-medium text-emerald-200">Remove Green Screen (Chromakey)</div>
                  <div className="text-[10px] text-emerald-300/70">Automatically removes green/blue background from sponsor video</div>
                </div>
                <input
                  type="checkbox"
                  checked={br.sponsorGreenScreen}
                  onChange={(e) => setBr({ sponsorGreenScreen: e.target.checked })}
                  className="w-4 h-4 accent-emerald-500 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Position</label>
                  <select
                    value={br.sponsorPosition}
                    onChange={(e) => setBr({ sponsorPosition: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    {POSITIONS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                    <option value="full">Fullscreen Overlay</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Scale ({br.sponsorScale}% width)</label>
                  <input
                    type="range"
                    min="12"
                    max="100"
                    value={br.sponsorScale}
                    onChange={(e) => setBr({ sponsorScale: parseInt(e.target.value, 10) })}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Start At (seconds)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={br.sponsorStartSec}
                    onChange={(e) => setBr({ sponsorStartSec: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
                  />
                </div>
                <div className="flex items-center gap-2 pt-5 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={br.sponsorLoop}
                    onChange={(e) => setBr({ sponsorLoop: e.target.checked })}
                    className="accent-emerald-500 cursor-pointer"
                  />
                  <span>Loop Sponsor Clip</span>
                </div>
              </div>

              {br.sponsorGreenScreen && (
                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-zinc-800/70">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Key Color</label>
                    <select
                      value={br.sponsorKeyColor}
                      onChange={(e) => setBr({ sponsorKeyColor: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
                    >
                      <option value="0x00ff00">Green Screen (#00FF00)</option>
                      <option value="0x0000ff">Blue Screen (#0000FF)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Similarity ({br.sponsorSimilarity})</label>
                    <input
                      type="range"
                      min="0.08"
                      max="0.45"
                      step="0.02"
                      value={br.sponsorSimilarity}
                      onChange={(e) => setBr({ sponsorSimilarity: parseFloat(e.target.value) })}
                      className="w-full accent-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ANTI-COPYRIGHT, CROP, SLIM-FACE & COLOR GRADING */}
        {tab === 'effects' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Anti-Copyright & Crop */}
            <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-amber-400" />
                  <h2 className="text-sm font-semibold text-zinc-100">Anti-Copyright, Crop &amp; Framing</h2>
                </div>
                <button
                  onClick={() => onChangeVideoEffects(DEFAULT_VIDEO_EFFECTS)}
                  className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset All
                </button>
              </div>

              <div className="flex items-center justify-between bg-zinc-950/70 border border-zinc-800 rounded-lg px-3 py-2">
                <div>
                  <div className="text-xs font-medium text-zinc-200">Horizontal Mirror Flip</div>
                  <div className="text-[10px] text-zinc-500">Flips video horizontally to help avoid visual content match</div>
                </div>
                <input
                  type="checkbox"
                  checked={fx.mirrorFlip}
                  onChange={(e) => setFx({ mirrorFlip: e.target.checked })}
                  className="w-4 h-4 accent-indigo-500 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Output Aspect Ratio</label>
                  <select
                    value={fx.aspectRatio}
                    onChange={(e) => setFx({ aspectRatio: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="original">Original Ratio</option>
                    <option value="9:16">9:16 TikTok / Reels (Blur BG)</option>
                    <option value="9:16_title">9:16 TikTok / Reels + Moul Title Banner</option>
                    <option value="16:9">16:9 YouTube HD</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="4:5">4:5 Facebook Feed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Zoom ({fx.zoomPercent}%)</label>
                  <input
                    type="range"
                    min="100"
                    max="130"
                    step="1"
                    value={fx.zoomPercent}
                    onChange={(e) => setFx({ zoomPercent: parseInt(e.target.value, 10) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">
                    Slim-Face / Width Framing ({fx.slimFacePercent}% — &lt;100% makes frame sleeker/slimmer)
                  </label>
                  <input
                    type="range"
                    min="88"
                    max="112"
                    step="1"
                    value={fx.slimFacePercent}
                    onChange={(e) => setFx({ slimFacePercent: parseInt(e.target.value, 10) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
                {(fx.aspectRatio === '9:16' || fx.aspectRatio === '9:16_title') && (
                  <div className="col-span-2">
                    <label className="block text-xs text-zinc-400 mb-1">
                      TikTok / Reels Top Title Banner (Khmer Moul Font — Optional)
                    </label>
                    <input
                      value={fx.tiktokTitle || ''}
                      onChange={(e) => setFx({ tiktokTitle: e.target.value })}
                      placeholder="ឧទាហរណ៍៖ ភរិយាអាថ៌កំបាំង — ភាគទី ០១"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                )}
              </div>

              {/* Blur / Solid Cover Box over original Chinese subtitles */}
              <div className="pt-2 border-t border-zinc-800/70 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      Original Subtitle Cover Box (Blur / Solid Mask)
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Hide hardcoded Chinese subtitles without cropping the video frame
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {[
                      { id: 'none', label: 'Off' },
                      { id: 'blur', label: 'Blur Bar' },
                      { id: 'solid', label: 'Solid Box' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setFx({ subMaskMode: m.id })}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer border ${
                          (fx.subMaskMode || 'none') === m.id
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {fx.subMaskMode && fx.subMaskMode !== 'none' && (
                  <div className="grid grid-cols-2 gap-3 text-xs bg-zinc-950/60 border border-zinc-800/70 rounded-lg p-3">
                    <div>
                      <label className="text-zinc-400">Position from Top ({fx.subMaskY ?? 80}%)</label>
                      <input
                        type="range"
                        min="50"
                        max="94"
                        value={fx.subMaskY ?? 80}
                        onChange={(e) => setFx({ subMaskY: parseInt(e.target.value, 10) })}
                        className="w-full accent-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400">Box Height ({fx.subMaskHeight ?? 12}%)</label>
                      <input
                        type="range"
                        min="4"
                        max="28"
                        value={fx.subMaskHeight ?? 12}
                        onChange={(e) => setFx({ subMaskHeight: parseInt(e.target.value, 10) })}
                        className="w-full accent-amber-500"
                      />
                    </div>
                    {fx.subMaskMode === 'solid' && (
                      <>
                        <div className="flex items-center gap-2">
                          <label className="text-zinc-400">Box Color</label>
                          <input
                            type="color"
                            value={fx.subMaskColor || '#000000'}
                            onChange={(e) => setFx({ subMaskColor: e.target.value })}
                            className="w-8 h-6 rounded bg-transparent border border-zinc-700 cursor-pointer"
                          />
                        </div>
                        <div>
                          <label className="text-zinc-400">Opacity ({Math.round((fx.subMaskOpacity ?? 0.85) * 100)}%)</label>
                          <input
                            type="range"
                            min="0.2"
                            max="1"
                            step="0.05"
                            value={fx.subMaskOpacity ?? 0.85}
                            onChange={(e) => setFx({ subMaskOpacity: parseFloat(e.target.value) })}
                            className="w-full accent-amber-500"
                          />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-zinc-800/70">
                <div className="text-xs font-medium text-zinc-300 mb-2">
                  Edge Crop % (Crop bottom to remove original Chinese subtitles!)
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-zinc-400">Crop Top ({fx.cropTop}%)</label>
                    <input type="range" min="0" max="25" value={fx.cropTop} onChange={(e) => setFx({ cropTop: parseInt(e.target.value, 10) })} className="w-full accent-amber-500" />
                  </div>
                  <div>
                    <label className="text-zinc-400">Crop Bottom ({fx.cropBottom}%)</label>
                    <input type="range" min="0" max="25" value={fx.cropBottom} onChange={(e) => setFx({ cropBottom: parseInt(e.target.value, 10) })} className="w-full accent-amber-500" />
                  </div>
                  <div>
                    <label className="text-zinc-400">Crop Left ({fx.cropLeft}%)</label>
                    <input type="range" min="0" max="25" value={fx.cropLeft} onChange={(e) => setFx({ cropLeft: parseInt(e.target.value, 10) })} className="w-full accent-amber-500" />
                  </div>
                  <div>
                    <label className="text-zinc-400">Crop Right ({fx.cropRight}%)</label>
                    <input type="range" min="0" max="25" value={fx.cropRight} onChange={(e) => setFx({ cropRight: parseInt(e.target.value, 10) })} className="w-full accent-amber-500" />
                  </div>
                </div>
              </div>
            </div>

            {/* Color Grading */}
            <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-zinc-100">Color Grading &amp; Lighting</h2>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Quick Color Style Preset</label>
                <div className="grid grid-cols-3 gap-2">
                  {COLOR_PRESETS.map((cp) => (
                    <button
                      key={cp.id}
                      onClick={() => setFx({ colorPreset: cp.id })}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                        fx.colorPreset === cp.id
                          ? 'bg-sky-500/20 border-sky-500/40 text-sky-200'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      {cp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="flex justify-between text-zinc-400">
                    <span>Brightness (ពន្លឺ)</span><span>{fx.brightness.toFixed(2)}</span>
                  </label>
                  <input type="range" min="-0.3" max="0.3" step="0.02" value={fx.brightness} onChange={(e) => setFx({ brightness: parseFloat(e.target.value) })} className="w-full accent-sky-500" />
                </div>
                <div>
                  <label className="flex justify-between text-zinc-400">
                    <span>Contrast</span><span>{fx.contrast.toFixed(2)}</span>
                  </label>
                  <input type="range" min="0.7" max="1.6" step="0.05" value={fx.contrast} onChange={(e) => setFx({ contrast: parseFloat(e.target.value) })} className="w-full accent-sky-500" />
                </div>
                <div>
                  <label className="flex justify-between text-zinc-400">
                    <span>Saturation (ពណ៌)</span><span>{fx.saturation.toFixed(2)}</span>
                  </label>
                  <input type="range" min="0.4" max="1.8" step="0.05" value={fx.saturation} onChange={(e) => setFx({ saturation: parseFloat(e.target.value) })} className="w-full accent-sky-500" />
                </div>
                <div>
                  <label className="flex justify-between text-zinc-400">
                    <span>Gamma / Exposure</span><span>{fx.gamma.toFixed(2)}</span>
                  </label>
                  <input type="range" min="0.7" max="1.4" step="0.05" value={fx.gamma} onChange={(e) => setFx({ gamma: parseFloat(e.target.value) })} className="w-full accent-sky-500" />
                </div>
                <div>
                  <label className="flex justify-between text-zinc-400">
                    <span>Sharpen (ភាពច្បាស់)</span><span>{fx.sharpen.toFixed(1)}</span>
                  </label>
                  <input type="range" min="0" max="1.2" step="0.1" value={fx.sharpen} onChange={(e) => setFx({ sharpen: parseFloat(e.target.value) })} className="w-full accent-sky-500" />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
