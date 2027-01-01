import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Scissors,
  Type,
  Subtitles,
  Palette,
  Frame,
  ImagePlus,
  Music,
  Play,
  Pause,
  Download,
  Upload,
  Sparkles,
  Trash2,
  Plus,
  RotateCcw,
  Layers,
  CheckCircle2,
  Loader2,
  Volume2,
  FlipHorizontal,
  ZoomIn,
  Film,
  FolderOpen,
  FileText,
  Gauge,
  X,
  Cloud,
  Crop,
  Move,
  Copy,
  Undo2,
  Maximize2,
  Minimize2,
  ArrowLeftRight,
  ZoomOut,
} from 'lucide-react';
import { formatTime, formatBytes, parseSrt } from '../data/voices';

const KHMER_FONTS = [
  { id: 'Kantumruy Pro', label: 'Kantumruy Pro (Modern)' },
  { id: 'Battambang', label: 'Battambang (Drama)' },
  { id: 'Moul', label: 'Moul (Title Banner)' },
  { id: 'Siemreap', label: 'Siemreap (Clean)' },
  { id: 'Khmer', label: 'Khmer (Classic)' },
  { id: 'Khmer Mondulkiri', label: 'Khmer Mondulkiri' },
  { id: 'Khmer OS Siemreap', label: 'Khmer OS Siemreap' },
  { id: 'Noto Sans Khmer', label: 'Noto Sans Khmer' },
];

const COLOR_PRESETS = [
  { id: 'none', name: 'Original', css: 'none', swatch: 'from-zinc-600 to-zinc-800' },
  { id: 'donghua_epic', name: 'Donghua Epic', css: 'brightness(1.04) contrast(1.20) saturate(1.32)', swatch: 'from-amber-500 to-indigo-600' },
  { id: 'drama_vivid', name: 'Drama Vivid', css: 'brightness(1.05) contrast(1.16) saturate(1.28)', swatch: 'from-rose-500 to-amber-500' },
  { id: 'cinema_warm', name: 'Cinema Warm', css: 'brightness(1.03) contrast(1.12) saturate(1.18)', swatch: 'from-orange-400 to-amber-700' },
  { id: 'cyber_neon', name: 'Cyber Neon', css: 'brightness(0.99) contrast(1.24) saturate(1.45)', swatch: 'from-fuchsia-500 to-cyan-500' },
  { id: 'golden_hour', name: 'Golden Hour', css: 'brightness(1.07) contrast(1.10) saturate(1.26)', swatch: 'from-yellow-400 to-orange-600' },
  { id: 'cool_film', name: 'Cool Film', css: 'brightness(0.97) contrast(1.10) saturate(0.90)', swatch: 'from-sky-500 to-slate-700' },
  { id: 'bright_clean', name: 'Bright Clean', css: 'brightness(1.09) contrast(1.06) saturate(1.10)', swatch: 'from-sky-300 to-emerald-400' },
  { id: 'vintage', name: 'Vintage', css: 'brightness(1.02) contrast(0.95) saturate(0.72)', swatch: 'from-amber-700 to-stone-700' },
  { id: 'noir_bw', name: 'Noir B&W', css: 'brightness(0.98) contrast(1.28) saturate(0)', swatch: 'from-zinc-300 to-zinc-900' },
  { id: 'soft_pastel', name: 'Soft Pastel', css: 'brightness(1.09) contrast(0.92) saturate(0.88)', swatch: 'from-pink-300 to-violet-300' },
  { id: 'high_contrast', name: 'Punchy HD', css: 'brightness(1.0) contrast(1.32) saturate(1.15)', swatch: 'from-indigo-500 to-zinc-900' },
];

const CAPTION_PRESETS = [
  { id: 'drama_yellow', name: 'Drama Yellow', primary: '#FFE033', outline: '#000000' },
  { id: 'tiktok_bold', name: 'TikTok Bold', primary: '#FFFFFF', outline: '#000000' },
  { id: 'capcut_viral_green', name: 'Viral Green', primary: '#7CFF6B', outline: '#062B0B' },
  { id: 'gold_luxury', name: 'Gold Luxury', primary: '#FFC845', outline: '#2B1600' },
  { id: 'neon_cyan', name: 'Neon Cyan', primary: '#E0FFFF', outline: '#00A8CC' },
  { id: 'fire_red', name: 'Fire Red', primary: '#FF5252', outline: '#240000' },
  { id: 'soft_pink', name: 'Soft Pink', primary: '#FFB3D9', outline: '#4A0E2E' },
  { id: 'royal_purple', name: 'Royal Purple', primary: '#D8B4FE', outline: '#2E1065' },
  { id: 'cinema_box', name: 'Cinema Box', primary: '#FFFFFF', outline: '#000000' },
  { id: 'clean_white', name: 'Clean White', primary: '#FFFFFF', outline: '#111827' },
];

const TEXT_STYLE_PRESETS = [
  { id: 'drama_gold', name: 'Drama Gold', fontName: 'Moul', color: '#FFC845', outlineColor: '#2B1600', outlineWidth: 4, bgEnabled: false, bgColor: '#000000', bgOpacity: 0.65 },
  { id: 'viral_yellow', name: 'Viral Yellow', fontName: 'Battambang', color: '#FFE033', outlineColor: '#000000', outlineWidth: 4, bgEnabled: false, bgColor: '#000000', bgOpacity: 0.65 },
  { id: 'tiktok_bold', name: 'TikTok Bold', fontName: 'Kantumruy Pro', color: '#FFFFFF', outlineColor: '#000000', outlineWidth: 4, bgEnabled: false, bgColor: '#000000', bgOpacity: 0.65 },
  { id: 'neon_cyan', name: 'Neon Cyan', fontName: 'Kantumruy Pro', color: '#E0FFFF', outlineColor: '#00A8CC', outlineWidth: 4, bgEnabled: false, bgColor: '#000000', bgOpacity: 0.65 },
  { id: 'fire_red', name: 'Fire Red', fontName: 'Moul', color: '#FF5252', outlineColor: '#1F0000', outlineWidth: 4, bgEnabled: false, bgColor: '#000000', bgOpacity: 0.65 },
  { id: 'cinema_box', name: 'Cinema Box', fontName: 'Siemreap', color: '#FFFFFF', outlineColor: '#000000', outlineWidth: 1, bgEnabled: true, bgColor: '#000000', bgOpacity: 0.72 },
  { id: 'sponsor_pill', name: 'Sponsor Tag', fontName: 'Kantumruy Pro', color: '#FFFFFF', outlineColor: '#000000', outlineWidth: 1, bgEnabled: true, bgColor: '#4F46E5', bgOpacity: 0.88 },
];

const BG_SWATCHES = ['#09090b', '#0f172a', '#1e1b4b', '#3b0764', '#450a0a', '#064e3b', '#f8fafc'];
const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
const POSITIONS = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-center', label: 'Top Center' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'center', label: 'Center' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-center', label: 'Bottom Center' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'full', label: 'Full Screen' },
];

const ASPECT_OPTIONS = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '16:9', label: '16:9 YouTube', ratio: 16 / 9 },
  { id: '9:16', label: '9:16 TikTok', ratio: 9 / 16 },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '4:5', label: '4:5 Portrait', ratio: 4 / 5 },
];

function overlayPositionStyle(pos) {
  const pad = '3%';
  switch (pos) {
    case 'top-left':
      return { top: pad, left: pad };
    case 'top-center':
      return { top: pad, left: '50%', transform: 'translateX(-50%)' };
    case 'top-right':
      return { top: pad, right: pad };
    case 'center':
      return { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };
    case 'bottom-left':
      return { bottom: pad, left: pad };
    case 'bottom-center':
      return { bottom: pad, left: '50%', transform: 'translateX(-50%)' };
    case 'bottom-right':
      return { bottom: pad, right: pad };
    case 'full':
      return { inset: 0, width: '100%', height: '100%' };
    default:
      return { top: pad, right: pad };
  }
}

export default function CapCutEditorView({
  settings,
  envInfo,
  onAddLog,
  onExportAdded,
  uiLang = 'km',
}) {
  const isKm = uiLang === 'km';
  const videoRef = useRef(null);
  const blurBgVideoRef = useRef(null);
  const sponsorVideoRef = useRef(null);
  const bgmAudioRef = useRef(null);
  const canvasBoxRef = useRef(null);
  const draggingTextIdRef = useRef(null);
  const timelineTracksRef = useRef(null);
  const timelineDragRef = useRef(null); // { kind: 'clip'|'text'|'playhead', id, edge: 'left'|'right'|'move', startX, origStart, origEnd }
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [undoStack, setUndoStack] = useState([]);

  // Source media
  const [videoPath, setVideoPath] = useState('');
  const [videoMeta, setVideoMeta] = useState(null);
  const [workDir, setWorkDir] = useState('');

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  // Multi-clip timeline
  const [clips, setClips] = useState([]);
  const [selectedClipId, setSelectedClipId] = useState(null);

  // Text Overlay Layers
  const [textLayers, setTextLayers] = useState([]);
  const [selectedTextId, setSelectedTextId] = useState(null);

  // Captions / Auto-Subtitles
  const [captions, setCaptions] = useState([]);
  const [burnCaptions, setBurnCaptions] = useState(true);
  const [subtitleStyle, setSubtitleStyle] = useState({
    preset: 'drama_yellow',
    fontName: 'Battambang',
    fontSize: 24,
    position: 'bottom',
    marginV: 32,
  });

  // Video Effects, Crop & Canvas
  const [videoEffects, setVideoEffects] = useState({
    colorPreset: 'none',
    brightness: 0,
    contrast: 1,
    saturation: 1,
    gamma: 1,
    sharpen: 0,
    vignette: false,
    fadeIn: 0,
    fadeOut: 0,
    videoEffect: 'none',
    clipTransition: 'none',
    exportResolution: 'original',
    exportFps: 0,
    aspectRatio: 'original',
    bgMode: 'blur',
    bgColor: '#09090b',
    mirrorFlip: false,
    zoomPercent: 100,
    cropTop: 0,
    cropBottom: 0,
    cropLeft: 0,
    cropRight: 0,
    subMaskMode: 'none',
    subMaskY: 82,
    subMaskHeight: 12,
    subMaskColor: '#000000',
    subMaskOpacity: 0.85,
  });

  // Branding / Sponsor / Logo
  const [branding, setBranding] = useState({
    logoPath: '',
    logoPosition: 'top-right',
    logoScale: 14,
    logoOpacity: 0.88,
    sponsorPath: '',
    sponsorPosition: 'bottom-left',
    sponsorScale: 32,
    sponsorStartSec: 0,
    sponsorLoop: true,
    sponsorGreenScreen: false,
    sponsorKeyColor: '0x00ff00',
    sponsorSimilarity: 0.22,
    sponsorBlend: 0.08,
  });

  // Audio & BGM
  const [audioCfg, setAudioCfg] = useState({
    origVolume: 1.0,
    bgmPath: '',
    bgmVolume: 0.3,
    bgmLoop: true,
    noiseReduce: false,
    voiceEnhance: false,
    audioFade: false,
    voiceEffect: 'none',
  });

  // Inspector & Status
  const [inspectorTab, setInspectorTab] = useState('text');
  const [busyAction, setBusyAction] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [lastOutput, setLastOutput] = useState(null);

  const srcDuration = Math.max(0.1, Number(videoMeta?.duration || 0));
  const videoSrc = useMemo(
    () => (videoPath ? window.studioAPI?.mediaUrl(videoPath) || '' : ''),
    [videoPath]
  );
  const logoSrc = useMemo(
    () => (branding.logoPath ? window.studioAPI?.mediaUrl(branding.logoPath) || '' : ''),
    [branding.logoPath]
  );
  const sponsorSrc = useMemo(
    () => (branding.sponsorPath ? window.studioAPI?.mediaUrl(branding.sponsorPath) || '' : ''),
    [branding.sponsorPath]
  );
  const bgmSrc = useMemo(
    () => (audioCfg.bgmPath ? window.studioAPI?.mediaUrl(audioCfg.bgmPath) || '' : ''),
    [audioCfg.bgmPath]
  );
  const sponsorIsImage = /\.(png|jpe?g|webp|gif|bmp)$/i.test(branding.sponsorPath || '');

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) || clips[0] || null,
    [clips, selectedClipId]
  );
  const selectedText = useMemo(
    () => textLayers.find((t) => t.id === selectedTextId) || null,
    [textLayers, selectedTextId]
  );

  const totalEditedDuration = useMemo(
    () => clips.reduce((acc, c) => acc + Math.max(0.05, c.end - c.start) / (c.speed || 1), 0),
    [clips]
  );

  const activeTextsNow = useMemo(
    () => textLayers.filter((t) => t.text?.trim() && currentTime >= t.start && currentTime <= t.end),
    [textLayers, currentTime]
  );

  const activeCaptionNow = useMemo(() => {
    if (!burnCaptions || !captions.length) return null;
    return captions.find((c) => currentTime >= c.start && currentTime <= c.end) || null;
  }, [burnCaptions, captions, currentTime]);

  const previewFilterCss = useMemo(() => {
    const presetObj = COLOR_PRESETS.find((p) => p.id === videoEffects.colorPreset);
    const parts = [];
    if (presetObj && presetObj.css !== 'none') parts.push(presetObj.css);
    const b = 1 + Number(videoEffects.brightness || 0);
    const c = Number(videoEffects.contrast || 1);
    const s = Number(videoEffects.saturation || 1);
    if (Math.abs(b - 1) > 0.01) parts.push(`brightness(${b.toFixed(2)})`);
    if (Math.abs(c - 1) > 0.01) parts.push(`contrast(${c.toFixed(2)})`);
    if (Math.abs(s - 1) > 0.01) parts.push(`saturate(${s.toFixed(2)})`);
    return parts.length ? parts.join(' ') : 'none';
  }, [videoEffects]);

  const previewTransformCss = useMemo(() => {
    const ops = [];
    if (videoEffects.mirrorFlip) ops.push('scaleX(-1)');
    const z = Number(videoEffects.zoomPercent || 100) / 100;
    if (z > 1.005) ops.push(`scale(${z.toFixed(3)})`);
    return ops.length ? ops.join(' ') : 'none';
  }, [videoEffects.mirrorFlip, videoEffects.zoomPercent]);

  const previewClipPathCss = useMemo(() => {
    const t = Number(videoEffects.cropTop || 0);
    const r = Number(videoEffects.cropRight || 0);
    const b = Number(videoEffects.cropBottom || 0);
    const l = Number(videoEffects.cropLeft || 0);
    if (t + r + b + l <= 0.1) return 'none';
    return `inset(${t}% ${r}% ${b}% ${l}%)`;
  }, [videoEffects.cropTop, videoEffects.cropRight, videoEffects.cropBottom, videoEffects.cropLeft]);

  // Sync original video volume & BGM volume in real time
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = Math.max(0, Math.min(1, Number(audioCfg.origVolume ?? 1)));
      videoRef.current.muted = Number(audioCfg.origVolume ?? 1) <= 0.01;
    }
  }, [audioCfg.origVolume, videoSrc]);

  useEffect(() => {
    if (bgmAudioRef.current) {
      bgmAudioRef.current.volume = Math.max(0, Math.min(1, Number(audioCfg.bgmVolume ?? 0.3)));
    }
  }, [audioCfg.bgmVolume, bgmSrc]);

  // Sync secondary media elements (Blur BG video, Sponsor video, BGM audio)
  const syncAuxMedia = useCallback(
    (playState, seekTime = null) => {
      if (blurBgVideoRef.current) {
        if (seekTime !== null) blurBgVideoRef.current.currentTime = seekTime;
        if (playState === true) blurBgVideoRef.current.play().catch(() => {});
        else if (playState === false) blurBgVideoRef.current.pause();
      }
      if (sponsorVideoRef.current && !sponsorIsImage) {
        if (seekTime !== null) {
          const spT = Math.max(0, seekTime - Number(branding.sponsorStartSec || 0));
          try {
            sponsorVideoRef.current.currentTime = spT % Math.max(0.5, sponsorVideoRef.current.duration || 10);
          } catch {}
        }
        if (playState === true && currentTime >= Number(branding.sponsorStartSec || 0)) {
          sponsorVideoRef.current.play().catch(() => {});
        } else if (playState === false) {
          sponsorVideoRef.current.pause();
        }
      }
      if (bgmAudioRef.current && bgmSrc) {
        if (seekTime !== null) {
          try {
            bgmAudioRef.current.currentTime = seekTime % Math.max(1, bgmAudioRef.current.duration || 60);
          } catch {}
        }
        if (playState === true) bgmAudioRef.current.play().catch(() => {});
        else if (playState === false) bgmAudioRef.current.pause();
      }
    },
    [bgmSrc, branding.sponsorStartSec, currentTime, sponsorIsImage]
  );

  // Real multi-clip playback engine: skips deleted gaps & applies per-clip speed in real time!
  const handleTimeUpdate = (e) => {
    const v = e.currentTarget;
    const t = v.currentTime || 0;
    setCurrentTime(t);

    if (!v.paused && clips.length > 0) {
      const activeClip = clips.find((c) => t >= c.start - 0.08 && t <= c.end + 0.04);
      if (activeClip) {
        const targetRate = activeClip.speed || 1.0;
        if (Math.abs(v.playbackRate - targetRate) > 0.01) {
          v.playbackRate = targetRate;
          if (blurBgVideoRef.current) blurBgVideoRef.current.playbackRate = targetRate;
        }
        if (selectedClipId !== activeClip.id) setSelectedClipId(activeClip.id);
      } else {
        // Jumped into a deleted gap -> skip immediately to next remaining clip!
        const nextClip = clips.find((c) => c.start > t);
        if (nextClip) {
          v.currentTime = nextClip.start;
          setCurrentTime(nextClip.start);
          syncAuxMedia(true, nextClip.start);
        } else {
          // Reached end of last remaining clip -> pause cleanly
          v.pause();
          setIsPlaying(false);
          syncAuxMedia(false);
        }
      }
    }
  };

  // Real drag-to-move text layers directly on the video canvas
  const handleCanvasPointerMove = (e) => {
    if (!draggingTextIdRef.current || !canvasBoxRef.current) return;
    const rect = canvasBoxRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(4, Math.min(96, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.max(5, Math.min(95, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    updateTextLayer(draggingTextIdRef.current, { xPct, yPct });
  };

  const handleCanvasPointerUp = () => {
    draggingTextIdRef.current = null;
  };

  // Undo snapshot helper
  const pushUndo = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-19), { clips, textLayers }]);
  }, [clips, textLayers]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      setClips(last.clips);
      setTextLayers(last.textLayers);
      setStatusMsg(isKm ? 'បានត្រឡប់ក្រោយ (Undo)' : 'Undid last action');
      return prev.slice(0, -1);
    });
  }, [isKm]);

  // Real CapCut Timeline Drag Engine (drag left/right edges to trim or stretch to full, drag body to move, drag ruler for playhead)
  const timelineClientXToSec = useCallback(
    (clientX) => {
      const el = timelineTracksRef.current;
      if (!el || srcDuration <= 0) return 0;
      const rect = el.getBoundingClientRect();
      const rel = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Number((rel * srcDuration).toFixed(2));
    },
    [srcDuration]
  );

  const handleTimelinePointerMove = useCallback(
    (e) => {
      const drag = timelineDragRef.current;
      if (!drag) return;
      const el = timelineTracksRef.current;
      if (!el || srcDuration <= 0) return;
      const rect = el.getBoundingClientRect();

      if (drag.kind === 'playhead') {
        const sec = timelineClientXToSec(e.clientX);
        seekTo(sec);
        return;
      }

      const dxSec = ((e.clientX - drag.startX) / Math.max(1, rect.width)) * srcDuration;
      if (drag.kind === 'text') {
        setTextLayers((prev) =>
          prev.map((t) => {
            if (t.id !== drag.id) return t;
            if (drag.edge === 'left') {
              const ns = Math.max(0, Math.min(drag.origEnd - 0.2, Number((drag.origStart + dxSec).toFixed(2))));
              return { ...t, start: ns };
            }
            if (drag.edge === 'right') {
              const ne = Math.min(srcDuration, Math.max(drag.origStart + 0.2, Number((drag.origEnd + dxSec).toFixed(2))));
              return { ...t, end: ne };
            }
            // move whole text block
            const span = drag.origEnd - drag.origStart;
            const ns = Math.max(0, Math.min(srcDuration - span, Number((drag.origStart + dxSec).toFixed(2))));
            return { ...t, start: ns, end: Number((ns + span).toFixed(2)) };
          })
        );
      } else if (drag.kind === 'clip') {
        setClips((prev) =>
          prev.map((c) => {
            if (c.id !== drag.id) return c;
            if (drag.edge === 'left') {
              const ns = Math.max(0, Math.min(drag.origEnd - 0.2, Number((drag.origStart + dxSec).toFixed(2))));
              return { ...c, start: ns };
            }
            if (drag.edge === 'right') {
              const ne = Math.min(srcDuration, Math.max(drag.origStart + 0.2, Number((drag.origEnd + dxSec).toFixed(2))));
              return { ...c, end: ne };
            }
            return c;
          })
        );
      }
    },
    [srcDuration, timelineClientXToSec]
  );

  const handleTimelinePointerUp = useCallback(() => {
    timelineDragRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('pointermove', handleTimelinePointerMove);
    window.addEventListener('pointerup', handleTimelinePointerUp);
    return () => {
      window.removeEventListener('pointermove', handleTimelinePointerMove);
      window.removeEventListener('pointerup', handleTimelinePointerUp);
    };
  }, [handleTimelinePointerMove, handleTimelinePointerUp]);

  const handleDuplicateSelectedClip = () => {
    if (!selectedClip) return;
    pushUndo();
    const copy = { ...selectedClip, id: `clip_${Date.now()}_dup` };
    const idx = clips.findIndex((c) => c.id === selectedClip.id);
    const next = [...clips.slice(0, idx + 1), copy, ...clips.slice(idx + 1)];
    setClips(next);
    setSelectedClipId(copy.id);
    setStatusMsg(isKm ? 'បានចម្លងឃ្លីប (Duplicate)' : 'Duplicated selected clip');
  };

  const handleStretchTextFull = (id) => {
    pushUndo();
    updateTextLayer(id, { start: 0, end: Number(srcDuration.toFixed(2)) });
    setStatusMsg(isKm ? 'បានទាញអក្សរពេញវីដេអូ (Full Video)!' : 'Stretched text to full video duration!');
  };

  const handleSplitSelectedText = () => {
    if (!selectedText) return;
    const t = currentTime;
    if (t <= selectedText.start + 0.15 || t >= selectedText.end - 0.15) {
      setStatusMsg(isKm ? 'ដាក់ Playhead នៅកណ្ដាលអក្សរដើម្បីកាត់!' : 'Place playhead inside the text bar to split.');
      return;
    }
    pushUndo();
    const left = { ...selectedText, end: Number(t.toFixed(2)) };
    const right = { ...selectedText, id: `txt_${Date.now()}_b`, start: Number(t.toFixed(2)) };
    setTextLayers((prev) => prev.flatMap((x) => (x.id === selectedText.id ? [left, right] : [x])));
    setSelectedTextId(right.id);
  };

  // Handlers
  const handleImportVideo = async () => {
    try {
      const picked = await window.studioAPI?.openVideo();
      if (!picked) return;
      setBusyAction('probe');
      setStatusMsg(isKm ? 'កំពុងវិភាគវីដេអូ...' : 'Probing video...');
      const wd = await window.studioAPI?.createWorkDir(`editor_${Date.now()}`);
      setWorkDir(wd || '');
      const res = await window.studioAPI?.runEngine('probe', { inputPath: picked });
      // runEngine returns the probe result object directly (or { data } in some wrappers)
      const raw = res?.data && typeof res.data === 'object' ? res.data : res || {};
      const dur = Math.max(0.5, Number(raw.duration || 0));
      const name = raw.name || picked.split(/[\\/]/).pop();
      setVideoPath(picked);
      setVideoMeta({
        width: Number(raw.width || 0),
        height: Number(raw.height || 0),
        duration: dur,
        fps: Number(raw.fps || 30),
        size: Number(raw.size || 0),
        name,
      });
      if (dur > 0.5) {
        const initClip = { id: `clip_${Date.now()}`, start: 0, end: dur, speed: 1.0 };
        setClips([initClip]);
        setSelectedClipId(initClip.id);
      } else {
        setClips([]);
        setSelectedClipId(null);
      }
      setCurrentTime(0);
      setIsPlaying(false);
      setLastOutput(null);
      setStatusMsg(isKm ? `បាននាំចូល ${name} (${raw.width || '?'}x${raw.height || '?'} • ${formatTime(dur)})` : `Loaded ${name} (${formatTime(dur)})`);
      onAddLog?.(`[CapCut Editor] Loaded ${name} (${raw.width}x${raw.height}, ${formatTime(dur)})`);
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
      onAddLog?.(`[CapCut Editor] Import error: ${err.message}`);
    } finally {
      setBusyAction('');
    }
  };

  const handleVideoLoadedMetadata = (e) => {
    const v = e.currentTarget;
    const realDur = Number(v.duration || 0);
    const realW = Number(v.videoWidth || 0);
    const realH = Number(v.videoHeight || 0);
    if (realDur > 0.2) {
      setVideoMeta((prev) => ({
        ...(prev || {}),
        duration: realDur,
        width: realW || prev?.width || 1280,
        height: realH || prev?.height || 720,
      }));
      setClips((prev) => {
        if (!prev.length || (prev.length === 1 && prev[0].start === 0 && Math.abs(prev[0].end - realDur) > 0.5)) {
          const init = { id: `clip_${Date.now()}`, start: 0, end: realDur, speed: 1.0 };
          setSelectedClipId(init.id);
          return [init];
        }
        return prev;
      });
    }
  };

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !videoSrc) return;
    if (v.paused) {
      // If playhead is outside remaining clips or at end, jump to first clip start
      if (clips.length > 0) {
        const inClip = clips.some((c) => v.currentTime >= c.start - 0.05 && v.currentTime < c.end - 0.05);
        if (!inClip) {
          v.currentTime = clips[0].start;
          setCurrentTime(clips[0].start);
        }
      }
      v.play()
        .then(() => {
          setIsPlaying(true);
          syncAuxMedia(true, v.currentTime);
        })
        .catch((err) => {
          setStatusMsg(`Playback error: ${err.message}`);
        });
    } else {
      v.pause();
      setIsPlaying(false);
      syncAuxMedia(false);
    }
  }, [clips, syncAuxMedia, videoSrc]);

  const seekTo = (sec) => {
    const clamped = Math.max(0, Math.min(srcDuration, Number(sec || 0)));
    setCurrentTime(clamped);
    if (videoRef.current) videoRef.current.currentTime = clamped;
    syncAuxMedia(null, clamped);
  };

  const handleSplitAtPlayhead = useCallback(() => {
    if (!clips.length) return;
    const t = currentTime;
    const idx = clips.findIndex((c) => t > c.start + 0.15 && t < c.end - 0.15);
    if (idx === -1) {
      setStatusMsg(isKm ? 'សូមអូស Playhead ទៅកណ្ដាលឃ្លីបដើម្បីកាត់ (Split)!' : 'Move playhead inside a clip to split.');
      return;
    }
    pushUndo();
    const target = clips[idx];
    const left = { ...target, id: `clip_${Date.now()}_a`, end: Number(t.toFixed(2)) };
    const right = { ...target, id: `clip_${Date.now()}_b`, start: Number(t.toFixed(2)) };
    const next = [...clips.slice(0, idx), left, right, ...clips.slice(idx + 1)];
    setClips(next);
    setSelectedClipId(right.id);
    setStatusMsg(isKm ? `បានកាត់វីដេអូត្រង់ ${formatTime(t)} (${next.length} ឃ្លីប)` : `Split clip at ${formatTime(t)} (${next.length} clips)`);
  }, [clips, currentTime, isKm, pushUndo]);

  const handleDeleteSelectedClip = useCallback(() => {
    if (clips.length <= 1) {
      setStatusMsg(isKm ? 'ត្រូវរក្សាយ៉ាងតិច ១ ឃ្លីប!' : 'At least one clip must remain.');
      return;
    }
    pushUndo();
    const next = clips.filter((c) => c.id !== selectedClip?.id);
    setClips(next);
    setSelectedClipId(next[0]?.id || null);
    if (next[0]) seekTo(next[0].start);
  }, [clips, isKm, pushUndo, selectedClip]);

  const handleSetInOut = (edge) => {
    if (!selectedClip) return;
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== selectedClip.id) return c;
        if (edge === 'in') {
          const ns = Math.min(c.end - 0.2, Math.max(0, Number(currentTime.toFixed(2))));
          return { ...c, start: ns };
        }
        const ne = Math.max(c.start + 0.2, Math.min(srcDuration, Number(currentTime.toFixed(2))));
        return { ...c, end: ne };
      })
    );
  };

  const handleResetClips = () => {
    if (!videoMeta) return;
    const init = { id: `clip_${Date.now()}`, start: 0, end: srcDuration, speed: 1.0 };
    setClips([init]);
    setSelectedClipId(init.id);
    seekTo(0);
  };

  // Keyboard shortcuts (Space = Play/Pause, Ctrl+Z = Undo, S = Split) when not typing in an input
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space' && videoSrc) {
        e.preventDefault();
        togglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && videoSrc) {
        e.preventDefault();
        handleSplitAtPlayhead();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSplitAtPlayhead, handleUndo, togglePlay, videoSrc]);

  const handleAddTextLayer = (preset = TEXT_STYLE_PRESETS[0]) => {
    const st = Number(currentTime.toFixed(2));
    const en = Number(Math.min(srcDuration || 15, st + Math.min(6, Math.max(2, srcDuration * 0.4))).toFixed(2));
    const item = {
      id: `txt_${Date.now()}`,
      text: isKm ? 'ចំណងជើងថ្មី / Sponsor' : 'New Title / Sponsor',
      start: st,
      end: Math.max(st + 1, en),
      fontName: preset.fontName,
      fontSize: 42,
      color: preset.color,
      outlineColor: preset.outlineColor,
      outlineWidth: preset.outlineWidth,
      bgEnabled: preset.bgEnabled,
      bgColor: preset.bgColor,
      bgOpacity: preset.bgOpacity,
      xPct: 50,
      yPct: 16,
      bold: true,
      animation: 'fade',
    };
    setTextLayers((prev) => [...prev, item]);
    setSelectedTextId(item.id);
    setInspectorTab('text');
  };

  const updateTextLayer = (id, patch) => {
    setTextLayers((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const deleteTextLayer = (id) => {
    setTextLayers((prev) => prev.filter((t) => t.id !== id));
    if (selectedTextId === id) setSelectedTextId(null);
  };

  const handleCloudAutoCaptions = async () => {
    if (!videoPath) {
      setStatusMsg(isKm ? 'សូមនាំចូលវីដេអូជាមុនសិន!' : 'Please import a video first.');
      return;
    }
    const keys = (settings?.geminiKeys || []).filter((k) => k.enabled && k.key);
    if (!keys.length && !settings?.geminiApiKey) {
      setStatusMsg(isKm ? 'សូមបញ្ចូល Gemini API Key ក្នុង API Pool ជាមុនសិន!' : 'Add a Gemini API key in API Pool first.');
      return;
    }
    try {
      setBusyAction('captions');
      setStatusMsg(isKm ? 'កំពុងប្រើ Online Cloud AI បង្កើតអក្សររត់ខ្មែរ (0% CPU)...' : 'Generating Cloud AI Khmer captions (0% local CPU)...');
      const wd = workDir || (await window.studioAPI?.createWorkDir(`editor_${Date.now()}`));
      if (!workDir && wd) setWorkDir(wd);
      const res = await window.studioAPI?.runEngine('cloud_analyze', {
        inputPath: videoPath,
        workDir: wd,
        targetLang: settings?.targetLang || 'km',
        dialogueStyle: settings?.dialogueStyle || 'drama',
        geminiApiKey: settings?.geminiApiKey || '',
        geminiApiKeys: settings?.geminiKeys || [],
        geminiKeys: settings?.geminiKeys || [],
        geminiModel: settings?.geminiModel || 'gemini-3.5-flash-lite',
      });
      const raw = res?.data && typeof res.data === 'object' ? res.data : res || {};
      const segs = raw.segments || [];
      const mapped = segs.map((s, idx) => ({
        id: s.id || idx + 1,
        start: Number(s.start || 0),
        end: Number(s.end || 0),
        text: s.translated || s.text || '',
      }));
      setCaptions(mapped);
      setBurnCaptions(true);
      setInspectorTab('captions');
      setStatusMsg(isKm ? `បានបង្កើតអក្សររត់ Online ${mapped.length} ឃ្លា!` : `Generated ${mapped.length} cloud captions!`);
      onAddLog?.(`[CapCut Editor] Cloud AI Auto-Captions: ${mapped.length} lines`);
    } catch (err) {
      setStatusMsg(`Cloud Caption Error: ${err.message}`);
      onAddLog?.(`[CapCut Editor] Cloud Caption error: ${err.message}`);
    } finally {
      setBusyAction('');
    }
  };

  const handleImportSrt = async () => {
    const file = await window.studioAPI?.openSrt();
    if (!file?.content) return;
    const parsed = parseSrt(file.content);
    setCaptions(
      parsed.map((s, idx) => ({
        id: idx + 1,
        start: s.start,
        end: s.end,
        text: s.text || s.translated || '',
      }))
    );
    setBurnCaptions(true);
    setStatusMsg(isKm ? `បាននាំចូល SRT ${parsed.length} ឃ្លា!` : `Imported ${parsed.length} SRT lines!`);
  };

  const handlePickFile = async (kind) => {
    if (kind === 'logo') {
      const p = await window.studioAPI?.openImage('Select Channel Logo / Watermark');
      if (p) setBranding((prev) => ({ ...prev, logoPath: p }));
    } else if (kind === 'sponsor') {
      const p = await window.studioAPI?.openSponsor();
      if (p) setBranding((prev) => ({ ...prev, sponsorPath: p }));
    } else if (kind === 'bgm') {
      const p = await window.studioAPI?.openAudio();
      if (p) setAudioCfg((prev) => ({ ...prev, bgmPath: p }));
    }
  };

  const handleExportVideo = async () => {
    if (!videoPath) return;
    const baseName = (videoMeta?.name || 'video').replace(/\.[^.]+$/, '');
    const outPath = await window.studioAPI?.saveVideo(`${baseName}_edited.mp4`);
    if (!outPath) return;
    try {
      setBusyAction('export');
      setStatusMsg(isKm ? 'កំពុង Export ដោយប្រើ GPU ល្បឿនលឿន (ត្រជាក់ម៉ាស៊ីន)...' : 'Exporting with GPU acceleration...');
      const wd = workDir || (await window.studioAPI?.createWorkDir(`editor_${Date.now()}`));
      if (!workDir && wd) setWorkDir(wd);
      const res = await window.studioAPI?.runEngine('editor_render', {
        inputPath: videoPath,
        outputPath: outPath,
        workDir: wd,
        clips: clips.map(({ start, end, speed }) => ({ start, end, speed })),
        videoEffects,
        branding,
        textLayers,
        captions,
        burnCaptions,
        subtitleStyle,
        audio: audioCfg,
        useGpuEncoder: settings?.useGpuEncoder === true,
      });
      const data = res?.data && typeof res.data === 'object' ? res.data : res || { outputPath: outPath };
      setLastOutput(data);
      setStatusMsg(
        isKm
          ? `រក្សាទុកជោគជ័យ! (${data.encoder || 'GPU Fast'} • ${formatBytes(data.size || 0)})`
          : `Exported successfully! (${data.encoder || 'GPU Fast'} • ${formatBytes(data.size || 0)})`
      );
      onAddLog?.(`[CapCut Editor] Exported -> ${outPath} (${data.encoder || 'GPU'})`);
      onExportAdded?.({
        id: `edit_${Date.now()}`,
        name: `${baseName}_edited.mp4`,
        outputPath: data.outputPath || outPath,
        duration: data.duration || totalEditedDuration,
        size: data.size || 0,
        targetLang: settings?.targetLang || 'km',
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setStatusMsg(`Export Error: ${err.message}`);
      onAddLog?.(`[CapCut Editor] Export error: ${err.message}`);
    } finally {
      setBusyAction('');
    }
  };

  const inspectorTabs = [
    { id: 'text', label: isKm ? 'អក្សរ' : 'Text', icon: Type },
    { id: 'captions', label: isKm ? 'អក្សររត់' : 'Captions', icon: Subtitles },
    { id: 'color', label: isKm ? 'ពណ៌ & FX' : 'Color', icon: Palette },
    { id: 'canvas', label: isKm ? 'ក្រប & BG' : 'Crop & BG', icon: Frame },
    { id: 'sponsor', label: isKm ? 'Sponsor' : 'Sponsor', icon: ImagePlus },
    { id: 'audio', label: isKm ? 'ភ្លេង & ល្បឿន' : 'Audio', icon: Music },
  ];

  const activeCaptionStyle = CAPTION_PRESETS.find((p) => p.id === subtitleStyle.preset) || CAPTION_PRESETS[0];
  const activeAspectObj = ASPECT_OPTIONS.find((a) => a.id === videoEffects.aspectRatio) || ASPECT_OPTIONS[0];
  const playheadPct = srcDuration > 0 ? Math.max(0, Math.min(100, (currentTime / srcDuration) * 100)) : 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zinc-950/30">
      {/* Hidden Synced BGM Audio Track for Real Live Preview */}
      {bgmSrc && <audio ref={bgmAudioRef} src={bgmSrc} loop={audioCfg.bgmLoop} preload="auto" />}

      {/* Top Studio Action Bar */}
      <div className="px-4 py-2.5 border-b border-zinc-800/80 bg-zinc-950/80 flex items-center justify-between gap-3 shrink-0 flex-wrap">
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleImportVideo}
            disabled={!!busyAction}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-400" />
            {videoPath ? (isKm ? 'ប្ដូរវីដេអូ' : 'Change Video') : (isKm ? 'នាំចូលវីដេអូ' : 'Import Video')}
          </button>

          {videoMeta && (
            <div className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-900/70 border border-zinc-800 text-[11px] text-zinc-300">
              <Film className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate max-w-[180px] font-medium">{videoMeta.name}</span>
              <span className="text-zinc-500 font-mono">
                {videoMeta.width}x{videoMeta.height} • {formatTime(totalEditedDuration)}
              </span>
            </div>
          )}

          {/* Quick Aspect Ratio Switcher */}
          <div className="hidden xl:flex items-center gap-1 p-0.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                onClick={() => setVideoEffects((prev) => ({ ...prev, aspectRatio: opt.id }))}
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors ${
                  videoEffects.aspectRatio === opt.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.id === 'original' ? (isKm ? 'ដើម' : 'Orig') : opt.id}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCloudAutoCaptions}
            disabled={!videoPath || !!busyAction}
            className="px-3 py-1.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-xs font-semibold text-violet-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            {busyAction === 'captions' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Cloud className="w-3.5 h-3.5 text-violet-400" />
            )}
            {isKm ? 'អក្សររត់ Cloud AI' : 'Cloud Auto-Captions'}
          </button>

          <button
            onClick={handleExportVideo}
            disabled={!videoPath || !!busyAction}
            className="px-3.5 py-1.5 rounded-xl studio-btn-primary text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shadow-lg shadow-indigo-500/20"
          >
            {busyAction === 'export' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {isKm ? 'រក្សាទុក MP4 (GPU លឿន)' : 'Export MP4 (GPU Fast)'}
          </button>
        </div>
      </div>

      {/* Status Banner */}
      {(statusMsg || lastOutput) && (
        <div className="px-4 py-1.5 border-b border-zinc-800/60 bg-indigo-950/30 flex items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-2 text-indigo-200 truncate">
            {busyAction ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{statusMsg}</span>
          </div>
          {lastOutput?.outputPath && (
            <button
              onClick={() => window.studioAPI?.showItemInFolder(lastOutput.outputPath)}
              className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <FolderOpen className="w-3 h-3" /> {isKm ? 'បើកហ្វាល់' : 'Show File'}
            </button>
          )}
        </div>
      )}

      {/* Main Workspace: Preview (Left) + CapCut 6-Tab Inspector (Right) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Center-Left: Live Preview Canvas + Cut Controls */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 p-3 gap-2.5">
          <div className="flex-1 min-h-0 rounded-2xl bg-black/85 border border-zinc-800/80 relative flex items-center justify-center overflow-hidden">
            {!videoSrc ? (
              <button
                onClick={handleImportVideo}
                className="flex flex-col items-center gap-3 p-8 rounded-2xl border border-dashed border-zinc-700/80 hover:border-indigo-500/60 bg-zinc-900/40 hover:bg-zinc-900/70 transition-all cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
                  <Scissors className="w-6 h-6" />
                </span>
                <div className="text-center">
                  <div className="text-sm font-bold text-zinc-100">
                    {isKm ? 'នាំចូលវីដេអូដើម្បីកាត់តបែប CapCut Pro' : 'Import Video to Start CapCut Pro Editing'}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    {isKm
                      ? 'កាត់តលឿន • ក្រប/Crop • អក្សរខ្មែរអូសបាន • ពណ៌ ១២ បែប • Sponsor Green Screen • GPU ត្រជាក់ម៉ាស៊ីន'
                      : 'Fast Cut • Live Crop • Draggable Khmer Text • 12 Color FX • Sponsor Chroma Key • GPU Accelerated'}
                  </div>
                </div>
              </button>
            ) : (
              <div
                ref={canvasBoxRef}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerLeave={handleCanvasPointerUp}
                className="relative max-h-full max-w-full flex items-center justify-center overflow-hidden rounded-xl shadow-2xl select-none"
                style={{
                  aspectRatio: activeAspectObj.ratio ? `${activeAspectObj.ratio}` : undefined,
                  height: activeAspectObj.ratio && activeAspectObj.ratio < 1 ? '100%' : undefined,
                  width: !activeAspectObj.ratio || activeAspectObj.ratio >= 1 ? '100%' : undefined,
                  backgroundColor: videoEffects.bgMode === 'solid' ? videoEffects.bgColor : '#000000',
                }}
              >
                {/* REAL Synced CapCut Blurred Video Background */}
                {videoEffects.aspectRatio !== 'original' && videoEffects.bgMode === 'blur' && (
                  <video
                    ref={blurBgVideoRef}
                    src={videoSrc}
                    muted
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 brightness-75 pointer-events-none"
                  />
                )}

                {/* Main Live Video Player */}
                <video
                  ref={videoRef}
                  src={videoSrc}
                  playsInline
                  onLoadedMetadata={handleVideoLoadedMetadata}
                  onTimeUpdate={handleTimeUpdate}
                  onPlay={() => {
                    setIsPlaying(true);
                    syncAuxMedia(true);
                  }}
                  onPause={() => {
                    setIsPlaying(false);
                    syncAuxMedia(false);
                  }}
                  onEnded={() => {
                    setIsPlaying(false);
                    syncAuxMedia(false);
                  }}
                  onClick={togglePlay}
                  className="relative z-10 max-h-full max-w-full object-contain cursor-pointer"
                  style={{
                    filter: previewFilterCss,
                    transform: previewTransformCss,
                    clipPath: previewClipPathCss,
                  }}
                />

                {/* Real Vignette Preview */}
                {videoEffects.vignette && (
                  <div
                    className="absolute inset-0 z-20 pointer-events-none"
                    style={{ boxShadow: 'inset 0 0 90px rgba(0,0,0,0.82)' }}
                  />
                )}

                {/* Real Subtitle Mask Bar Preview */}
                {videoEffects.subMaskMode !== 'none' && (
                  <div
                    className="absolute left-0 right-0 z-20 pointer-events-none"
                    style={{
                      top: `${videoEffects.subMaskY}%`,
                      height: `${videoEffects.subMaskHeight}%`,
                      backgroundColor:
                        videoEffects.subMaskMode === 'solid'
                          ? videoEffects.subMaskColor
                          : 'rgba(15,23,42,0.45)',
                      opacity: videoEffects.subMaskMode === 'solid' ? videoEffects.subMaskOpacity : 0.9,
                      backdropFilter: videoEffects.subMaskMode === 'blur' ? 'blur(12px)' : undefined,
                    }}
                  />
                )}

                {/* REAL Logo Image Overlay Preview */}
                {logoSrc && (
                  <img
                    src={logoSrc}
                    alt="Logo"
                    className="absolute z-25 pointer-events-none object-contain"
                    style={{
                      ...overlayPositionStyle(branding.logoPosition),
                      width: `${branding.logoScale}%`,
                      opacity: branding.logoOpacity,
                    }}
                  />
                )}

                {/* REAL Sponsor Video / Image Overlay Preview */}
                {sponsorSrc && currentTime >= Number(branding.sponsorStartSec || 0) && (
                  sponsorIsImage ? (
                    <img
                      src={sponsorSrc}
                      alt="Sponsor"
                      className="absolute z-25 pointer-events-none object-contain rounded"
                      style={{
                        ...overlayPositionStyle(branding.sponsorPosition),
                        width: branding.sponsorPosition === 'full' ? '100%' : `${branding.sponsorScale}%`,
                      }}
                    />
                  ) : (
                    <video
                      ref={sponsorVideoRef}
                      src={sponsorSrc}
                      muted
                      loop={branding.sponsorLoop}
                      playsInline
                      className="absolute z-25 pointer-events-none object-contain rounded"
                      style={{
                        ...overlayPositionStyle(branding.sponsorPosition),
                        width: branding.sponsorPosition === 'full' ? '100%' : `${branding.sponsorScale}%`,
                        mixBlendMode: branding.sponsorGreenScreen ? 'screen' : 'normal',
                      }}
                    />
                  )
                )}

                {/* REAL Interactive Draggable Timed Text Overlays */}
                {activeTextsNow.map((layer) => (
                  <div
                    key={layer.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      draggingTextIdRef.current = layer.id;
                      setSelectedTextId(layer.id);
                      setInspectorTab('text');
                    }}
                    title={isKm ? 'ចុចអូសដើម្បីប្ដូរទីតាំងអក្សរ' : 'Drag to move text'}
                    className={`absolute z-30 -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg cursor-move select-none whitespace-pre-wrap text-center max-w-[90%] ${
                      selectedTextId === layer.id ? 'ring-2 ring-indigo-400/90' : 'hover:ring-1 hover:ring-white/40'
                    }`}
                    style={{
                      left: `${layer.xPct}%`,
                      top: `${layer.yPct}%`,
                      fontFamily: `"${layer.fontName}", sans-serif`,
                      fontSize: `${Math.max(13, Math.round((layer.fontSize || 40) * 0.55))}px`,
                      fontWeight: layer.bold ? 700 : 400,
                      color: layer.color || '#FFE033',
                      backgroundColor: layer.bgEnabled
                        ? `${layer.bgColor || '#000000'}${Math.round((layer.bgOpacity ?? 0.65) * 255)
                            .toString(16)
                            .padStart(2, '0')}`
                        : 'transparent',
                      textShadow: layer.bgEnabled
                        ? 'none'
                        : `0 0 ${layer.outlineWidth || 3}px ${layer.outlineColor || '#000'}, 1px 1px 2px ${layer.outlineColor || '#000'}`,
                    }}
                  >
                    {layer.text}
                  </div>
                ))}

                {/* REAL Live Timed Caption Preview */}
                {activeCaptionNow && (
                  <div
                    className="absolute left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-lg text-center max-w-[88%] pointer-events-none"
                    style={{
                      bottom: subtitleStyle.position === 'bottom' ? '6%' : undefined,
                      top:
                        subtitleStyle.position === 'top'
                          ? '6%'
                          : subtitleStyle.position === 'center'
                          ? '50%'
                          : undefined,
                      fontFamily: `"${subtitleStyle.fontName}", sans-serif`,
                      fontSize: `${Math.max(13, Math.round((subtitleStyle.fontSize || 24) * 0.72))}px`,
                      fontWeight: 700,
                      color: activeCaptionStyle.primary,
                      backgroundColor: subtitleStyle.preset === 'cinema_box' ? 'rgba(0,0,0,0.68)' : 'transparent',
                      textShadow: `0 0 4px ${activeCaptionStyle.outline}, 1px 1px 2px ${activeCaptionStyle.outline}`,
                    }}
                  >
                    {activeCaptionNow.text}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Playback & Cut Toolbar */}
          <div className="px-3 py-2 rounded-xl bg-zinc-900/80 border border-zinc-800/80 flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-2">
              <button
                onClick={togglePlay}
                disabled={!videoSrc}
                className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <span className="text-xs font-mono text-zinc-200 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800">
                {formatTime(currentTime)} / {formatTime(srcDuration)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={handleSplitAtPlayhead}
                disabled={!videoSrc}
                title="Split video clip at playhead (Shortcut: S)"
                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Scissors className="w-3.5 h-3.5 text-amber-400" />
                {isKm ? 'កាត់ (Split)' : 'Split'}
              </button>
              <button
                onClick={handleDuplicateSelectedClip}
                disabled={!selectedClip}
                title="Duplicate selected clip"
                className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Copy className="w-3.5 h-3.5 text-sky-400" />
                {isKm ? 'ចម្លង' : 'Copy'}
              </button>
              <button
                onClick={() => handleSetInOut('in')}
                disabled={!selectedClip}
                className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-300 cursor-pointer disabled:opacity-40"
              >
                {isKm ? 'ដើម (In)' : 'In'}
              </button>
              <button
                onClick={() => handleSetInOut('out')}
                disabled={!selectedClip}
                className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-300 cursor-pointer disabled:opacity-40"
              >
                {isKm ? 'ចុង (Out)' : 'Out'}
              </button>
              <button
                onClick={handleDeleteSelectedClip}
                disabled={clips.length <= 1}
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-semibold text-rose-300 flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" /> {isKm ? 'លុប' : 'Delete'}
              </button>
              <button
                onClick={handleUndo}
                disabled={!undoStack.length}
                title="Undo (Ctrl+Z)"
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer disabled:opacity-35"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleResetClips}
                disabled={!videoSrc}
                title="Reset timeline cuts"
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-100 cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Center-Right: CapCut Pro 6-Tab Inspector */}
        <aside className="w-[360px] xl:w-[400px] border-l border-zinc-800/80 bg-zinc-950/85 flex flex-col min-h-0 shrink-0">
          {/* Inspector Tabs */}
          <div className="grid grid-cols-6 gap-1 p-2 border-b border-zinc-800/80 shrink-0">
            {inspectorTabs.map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setInspectorTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[10px] font-semibold cursor-pointer transition-all ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="truncate max-w-full">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Inspector Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* TAB 1: TEXT & TITLE OVERLAYS */}
            {inspectorTab === 'text' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                    <Type className="w-4 h-4 text-indigo-400" />
                    {isKm ? 'អក្សរលើវីដេអូ (អូសលើវីដេអូបាន)' : 'Draggable Text Layers'}
                  </span>
                  <button
                    onClick={() => handleAddTextLayer(TEXT_STYLE_PRESETS[0])}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> {isKm ? 'បន្ថែមអក្សរ' : 'Add Text'}
                  </button>
                </div>

                {/* Quick Style Presets */}
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                    {isKm ? 'Style អក្សរ CapCut' : 'CapCut Text Presets'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TEXT_STYLE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          if (selectedText) {
                            updateTextLayer(selectedText.id, {
                              fontName: p.fontName,
                              color: p.color,
                              outlineColor: p.outlineColor,
                              outlineWidth: p.outlineWidth,
                              bgEnabled: p.bgEnabled,
                              bgColor: p.bgColor,
                              bgOpacity: p.bgOpacity,
                            });
                          } else {
                            handleAddTextLayer(p);
                          }
                        }}
                        className="p-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-left cursor-pointer transition-colors"
                      >
                        <div
                          className="text-xs font-bold truncate"
                          style={{
                            color: p.color,
                            backgroundColor: p.bgEnabled ? p.bgColor : 'transparent',
                            padding: p.bgEnabled ? '1px 6px' : 0,
                            borderRadius: 4,
                            display: 'inline-block',
                          }}
                        >
                          {p.name}
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5">{p.fontName}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Text Layer List */}
                {textLayers.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                      <span>{isKm ? `ស្រទាប់អក្សរ (${textLayers.length})` : `Active Layers (${textLayers.length})`}</span>
                      <span className="text-[9px] text-indigo-300 flex items-center gap-1">
                        <Move className="w-2.5 h-2.5" /> {isKm ? 'អូសលើវីដេអូបាន' : 'Drag on video'}
                      </span>
                    </div>
                    {textLayers.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => {
                          setSelectedTextId(t.id);
                          seekTo(t.start);
                        }}
                        className={`p-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                          selectedTextId === t.id
                            ? 'bg-indigo-500/15 border-indigo-500/50'
                            : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-100 truncate">{t.text || '(Empty)'}</div>
                          <div className="text-[10px] font-mono text-zinc-400">
                            {formatTime(t.start)} → {formatTime(t.end)} • {t.fontName}
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteTextLayer(t.id);
                          }}
                          className="p-1 rounded-lg hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Selected Text Editor */}
                {selectedText && (
                  <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                    <div>
                      <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                        {isKm ? 'ខ្លឹមសារអក្សរ' : 'Text Content'}
                      </label>
                      <textarea
                        rows={2}
                        value={selectedText.text}
                        onChange={(e) => updateTextLayer(selectedText.id, { text: e.target.value })}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">Font</label>
                        <select
                          value={selectedText.fontName}
                          onChange={(e) => updateTextLayer(selectedText.id, { fontName: e.target.value })}
                          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-xs text-zinc-100"
                        >
                          {KHMER_FONTS.map((f) => (
                            <option key={f.id} value={f.id}>{f.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {isKm ? 'ទំហំ' : 'Size'}: {selectedText.fontSize}px
                        </label>
                        <input
                          type="range"
                          min={20}
                          max={120}
                          value={selectedText.fontSize}
                          onChange={(e) => updateTextLayer(selectedText.id, { fontSize: Number(e.target.value) })}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          X: {selectedText.xPct}%
                        </label>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={selectedText.xPct}
                          onChange={(e) => updateTextLayer(selectedText.id, { xPct: Number(e.target.value) })}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          Y: {selectedText.yPct}%
                        </label>
                        <input
                          type="range"
                          min={6}
                          max={94}
                          value={selectedText.yPct}
                          onChange={(e) => updateTextLayer(selectedText.id, { yPct: Number(e.target.value) })}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {isKm ? 'ចាប់ផ្ដើម (s)' : 'Start (s)'}
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={selectedText.start}
                          onChange={(e) => updateTextLayer(selectedText.id, { start: Math.max(0, Number(e.target.value)) })}
                          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-xs text-zinc-100"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {isKm ? 'បញ្ចប់ (s)' : 'End (s)'}
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0.5}
                          value={selectedText.end}
                          onChange={(e) => updateTextLayer(selectedText.id, { end: Math.max(selectedText.start + 0.2, Number(e.target.value)) })}
                          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-xs text-zinc-100"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => handleStretchTextFull(selectedText.id)}
                        className="py-1.5 px-2 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-[11px] font-semibold text-indigo-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3 h-3" /> {isKm ? 'ទាញពេញវីដេអូ' : 'Full Video'}
                      </button>
                      <button
                        onClick={handleSplitSelectedText}
                        className="py-1.5 px-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Scissors className="w-3 h-3 text-amber-400" /> {isKm ? 'កាត់អក្សរ' : 'Split Text'}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 items-center">
                      <div>
                        <label className="text-[10px] text-zinc-400 block mb-1">{isKm ? 'ពណ៌អក្សរ' : 'Color'}</label>
                        <input
                          type="color"
                          value={selectedText.color}
                          onChange={(e) => updateTextLayer(selectedText.id, { color: e.target.value })}
                          className="w-full h-7 rounded bg-zinc-950 border border-zinc-700 cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-400 block mb-1">{isKm ? 'ពណ៌ស៊ុម' : 'Outline'}</label>
                        <input
                          type="color"
                          value={selectedText.outlineColor}
                          onChange={(e) => updateTextLayer(selectedText.id, { outlineColor: e.target.value })}
                          className="w-full h-7 rounded bg-zinc-950 border border-zinc-700 cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-400 block mb-1">{isKm ? 'ផ្ទៃប្រអប់' : 'BG Box'}</label>
                        <button
                          onClick={() => updateTextLayer(selectedText.id, { bgEnabled: !selectedText.bgEnabled })}
                          className={`w-full h-7 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            selectedText.bgEnabled ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {selectedText.bgEnabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>

                    {selectedText.bgEnabled && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] text-zinc-400 block mb-1">{isKm ? 'ពណ៌ប្រអប់' : 'Box Color'}</label>
                          <input
                            type="color"
                            value={selectedText.bgColor || '#000000'}
                            onChange={(e) => updateTextLayer(selectedText.id, { bgColor: e.target.value })}
                            className="w-full h-7 rounded bg-zinc-950 border border-zinc-700 cursor-pointer"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-zinc-400 block mb-1">
                            {isKm ? 'ភាពច្បាស់' : 'Opacity'}: {Math.round((selectedText.bgOpacity ?? 0.65) * 100)}%
                          </label>
                          <input
                            type="range"
                            min={15}
                            max={100}
                            value={Math.round((selectedText.bgOpacity ?? 0.65) * 100)}
                            onChange={(e) => updateTextLayer(selectedText.id, { bgOpacity: Number(e.target.value) / 100 })}
                            className="w-full accent-indigo-500"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">{isKm ? 'ចលនាអក្សរ' : 'Animation'}</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {['fade', 'pop', 'none'].map((anim) => (
                          <button
                            key={anim}
                            onClick={() => updateTextLayer(selectedText.id, { animation: anim })}
                            className={`py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                              selectedText.animation === anim ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {anim}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: AUTO-CAPTIONS & SUBTITLE STYLES */}
            {inspectorTab === 'captions' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-zinc-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={burnCaptions}
                      onChange={(e) => setBurnCaptions(e.target.checked)}
                      className="accent-indigo-500 w-3.5 h-3.5"
                    />
                    {isKm ? 'ដាក់អក្សររត់ជាប់វីដេអូ' : 'Burn-in Captions'}
                  </label>
                  <button
                    onClick={handleImportSrt}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-400" /> Import SRT
                  </button>
                </div>

                <button
                  onClick={handleCloudAutoCaptions}
                  disabled={!videoPath || !!busyAction}
                  className="w-full py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-xs font-semibold text-violet-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                  {isKm ? 'បង្កើតអក្សររត់ខ្មែរ Online (Cloud AI)' : 'Generate Khmer Auto-Captions (Cloud AI)'}
                </button>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                    {isKm ? 'Style អក្សររត់ ១០ បែប' : '10 CapCut Caption Styles'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CAPTION_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setSubtitleStyle((prev) => ({ ...prev, preset: p.id }))}
                        className={`p-2 rounded-xl border text-left cursor-pointer ${
                          subtitleStyle.preset === p.id
                            ? 'bg-indigo-500/15 border-indigo-500/60'
                            : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div
                          className="text-xs font-bold"
                          style={{ color: p.primary, textShadow: `0 0 3px ${p.outline}` }}
                        >
                          {p.name}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Khmer Font</label>
                    <select
                      value={subtitleStyle.fontName}
                      onChange={(e) => setSubtitleStyle((prev) => ({ ...prev, fontName: e.target.value }))}
                      className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-xs text-zinc-100"
                    >
                      {KHMER_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>{f.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">
                      {isKm ? 'ទំហំ' : 'Size'}: {subtitleStyle.fontSize}px
                    </label>
                    <input
                      type="range"
                      min={14}
                      max={44}
                      value={subtitleStyle.fontSize}
                      onChange={(e) => setSubtitleStyle((prev) => ({ ...prev, fontSize: Number(e.target.value) }))}
                      className="w-full accent-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {['bottom', 'center', 'top'].map((pos) => (
                    <button
                      key={pos}
                      onClick={() => setSubtitleStyle((prev) => ({ ...prev, position: pos }))}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                        subtitleStyle.position === pos ? 'bg-indigo-600 text-white' : 'bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>

                {/* Editable Captions List */}
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {captions.map((c) => (
                    <div key={c.id} className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono text-indigo-300">
                        <button onClick={() => seekTo(c.start)} className="hover:underline cursor-pointer">
                          {formatTime(c.start)} → {formatTime(c.end)}
                        </button>
                        <button
                          onClick={() => setCaptions((prev) => prev.filter((x) => x.id !== c.id))}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <input
                        value={c.text}
                        onChange={(e) =>
                          setCaptions((prev) => prev.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))
                        }
                        className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-100"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: COLOR GRADING & FX */}
            {inspectorTab === 'color' && (
              <div className="space-y-3.5">
                {/* 8 Real CapCut Pro Video Effects */}
                <div className="p-2.5 rounded-xl bg-zinc-900/75 border border-zinc-800 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {isKm ? 'បែបផែនវីដេអូ CapCut Pro (៨ បែបពិតប្រាកដ)' : '8 Real CapCut Video Effects'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'none', label: isKm ? 'ដើម (None)' : 'None' },
                      { id: 'shake', label: isKm ? 'រំញ័រកាមេរ៉ា (Shake)' : 'Action Shake' },
                      { id: 'vhs_retro', label: 'VHS Retro' },
                      { id: 'glitch_rgb', label: 'Glitch RGB' },
                      { id: 'dreamy_glow', label: isKm ? 'ពន្លឺសុបិន (Glow)' : 'Dreamy Glow' },
                      { id: 'cinema_bars', label: isKm ? 'ស៊ុមភាពយន្ត 2.35:1' : 'Cinema Bars' },
                      { id: 'film_grain', label: isKm ? 'Film Grain កុន' : 'Film Grain' },
                      { id: 'edge_anime', label: isKm ? 'គំនូរ Anime Edge' : 'Anime Edge' },
                    ].map((fx) => (
                      <button
                        key={fx.id}
                        type="button"
                        onClick={() => setVideoEffects((prev) => ({ ...prev, videoEffect: fx.id }))}
                        className={`px-2 py-1.5 rounded-lg text-[10.5px] font-semibold border cursor-pointer truncate ${
                          (videoEffects.videoEffect || 'none') === fx.id
                            ? 'studio-btn-primary text-white border-transparent'
                            : 'bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {fx.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 6 Real CapCut Clip Transitions */}
                <div className="p-2.5 rounded-xl bg-zinc-900/75 border border-zinc-800 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    {isKm ? 'ប្តូរឈុត CapCut Transitions (ចន្លោះឃ្លីប)' : '6 Real Clip Transitions'}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { id: 'none', label: isKm ? 'កាត់ផ្ទាល់' : 'Cut' },
                      { id: 'fade', label: isKm ? 'រលាយ' : 'Fade' },
                      { id: 'fadeblack', label: isKm ? 'ងងឹតភ្លឺ' : 'Black' },
                      { id: 'wipeleft', label: isKm ? 'រុញឆ្វេង' : 'Wipe' },
                      { id: 'slideup', label: isKm ? 'រុញឡើង' : 'Slide Up' },
                      { id: 'circleopen', label: 'Zoom' },
                    ].map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => setVideoEffects((prev) => ({ ...prev, clipTransition: tr.id }))}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                          (videoEffects.clipTransition || 'none') === tr.id
                            ? 'bg-indigo-600 text-white border-indigo-400'
                            : 'bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Real Export Resolution & FPS Selector */}
                <div className="p-2.5 rounded-xl bg-zinc-900/75 border border-zinc-800 grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[10px] font-semibold text-zinc-400 mb-1">{isKm ? 'គុណភាព Export:' : 'Resolution:'}</div>
                    <select
                      value={videoEffects.exportResolution || 'original'}
                      onChange={(e) => setVideoEffects((prev) => ({ ...prev, exportResolution: e.target.value }))}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-[11px] text-zinc-100"
                    >
                      <option value="original">{isKm ? 'ដើម (Original)' : 'Original'}</option>
                      <option value="720p">720p HD</option>
                      <option value="1080p">1080p Full HD</option>
                      <option value="4k">4K Ultra HD</option>
                    </select>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-zinc-400 mb-1">{isKm ? 'ល្បឿនរូបភាព (FPS):' : 'Frame Rate:'}</div>
                    <select
                      value={videoEffects.exportFps || 0}
                      onChange={(e) => setVideoEffects((prev) => ({ ...prev, exportFps: Number(e.target.value) }))}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-[11px] text-zinc-100"
                    >
                      <option value={0}>{isKm ? 'ដើម (Original)' : 'Original'}</option>
                      <option value={30}>30 FPS</option>
                      <option value={60}>60 FPS (Smooth)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                    {isKm ? 'ពណ៌ CapCut ១២ បែប' : '12 CapCut Color Filters'}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {COLOR_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setVideoEffects((prev) => ({ ...prev, colorPreset: p.id }))}
                        className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                          videoEffects.colorPreset === p.id
                            ? 'bg-indigo-500/15 border-indigo-500/70'
                            : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div className={`h-5 rounded-md bg-gradient-to-r ${p.swatch} mb-1.5`} />
                        <div className="text-[10px] font-semibold text-zinc-200 truncate">{p.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Fine-tune Sliders */}
                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                  {[
                    { key: 'brightness', label: isKm ? 'ពន្លឺ (Brightness)' : 'Brightness', min: -0.3, max: 0.3, step: 0.02 },
                    { key: 'contrast', label: isKm ? 'កម្រិតពណ៌ (Contrast)' : 'Contrast', min: 0.6, max: 1.6, step: 0.04 },
                    { key: 'saturation', label: isKm ? 'ភាពឆ្អែត (Saturation)' : 'Saturation', min: 0, max: 2.0, step: 0.05 },
                    { key: 'sharpen', label: isKm ? 'ភាពច្បាស់ (Sharpen)' : 'Sharpen', min: 0, max: 1.5, step: 0.1 },
                    { key: 'fadeIn', label: isKm ? 'Fade In (s)' : 'Fade In (s)', min: 0, max: 3, step: 0.25 },
                    { key: 'fadeOut', label: isKm ? 'Fade Out (s)' : 'Fade Out (s)', min: 0, max: 3, step: 0.25 },
                  ].map((s) => (
                    <div key={s.key}>
                      <div className="flex justify-between text-[11px] text-zinc-300 mb-0.5">
                        <span>{s.label}</span>
                        <span className="font-mono text-indigo-300">{Number(videoEffects[s.key]).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        value={videoEffects[s.key]}
                        onChange={(e) => setVideoEffects((prev) => ({ ...prev, [s.key]: Number(e.target.value) }))}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                  ))}

                  <label className="flex items-center justify-between pt-1 text-xs text-zinc-200 cursor-pointer">
                    <span>{isKm ? 'ស៊ុមងងឹតជុំវិញ (Cinema Vignette)' : 'Cinema Vignette'}</span>
                    <input
                      type="checkbox"
                      checked={videoEffects.vignette}
                      onChange={(e) => setVideoEffects((prev) => ({ ...prev, vignette: e.target.checked }))}
                      className="accent-indigo-500 w-4 h-4"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* TAB 4: CROP, CANVAS & BACKGROUND */}
            {inspectorTab === 'canvas' && (
              <div className="space-y-3.5">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                    {isKm ? 'ទំហំវីដេអូ (Aspect Ratio)' : 'Aspect Ratio'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ASPECT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setVideoEffects((prev) => ({ ...prev, aspectRatio: opt.id }))}
                        className={`py-2 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                          videoEffects.aspectRatio === opt.id
                            ? 'bg-indigo-600 text-white border-indigo-400'
                            : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* REAL Edge Crop Controls (ក្រប / Crop លើ ក្រោម ឆ្វេង ស្ដាំ) */}
                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                      <Crop className="w-3.5 h-3.5 text-indigo-400" />
                      {isKm ? 'កាត់គែម / ក្របវីដេអូ (Crop %)' : 'Edge Crop (%)'}
                    </span>
                    {(videoEffects.cropTop + videoEffects.cropBottom + videoEffects.cropLeft + videoEffects.cropRight) > 0 && (
                      <button
                        onClick={() =>
                          setVideoEffects((prev) => ({
                            ...prev,
                            cropTop: 0,
                            cropBottom: 0,
                            cropLeft: 0,
                            cropRight: 0,
                          }))
                        }
                        className="text-[10px] text-indigo-300 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: 'cropTop', label: isKm ? 'កាត់លើ' : 'Top' },
                      { key: 'cropBottom', label: isKm ? 'កាត់ក្រោម' : 'Bottom' },
                      { key: 'cropLeft', label: isKm ? 'កាត់ឆ្វេង' : 'Left' },
                      { key: 'cropRight', label: isKm ? 'កាត់ស្ដាំ' : 'Right' },
                    ].map((c) => (
                      <div key={c.key}>
                        <div className="flex justify-between text-[10px] text-zinc-300">
                          <span>{c.label}</span>
                          <span className="font-mono text-indigo-300">{videoEffects[c.key]}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={35}
                          value={videoEffects[c.key]}
                          onChange={(e) => setVideoEffects((prev) => ({ ...prev, [c.key]: Number(e.target.value) }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Canvas Background Mode */}
                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {isKm ? 'ផ្ទៃខាងក្រោយ (Canvas BG)' : 'Canvas Background'}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'blur', label: isKm ? 'ព្រាល (Blur)' : 'Blur BG' },
                      { id: 'solid', label: isKm ? 'ពណ៌ (Color)' : 'Solid Color' },
                      { id: 'black', label: isKm ? 'ខ្មៅ (Black)' : 'Black' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setVideoEffects((prev) => ({ ...prev, bgMode: m.id }))}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          videoEffects.bgMode === m.id ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {videoEffects.bgMode === 'solid' && (
                    <div className="flex items-center gap-1.5 pt-1">
                      {BG_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          onClick={() => setVideoEffects((prev) => ({ ...prev, bgColor: hex }))}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            videoEffects.bgColor === hex ? 'border-indigo-400 scale-110' : 'border-zinc-700'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        value={videoEffects.bgColor}
                        onChange={(e) => setVideoEffects((prev) => ({ ...prev, bgColor: e.target.value }))}
                        className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                  )}
                </div>

                {/* Flip & Zoom & Sub Mask */}
                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                  <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <FlipHorizontal className="w-3.5 h-3.5 text-indigo-400" />
                      {isKm ? 'ត្រឡប់រូបភាព (Mirror Flip)' : 'Mirror Flip (Anti-Copyright)'}
                    </span>
                    <input
                      type="checkbox"
                      checked={videoEffects.mirrorFlip}
                      onChange={(e) => setVideoEffects((prev) => ({ ...prev, mirrorFlip: e.target.checked }))}
                      className="accent-indigo-500 w-4 h-4"
                    />
                  </label>

                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-300">
                      <span className="flex items-center gap-1">
                        <ZoomIn className="w-3.5 h-3.5 text-indigo-400" /> Zoom
                      </span>
                      <span className="font-mono text-indigo-300">{videoEffects.zoomPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={135}
                      value={videoEffects.zoomPercent}
                      onChange={(e) => setVideoEffects((prev) => ({ ...prev, zoomPercent: Number(e.target.value) }))}
                      className="w-full accent-indigo-500"
                    />
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-300 mb-1">
                      {isKm ? 'បិទបាំងអក្សរចិនដើម (Sub Mask)' : 'Cover Hardcoded Subtitles'}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {['none', 'blur', 'solid'].map((m) => (
                        <button
                          key={m}
                          onClick={() => setVideoEffects((prev) => ({ ...prev, subMaskMode: m }))}
                          className={`py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                            videoEffects.subMaskMode === m ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: SPONSOR, LOGO & GREEN SCREEN */}
            {inspectorTab === 'sponsor' && (
              <div className="space-y-3.5">
                {/* Logo / Watermark */}
                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-100">
                      {isKm ? 'Logo / Watermark ឆានែល' : 'Channel Logo / Watermark'}
                    </span>
                    {branding.logoPath && (
                      <button
                        onClick={() => setBranding((prev) => ({ ...prev, logoPath: '' }))}
                        className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => handlePickFile('logo')}
                    className="w-full py-2 px-3 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-dashed border-zinc-700 text-xs text-zinc-300 truncate cursor-pointer"
                  >
                    {branding.logoPath ? branding.logoPath.split(/[\\/]/).pop() : (isKm ? 'ជ្រើសរើសរូបភាព Logo (PNG)...' : 'Pick Logo PNG / Image...')}
                  </button>
                  {branding.logoPath && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-zinc-400 block mb-1">Position</label>
                        <select
                          value={branding.logoPosition}
                          onChange={(e) => setBranding((prev) => ({ ...prev, logoPosition: e.target.value }))}
                          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-xs text-zinc-100"
                        >
                          {POSITIONS.filter((p) => p.id !== 'full').map((p) => (
                            <option key={p.id} value={p.id}>{p.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-400 block mb-1">Scale: {branding.logoScale}%</label>
                        <input
                          type="range"
                          min={5}
                          max={45}
                          value={branding.logoScale}
                          onChange={(e) => setBranding((prev) => ({ ...prev, logoScale: Number(e.target.value) }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Sponsor Video / Green Screen */}
                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-100">
                      {isKm ? 'Sponsor វីដេអូ / Green Screen' : 'Sponsor Video / Green Screen'}
                    </span>
                    {branding.sponsorPath && (
                      <button
                        onClick={() => setBranding((prev) => ({ ...prev, sponsorPath: '' }))}
                        className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => handlePickFile('sponsor')}
                    className="w-full py-2 px-3 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-dashed border-zinc-700 text-xs text-zinc-300 truncate cursor-pointer"
                  >
                    {branding.sponsorPath
                      ? branding.sponsorPath.split(/[\\/]/).pop()
                      : (isKm ? 'ជ្រើសរើសវីដេអូ Sponsor / Banner...' : 'Pick Sponsor Video / Green Screen...')}
                  </button>
                  {branding.sponsorPath && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] text-zinc-400 block mb-1">Position</label>
                          <select
                            value={branding.sponsorPosition}
                            onChange={(e) => setBranding((prev) => ({ ...prev, sponsorPosition: e.target.value }))}
                            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-xs text-zinc-100"
                          >
                            {POSITIONS.map((p) => (
                              <option key={p.id} value={p.id}>{p.label}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-zinc-400 block mb-1">Scale: {branding.sponsorScale}%</label>
                          <input
                            type="range"
                            min={12}
                            max={100}
                            value={branding.sponsorScale}
                            onChange={(e) => setBranding((prev) => ({ ...prev, sponsorScale: Number(e.target.value) }))}
                            className="w-full accent-indigo-500"
                          />
                        </div>
                      </div>
                      <label className="flex items-center justify-between text-xs text-emerald-300 cursor-pointer">
                        <span>{isKm ? 'កាត់ផ្ទៃបៃតង (Green Screen Chroma Key)' : 'Remove Green Screen (Chroma Key)'}</span>
                        <input
                          type="checkbox"
                          checked={branding.sponsorGreenScreen}
                          onChange={(e) => setBranding((prev) => ({ ...prev, sponsorGreenScreen: e.target.checked }))}
                          className="accent-emerald-500 w-4 h-4"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs text-zinc-300 cursor-pointer">
                        <span>{isKm ? 'លេង Sponsor ដដែលៗ (Loop)' : 'Loop Sponsor Video'}</span>
                        <input
                          type="checkbox"
                          checked={branding.sponsorLoop}
                          onChange={(e) => setBranding((prev) => ({ ...prev, sponsorLoop: e.target.checked }))}
                          className="accent-indigo-500 w-4 h-4"
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: AUDIO, BGM & CLIP SPEED */}
            {inspectorTab === 'audio' && (
              <div className="space-y-3.5">
                {/* CapCut Audio Pro: Noise Reduce, Voice Enhance, Fade & Voice Changer */}
                <div className="p-3 rounded-xl bg-zinc-900/75 border border-zinc-800 space-y-2.5">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4" />
                    {isKm ? 'CapCut Audio Pro (សំឡេងស្អាត & ប្តូរសំឡេង)' : 'CapCut Audio Pro & Voice Effects'}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-[11px]">
                    <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-950/70 border border-zinc-800 cursor-pointer">
                      <span className="text-zinc-200">{isKm ? 'កាត់សំឡេងរំខាន (Noise Reduction)' : 'Noise Reduction'}</span>
                      <input
                        type="checkbox"
                        checked={!!audioCfg.noiseReduce}
                        onChange={(e) => setAudioCfg((prev) => ({ ...prev, noiseReduce: e.target.checked }))}
                        className="accent-indigo-500 w-3.5 h-3.5"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-950/70 border border-zinc-800 cursor-pointer">
                      <span className="text-zinc-200">{isKm ? 'បង្កើនសំឡេងច្បាស់ Studio (Voice Enhance)' : 'Studio Voice Enhance'}</span>
                      <input
                        type="checkbox"
                        checked={!!audioCfg.voiceEnhance}
                        onChange={(e) => setAudioCfg((prev) => ({ ...prev, voiceEnhance: e.target.checked }))}
                        className="accent-indigo-500 w-3.5 h-3.5"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-950/70 border border-zinc-800 cursor-pointer">
                      <span className="text-zinc-200">{isKm ? 'សំឡេងឡើង/ចុះរលូន (Audio Fade In/Out)' : 'Audio Fade In / Out'}</span>
                      <input
                        type="checkbox"
                        checked={!!audioCfg.audioFade}
                        onChange={(e) => setAudioCfg((prev) => ({ ...prev, audioFade: e.target.checked }))}
                        className="accent-indigo-500 w-3.5 h-3.5"
                      />
                    </label>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-zinc-400 mb-1">
                      {isKm ? 'ប្តូរសំឡេង (Voice Changer):' : 'Voice Changer:'}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { id: 'none', label: isKm ? 'ធម្មតា' : 'Normal' },
                        { id: 'deep_male', label: isKm ? 'ប្រុសធំ' : 'Deep' },
                        { id: 'high_female', label: isKm ? 'ស្រីស្រួយ' : 'High' },
                        { id: 'chipmunk', label: isKm ? 'តុក្កតា' : 'Chipmunk' },
                        { id: 'robot_echo', label: isKm ? 'រ៉ូបូត Echo' : 'Robot' },
                      ].map((ve) => (
                        <button
                          key={ve.id}
                          type="button"
                          onClick={() => setAudioCfg((prev) => ({ ...prev, voiceEffect: ve.id }))}
                          className={`px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                            (audioCfg.voiceEffect || 'none') === ve.id
                              ? 'studio-btn-primary text-white border-transparent'
                              : 'bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {ve.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                  <div className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                    <Gauge className="w-4 h-4 text-indigo-400" />
                    {isKm ? 'ល្បឿនឃ្លីបដែលបានជ្រើស (Speed)' : 'Selected Clip Speed'}
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {SPEED_OPTIONS.map((sp) => (
                      <button
                        key={sp}
                        disabled={!selectedClip}
                        onClick={() =>
                          setClips((prev) =>
                            prev.map((c) => (c.id === selectedClip?.id ? { ...c, speed: sp } : c))
                          )
                        }
                        className={`py-1.5 rounded-lg text-[11px] font-mono font-semibold cursor-pointer ${
                          (selectedClip?.speed || 1) === sp
                            ? 'bg-indigo-600 text-white'
                            : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-3">
                  <div>
                    <div className="flex justify-between text-xs text-zinc-200 mb-1">
                      <span className="flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                        {isKm ? 'សំឡេងវីដេអូដើម' : 'Original Volume'}
                      </span>
                      <span className="font-mono text-indigo-300">{Math.round(audioCfg.origVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      value={Math.round(audioCfg.origVolume * 100)}
                      onChange={(e) => setAudioCfg((prev) => ({ ...prev, origVolume: Number(e.target.value) / 100 }))}
                      className="w-full accent-indigo-500"
                    />
                  </div>

                  <div className="pt-2 border-t border-zinc-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-100">
                        {isKm ? 'ភ្លេងខាងក្រោយ (BGM Music)' : 'Background Music (BGM)'}
                      </span>
                      {audioCfg.bgmPath && (
                        <button
                          onClick={() => setAudioCfg((prev) => ({ ...prev, bgmPath: '' }))}
                          className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <button
                      onClick={() => handlePickFile('bgm')}
                      className="w-full py-2 px-3 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-dashed border-zinc-700 text-xs text-zinc-300 truncate cursor-pointer"
                    >
                      {audioCfg.bgmPath
                        ? audioCfg.bgmPath.split(/[\\/]/).pop()
                        : (isKm ? 'ជ្រើសរើសភ្លេង MP3 / WAV...' : 'Pick BGM Audio (MP3 / WAV)...')}
                    </button>
                    {audioCfg.bgmPath && (
                      <>
                        <div>
                          <div className="flex justify-between text-[11px] text-zinc-300">
                            <span>BGM Volume</span>
                            <span className="font-mono text-indigo-300">{Math.round(audioCfg.bgmVolume * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={150}
                            value={Math.round(audioCfg.bgmVolume * 100)}
                            onChange={(e) => setAudioCfg((prev) => ({ ...prev, bgmVolume: Number(e.target.value) / 100 }))}
                            className="w-full accent-indigo-500"
                          />
                        </div>
                        <label className="flex items-center justify-between text-xs text-zinc-300 cursor-pointer">
                          <span>Loop BGM</span>
                          <input
                            type="checkbox"
                            checked={audioCfg.bgmLoop}
                            onChange={(e) => setAudioCfg((prev) => ({ ...prev, bgmLoop: e.target.checked }))}
                            className="accent-indigo-500 w-4 h-4"
                          />
                        </label>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Interactive CapCut Multi-Track Timeline (Drag-Trim Handles, Zoom 1x-5x, Time Ruler, Expandable) */}
      <div
        className={`${
          timelineExpanded ? 'h-64' : 'h-48'
        } border-t border-zinc-800/80 bg-zinc-950/95 px-4 py-2 flex flex-col gap-1.5 shrink-0 transition-all`}
      >
        <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400 shrink-0">
          <span className="font-semibold uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            {isKm ? 'Timeline កាត់ត CapCut (ទាញគែមឆ្វេង/ស្ដាំដើម្បីកាត់ ឬទាញពេញវីដេអូ)' : 'CapCut Multi-Track Timeline (Drag handles to trim or stretch)'}
          </span>
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-zinc-400 hidden sm:inline">
              {clips.length} {isKm ? 'ឃ្លីប' : 'clip(s)'} • {textLayers.length} {isKm ? 'អក្សរ' : 'text'} • {captions.length} {isKm ? 'អក្សររត់' : 'caps'}
            </span>
            <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg px-1.5 py-0.5">
              <button
                onClick={() => setTimelineZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                className="text-zinc-400 hover:text-white cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <input
                type="range"
                min={1}
                max={5}
                step={0.25}
                value={timelineZoom}
                onChange={(e) => setTimelineZoom(Number(e.target.value))}
                className="w-16 h-1 accent-indigo-500 cursor-pointer"
              />
              <button
                onClick={() => setTimelineZoom((z) => Math.min(5, Number((z + 0.5).toFixed(1))))}
                className="text-zinc-400 hover:text-white cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
              <span className="font-mono text-[9px] text-indigo-300 w-7 text-right">{Math.round(timelineZoom * 100)}%</span>
            </div>
            <button
              onClick={() => setTimelineExpanded((v) => !v)}
              title={timelineExpanded ? 'Normal Timeline Height' : 'Expand Timeline'}
              className="p-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
            >
              {timelineExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {/* Scrollable Zoomable CapCut Timeline Grid */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Fixed Left Track Labels */}
          <div className="w-16 shrink-0 flex flex-col gap-1.5 pr-1.5">
            <div className="h-5 flex items-center text-[9px] font-mono text-zinc-500">Time</div>
            <div className="h-10 flex items-center gap-1 text-[10px] font-semibold text-zinc-300">
              <Film className="w-3 h-3 text-indigo-400 shrink-0" /> Video
            </div>
            <div className="h-8 flex items-center gap-1 text-[10px] font-semibold text-zinc-300">
              <Type className="w-3 h-3 text-amber-400 shrink-0" /> Text
            </div>
            <div className="h-6 flex items-center gap-1 text-[10px] font-semibold text-zinc-400">
              <Music className="w-3 h-3 text-emerald-400 shrink-0" /> Media
            </div>
          </div>

          {/* Horizontal Scrollable Tracks */}
          <div className="flex-1 overflow-x-auto overflow-y-hidden min-w-0">
            <div
              ref={timelineTracksRef}
              style={{ width: `${timelineZoom * 100}%`, minWidth: '100%' }}
              className="relative h-full flex flex-col gap-1.5 select-none"
            >
              {/* Clickable / Draggable CapCut Time Ruler */}
              <div
                onPointerDown={(e) => {
                  if (!videoSrc) return;
                  timelineDragRef.current = { kind: 'playhead' };
                  seekTo(timelineClientXToSec(e.clientX));
                }}
                className="h-5 rounded-md bg-zinc-900/90 border border-zinc-800 relative cursor-ew-resize overflow-hidden"
              >
                {Array.from({ length: Math.max(6, Math.round(8 * timelineZoom)) + 1 }).map((_, idx, arr) => {
                  const frac = idx / (arr.length - 1);
                  const sec = frac * srcDuration;
                  return (
                    <div
                      key={idx}
                      style={{ left: `${frac * 100}%` }}
                      className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                    >
                      <span className="text-[9px] font-mono text-zinc-500 pl-1">{formatTime(sec)}</span>
                      <span className="w-px h-1.5 bg-zinc-700" />
                    </div>
                  );
                })}
              </div>

              {/* Live Red CapCut Playhead Line + Handle */}
              {videoSrc && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-30 pointer-events-none shadow-[0_0_8px_rgba(244,63,94,0.9)]"
                  style={{ left: `${playheadPct}%` }}
                >
                  <div className="w-2.5 h-2.5 -ml-[4px] -mt-0.5 rounded-sm bg-rose-500 border border-white/80" />
                </div>
              )}

              {/* Track 1: Video Clips with Left & Right Drag-to-Trim Handles */}
              <div className="h-10 rounded-lg bg-zinc-900/90 border border-zinc-800/80 relative overflow-hidden">
                {clips.map((c, idx) => {
                  const dur = Math.max(0.1, c.end - c.start);
                  const leftPct = (c.start / srcDuration) * 100;
                  const widthPct = Math.max(2.5, (dur / srcDuration) * 100);
                  const isSel = selectedClip?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedClipId(c.id);
                        seekTo(c.start);
                      }}
                      style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                      className={`absolute top-1 bottom-1 rounded-md flex items-center justify-between text-[10px] font-mono cursor-pointer transition-colors group ${
                        isSel
                          ? 'bg-indigo-600/85 border-2 border-indigo-300 text-white z-10'
                          : 'bg-indigo-950/85 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-900/80'
                      }`}
                    >
                      {/* Left Trim Handle */}
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          pushUndo();
                          setSelectedClipId(c.id);
                          timelineDragRef.current = {
                            kind: 'clip',
                            id: c.id,
                            edge: 'left',
                            startX: e.clientX,
                            origStart: c.start,
                            origEnd: c.end,
                          };
                        }}
                        title={isKm ? 'ទាញដើម្បីកាត់ដើមឃ្លីប' : 'Drag to trim clip start'}
                        className="w-2 h-full bg-white/25 hover:bg-white/80 rounded-l cursor-ew-resize shrink-0"
                      />
                      <span className="truncate px-1.5 flex-1">
                        #{idx + 1} ({formatTime(dur)}) {c.speed !== 1 ? `• ${c.speed}x` : ''}
                      </span>
                      {/* Right Trim Handle */}
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          pushUndo();
                          setSelectedClipId(c.id);
                          timelineDragRef.current = {
                            kind: 'clip',
                            id: c.id,
                            edge: 'right',
                            startX: e.clientX,
                            origStart: c.start,
                            origEnd: c.end,
                          };
                        }}
                        title={isKm ? 'ទាញដើម្បីកាត់ចុងឃ្លីប' : 'Drag to trim clip end'}
                        className="w-2 h-full bg-white/25 hover:bg-white/80 rounded-r cursor-ew-resize shrink-0"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Track 2: Draggable & Stretchable Text Overlays (Drag Left/Right Edge to Full Video!) */}
              <div className="h-8 rounded-lg bg-zinc-900/75 border border-zinc-800/70 relative overflow-hidden">
                {textLayers.map((t) => {
                  const left = Math.min(97, (t.start / srcDuration) * 100);
                  const width = Math.max(3.5, ((t.end - t.start) / srcDuration) * 100);
                  const isSel = selectedTextId === t.id;
                  return (
                    <div
                      key={t.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        pushUndo();
                        setSelectedTextId(t.id);
                        setInspectorTab('text');
                        timelineDragRef.current = {
                          kind: 'text',
                          id: t.id,
                          edge: 'move',
                          startX: e.clientX,
                          origStart: t.start,
                          origEnd: t.end,
                        };
                      }}
                      style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
                      className={`absolute top-0.5 bottom-0.5 rounded flex items-center justify-between text-[10px] cursor-grab active:cursor-grabbing ${
                        isSel
                          ? 'bg-amber-500 text-zinc-950 font-bold ring-1 ring-white z-10'
                          : 'bg-amber-500/35 border border-amber-400/60 text-amber-100 hover:bg-amber-500/50'
                      }`}
                    >
                      {/* Left Stretch/Trim Handle */}
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          pushUndo();
                          setSelectedTextId(t.id);
                          setInspectorTab('text');
                          timelineDragRef.current = {
                            kind: 'text',
                            id: t.id,
                            edge: 'left',
                            startX: e.clientX,
                            origStart: t.start,
                            origEnd: t.end,
                          };
                        }}
                        title={isKm ? 'ទាញឆ្វេងដើម្បីពង្រីក ឬកាត់ដើមអក្សរ' : 'Drag left edge to trim/stretch'}
                        className="w-2 h-full bg-black/30 hover:bg-white rounded-l cursor-ew-resize shrink-0"
                      />
                      <span className="truncate px-1.5 flex-1">{t.text || 'Text'}</span>
                      {/* Right Stretch/Trim Handle */}
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          pushUndo();
                          setSelectedTextId(t.id);
                          setInspectorTab('text');
                          timelineDragRef.current = {
                            kind: 'text',
                            id: t.id,
                            edge: 'right',
                            startX: e.clientX,
                            origStart: t.start,
                            origEnd: t.end,
                          };
                        }}
                        title={isKm ? 'ទាញស្ដាំឱ្យពេញវីដេអូ ឬកាត់ចុងអក្សរ' : 'Drag right edge to stretch to full video'}
                        className="w-2 h-full bg-black/30 hover:bg-white rounded-r cursor-ew-resize shrink-0"
                      />
                    </div>
                  );
                })}
                {!textLayers.length && captions.length > 0 && (
                  <div className="h-full flex items-center px-2 text-[10px] text-violet-300">
                    {captions.length} {isKm ? 'ឃ្លាអក្សររត់រួចរាល់ (Captions Active)' : 'caption lines active'}
                  </div>
                )}
              </div>

              {/* Track 3: Sponsor, Logo & BGM */}
              <div className="h-6 rounded-lg bg-zinc-900/60 border border-zinc-800/60 flex items-center gap-2 px-2 text-[10px] text-zinc-400 overflow-x-auto">
                {branding.logoPath && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-medium">
                    Logo: {branding.logoPath.split(/[\\/]/).pop()}
                  </span>
                )}
                {branding.sponsorPath && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-medium">
                    Sponsor: {branding.sponsorPath.split(/[\\/]/).pop()}
                  </span>
                )}
                {audioCfg.bgmPath && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-medium">
                    BGM: {audioCfg.bgmPath.split(/[\\/]/).pop()}
                  </span>
                )}
                {!branding.logoPath && !branding.sponsorPath && !audioCfg.bgmPath && (
                  <span className="text-zinc-500">
                    {isKm ? 'បន្ថែម Logo, Sponsor ឬភ្លេង BGM នៅផ្ទាំងខាងស្ដាំ' : 'Add Logo, Sponsor or BGM from the right inspector'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
