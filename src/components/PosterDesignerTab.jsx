import React, { useState, useEffect, useRef } from 'react';
import {
  Upload,
  Shuffle,
  Download,
  Layers,
  Image as ImageIcon,
  Type,
  Palette,
  Sparkles,
  Frame,
  X,
} from 'lucide-react';

// 20 Cinema Color & Mood Filters
const COLOR_MOODS = [
  { id: 'original', label: 'Original', filter: 'none', tint: null },
  { id: 'cinema_gold', label: 'Cinema Gold', filter: 'contrast(1.14) saturate(1.22) brightness(1.02)', tint: 'rgba(255,185,40,0.12)' },
  { id: 'crimson_action', label: 'Crimson Action', filter: 'contrast(1.25) saturate(1.28) brightness(0.95)', tint: 'rgba(220,20,60,0.16)' },
  { id: 'royal_palace', label: 'Royal Palace', filter: 'contrast(1.18) saturate(1.30) sepia(0.18)', tint: 'rgba(218,165,32,0.14)' },
  { id: 'neon_cyber', label: 'Neon Cyber', filter: 'contrast(1.22) saturate(1.45) hue-rotate(-12deg)', tint: 'rgba(0,220,255,0.14)' },
  { id: 'midnight_noir', label: 'Midnight Noir', filter: 'contrast(1.32) saturate(0.55) brightness(0.88)', tint: 'rgba(15,25,65,0.22)' },
  { id: 'sunset_romance', label: 'Sunset Romance', filter: 'contrast(1.08) saturate(1.32) brightness(1.04)', tint: 'rgba(255,95,120,0.16)' },
  { id: 'emerald_magic', label: 'Emerald Magic', filter: 'contrast(1.16) saturate(1.25) hue-rotate(14deg)', tint: 'rgba(16,185,129,0.15)' },
  { id: 'ice_thriller', label: 'Ice Thriller', filter: 'contrast(1.20) saturate(0.82) brightness(0.96)', tint: 'rgba(56,189,248,0.18)' },
  { id: 'vintage_90s', label: 'Vintage 1990', filter: 'contrast(0.96) saturate(0.75) sepia(0.32)', tint: 'rgba(180,130,70,0.12)' },
  { id: 'drama_vivid', label: 'Drama Vivid', filter: 'contrast(1.18) saturate(1.42) brightness(1.04)', tint: null },
  { id: 'high_contrast', label: 'High Contrast', filter: 'contrast(1.38) saturate(1.10) brightness(0.98)', tint: null },
  { id: 'warm_glow', label: 'Warm Glow', filter: 'contrast(1.06) saturate(1.18) brightness(1.08)', tint: 'rgba(255,140,0,0.12)' },
  { id: 'cool_steel', label: 'Cool Steel', filter: 'contrast(1.15) saturate(0.72) brightness(0.95)', tint: 'rgba(100,130,180,0.16)' },
  { id: 'rose_dream', label: 'Rose Dream', filter: 'contrast(1.05) saturate(1.22) brightness(1.05)', tint: 'rgba(244,114,182,0.16)' },
  { id: 'golden_hour', label: 'Golden Hour', filter: 'contrast(1.12) saturate(1.35) sepia(0.14)', tint: 'rgba(251,191,36,0.15)' },
  { id: 'dark_fantasy', label: 'Dark Fantasy', filter: 'contrast(1.28) saturate(1.15) brightness(0.84)', tint: 'rgba(109,40,217,0.20)' },
  { id: 'ultra_crisp', label: 'Ultra Crisp', filter: 'contrast(1.22) saturate(1.16) brightness(1.05)', tint: null },
  { id: 'sepia_classic', label: 'Sepia Classic', filter: 'sepia(0.55) contrast(1.12)', tint: 'rgba(120,75,30,0.14)' },
  { id: 'violet_night', label: 'Violet Night', filter: 'contrast(1.20) saturate(1.30) brightness(0.92)', tint: 'rgba(139,92,246,0.18)' },
];

// 16 Luxury Khmer Text Effects
const TEXT_EFFECTS = [
  { id: 'gold_3d', label: '3D Metallic Gold', grad: ['#FFF7CC', '#F5C542', '#B8860B'], stroke: '#2B1600', glow: '#FFB800', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'fire_inferno', label: 'Fire Inferno', grad: ['#FFF59D', '#FF7043', '#D50000'], stroke: '#3E0000', glow: '#FF3D00', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'neon_cyan', label: 'Neon Cyan Glow', grad: ['#E0FFFF', '#00E5FF', '#00838F'], stroke: '#002633', glow: '#00E5FF', shadow: 'rgba(0,229,255,0.6)' },
  { id: 'crimson_drama', label: 'Crimson Drama', grad: ['#FFCDD2', '#FF1744', '#880E4F'], stroke: '#1A0008', glow: '#FF1744', shadow: 'rgba(0,0,0,0.92)' },
  { id: 'royal_silver', label: 'Royal Silver', grad: ['#FFFFFF', '#CBD5E1', '#64748B'], stroke: '#0F172A', glow: '#E2E8F0', shadow: 'rgba(0,0,0,0.88)' },
  { id: 'electric_violet', label: 'Electric Violet', grad: ['#F3E8FF', '#C084FC', '#7E22CE'], stroke: '#1E0038', glow: '#A855F7', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'ice_crystal', label: 'Ice Crystal', grad: ['#FFFFFF', '#BAE6FD', '#0284C7'], stroke: '#082F49', glow: '#38BDF8', shadow: 'rgba(0,0,0,0.88)' },
  { id: 'sunset_flame', label: 'Sunset Flame', grad: ['#FEF08A', '#FB7185', '#9333EA'], stroke: '#2E073F', glow: '#F43F5E', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'hollywood_white', label: 'Hollywood White', grad: ['#FFFFFF', '#F8FAFC', '#E2E8F0'], stroke: '#000000', glow: '#FFFFFF', shadow: 'rgba(0,0,0,0.95)' },
  { id: 'emerald_neon', label: 'Emerald Neon', grad: ['#D1FAE5', '#34D399', '#047857'], stroke: '#022C22', glow: '#10B981', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'rose_gold', label: 'Rose Gold', grad: ['#FFF1F2', '#FDA4AF', '#BE123C'], stroke: '#3B0718', glow: '#FB7185', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'toxic_lime', label: 'Toxic Lime', grad: ['#ECFCCB', '#A3E635', '#4D7C0F'], stroke: '#1A2E05', glow: '#84CC16', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'amber_luxury', label: 'Amber Luxury', grad: ['#FEF3C7', '#F59E0B', '#92400E'], stroke: '#291000', glow: '#F59E0B', shadow: 'rgba(0,0,0,0.92)' },
  { id: 'ocean_blue', label: 'Ocean Blue', grad: ['#DBEAFE', '#3B82F6', '#1E3A8A'], stroke: '#0B1739', glow: '#3B82F6', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'magenta_pop', label: 'Magenta Pop', grad: ['#FCE7F3', '#F472B6', '#BE185D'], stroke: '#3B0722', glow: '#EC4899', shadow: 'rgba(0,0,0,0.9)' },
  { id: 'chrome_gold', label: 'Chrome Gold', grad: ['#FFFFFF', '#FDE047', '#CA8A04'], stroke: '#1C1917', glow: '#FACC15', shadow: 'rgba(0,0,0,0.95)' },
];

// 12 Pro Frame & Lighting Overlays
const FRAME_STYLES = [
  { id: 'bottom_fade', label: 'Cinema Bottom Fade' },
  { id: 'gold_double', label: 'Gold Double Border' },
  { id: 'neon_edge', label: 'Neon Edge Glow' },
  { id: 'corner_brackets', label: 'Luxury Corner Brackets' },
  { id: 'letterbox', label: 'Hollywood Letterbox' },
  { id: 'spotlight', label: 'Spotlight Vignette' },
  { id: 'royal_arch', label: 'Royal Gold Arch' },
  { id: 'action_slash', label: 'Action Glow Stripe' },
  { id: 'film_strip', label: 'Cinema Film Strip' },
  { id: 'top_bottom_fade', label: 'Top + Bottom Shadow' },
  { id: 'glass_footer', label: 'Dark Glass Footer' },
  { id: 'none', label: 'Clean (No Frame)' },
];

const POSTER_FONTS = [
  { id: 'Moul', label: 'Khmer Moul (មូល — ចំណងជើងរឿង)' },
  { id: 'Battambang', label: 'Khmer Battambang (បាត់ដំបង)' },
  { id: 'Siemreap', label: 'Khmer Siemreap (សៀមរាប)' },
  { id: 'Khmer', label: 'Khmer NiDA (ខ្មែរ NiDA)' },
  { id: 'Segoe UI', label: 'Modern Bold (English / Mix)' },
];

const BADGE_PRESETS = ['ភាគទី ០១', 'និយាយខ្មែរ', 'ពេញរឿង HD', 'VIP DRAMA', 'ថ្មីៗ ២០២៦', 'EP 01'];

const BADGE_COLORS = [
  { id: 'crimson', bg: '#DC2626', border: '#FCA5A5', text: '#FFFFFF' },
  { id: 'gold', bg: '#CA8A04', border: '#FEF08A', text: '#09090B' },
  { id: 'violet', bg: '#7C3AED', border: '#DDD6FE', text: '#FFFFFF' },
  { id: 'emerald', bg: '#059669', border: '#A7F3D0', text: '#FFFFFF' },
  { id: 'cyan', bg: '#0284C7', border: '#BAE6FD', text: '#FFFFFF' },
  { id: 'dark', bg: '#18181B', border: '#F59E0B', text: '#FDE047' },
];

const TOTAL_COMBOS = COLOR_MOODS.length * TEXT_EFFECTS.length * FRAME_STYLES.length * POSTER_FONTS.length;

export default function PosterDesignerTab({ initialImageUrl, onApplyAsLogo, onAddLog }) {
  const canvasRef = useRef(null);
  const bgImgRef = useRef(null);
  const logoImgRef = useRef(null);

  const [bgSrc, setBgSrc] = useState(initialImageUrl || '');
  const [logoSrc, setLogoSrc] = useState('');
  const [aspect, setAspect] = useState('9:16');

  const [title, setTitle] = useState('រឿងភាគល្បីប្រចាំឆ្នាំ');
  const [subtitle, setSubtitle] = useState('និយាយខ្មែរ • គុណភាព HD 1080P');
  const [badgeText, setBadgeText] = useState('ភាគទី ០១');
  const [badgePos, setBadgePos] = useState('top-right');
  const [badgeColorId, setBadgeColorId] = useState('crimson');

  const [moodId, setMoodId] = useState('cinema_gold');
  const [textEffectId, setTextEffectId] = useState('gold_3d');
  const [frameId, setFrameId] = useState('bottom_fade');
  const [fontName, setFontName] = useState('Moul');

  const [titleSize, setTitleSize] = useState(64);
  const [titleY, setTitleY] = useState(82);
  const [outlineW, setOutlineW] = useState(8);
  const [glowStr, setGlowStr] = useState(18);
  const [vignette, setVignette] = useState(0.55);
  const [logoScale, setLogoScale] = useState(16);

  const [imgTick, setImgTick] = useState(0);
  const [saving, setSaving] = useState(false);

  // Sync if user clicks "Edit in Poster Designer" from AI Generator tab
  useEffect(() => {
    if (initialImageUrl) setBgSrc(initialImageUrl);
  }, [initialImageUrl]);

  // Load background image object
  useEffect(() => {
    if (!bgSrc) {
      bgImgRef.current = null;
      setImgTick((t) => t + 1);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      bgImgRef.current = img;
      setImgTick((t) => t + 1);
    };
    img.src = bgSrc;
  }, [bgSrc]);

  // Load overlay logo image object
  useEffect(() => {
    if (!logoSrc) {
      logoImgRef.current = null;
      setImgTick((t) => t + 1);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      logoImgRef.current = img;
      setImgTick((t) => t + 1);
    };
    img.src = logoSrc;
  }, [logoSrc]);

  const getCanvasDims = () => {
    const map = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '3:4': [1080, 1440] };
    return map[aspect] || [1080, 1920];
  };

  // Live HD Canvas Render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const [W, H] = getCanvasDims();
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const mood = COLOR_MOODS.find((m) => m.id === moodId) || COLOR_MOODS[0];
    const te = TEXT_EFFECTS.find((t) => t.id === textEffectId) || TEXT_EFFECTS[0];
    const badgeCol = BADGE_COLORS.find((b) => b.id === badgeColorId) || BADGE_COLORS[0];

    // 1. Background image (cover fit) or cinematic default gradient
    ctx.save();
    ctx.filter = mood.filter || 'none';
    if (bgImgRef.current) {
      const img = bgImgRef.current;
      const scale = Math.max(W / img.width, H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#1e1b4b');
      g.addColorStop(0.5, '#09090b');
      g.addColorStop(1, '#3b0764');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();

    // 2. Mood Color Tint
    if (mood.tint) {
      ctx.fillStyle = mood.tint;
      ctx.fillRect(0, 0, W, H);
    }

    // 3. Vignette
    if (vignette > 0.02) {
      const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.28, W / 2, H / 2, Math.max(W, H) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${vignette.toFixed(2)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }

    // 4. Frame & Lighting Overlays
    if (frameId === 'bottom_fade' || frameId === 'top_bottom_fade') {
      const bf = ctx.createLinearGradient(0, H * 0.52, 0, H);
      bf.addColorStop(0, 'rgba(0,0,0,0)');
      bf.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = bf;
      ctx.fillRect(0, H * 0.52, W, H * 0.48);
    }
    if (frameId === 'top_bottom_fade') {
      const tf = ctx.createLinearGradient(0, 0, 0, H * 0.25);
      tf.addColorStop(0, 'rgba(0,0,0,0.75)');
      tf.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = tf;
      ctx.fillRect(0, 0, W, H * 0.25);
    }
    if (frameId === 'gold_double') {
      ctx.strokeStyle = '#F5C542';
      ctx.lineWidth = 10;
      ctx.strokeRect(28, 28, W - 56, H - 56);
      ctx.strokeStyle = 'rgba(255,240,180,0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(46, 46, W - 92, H - 92);
    }
    if (frameId === 'neon_edge') {
      ctx.save();
      ctx.strokeStyle = te.glow;
      ctx.lineWidth = 12;
      ctx.shadowColor = te.glow;
      ctx.shadowBlur = 35;
      ctx.strokeRect(24, 24, W - 48, H - 48);
      ctx.restore();
    }
    if (frameId === 'corner_brackets') {
      const len = Math.min(W, H) * 0.11;
      const m = 38;
      ctx.save();
      ctx.strokeStyle = te.grad[1];
      ctx.lineWidth = 10;
      ctx.shadowColor = te.glow;
      ctx.shadowBlur = 16;
      const corners = [
        [[m, m + len], [m, m], [m + len, m]],
        [[W - m - len, m], [W - m, m], [W - m, m + len]],
        [[m, H - m - len], [m, H - m], [m + len, H - m]],
        [[W - m - len, H - m], [W - m, H - m], [W - m, H - m - len]],
      ];
      for (const pts of corners) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        ctx.lineTo(pts[1][0], pts[1][1]);
        ctx.lineTo(pts[2][0], pts[2][1]);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (frameId === 'letterbox') {
      const barH = Math.round(H * 0.085);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, barH);
      ctx.fillRect(0, H - barH, W, barH);
    }
    if (frameId === 'spotlight') {
      const sg = ctx.createRadialGradient(W / 2, H * 0.36, 40, W / 2, H * 0.42, W * 0.7);
      sg.addColorStop(0, 'rgba(255,255,255,0.12)');
      sg.addColorStop(1, 'rgba(0,0,0,0.68)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, W, H);
    }
    if (frameId === 'royal_arch') {
      ctx.save();
      ctx.strokeStyle = '#EAB308';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(36, 36, W - 72, H - 72, [W * 0.35, W * 0.35, 24, 24]);
      ctx.stroke();
      ctx.restore();
    }
    if (frameId === 'action_slash') {
      ctx.save();
      const sg = ctx.createLinearGradient(0, H * 0.72, W, H);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.5, 'rgba(0,0,0,0.75)');
      sg.addColorStop(1, 'rgba(0,0,0,0.92)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, H * 0.68, W, H * 0.32);
      ctx.strokeStyle = te.glow;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.73);
      ctx.lineTo(W, H * 0.67);
      ctx.stroke();
      ctx.restore();
    }
    if (frameId === 'film_strip') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(0, 0, 52, H);
      ctx.fillRect(W - 52, 0, 52, H);
      ctx.fillStyle = '#e4e4e7';
      for (let y = 24; y < H - 24; y += 64) {
        ctx.fillRect(14, y, 24, 34);
        ctx.fillRect(W - 38, y, 24, 34);
      }
    }
    if (frameId === 'glass_footer') {
      ctx.save();
      ctx.fillStyle = 'rgba(9,9,14,0.72)';
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(54, H * 0.70, W - 108, H * 0.24, 28);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 5. Logo Overlay (Top-Left)
    if (logoImgRef.current) {
      const lImg = logoImgRef.current;
      const lw = W * (logoScale / 100);
      const lh = (lImg.height / lImg.width) * lw;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 14;
      ctx.drawImage(lImg, 48, 48, lw, lh);
      ctx.restore();
    }

    // 6. Episode / VIP Badge Ribbon
    if (badgeText.trim()) {
      ctx.save();
      const bFont = `700 ${Math.round(W * 0.036)}px '${fontName}', 'Battambang', sans-serif`;
      ctx.font = bFont;
      const tw = ctx.measureText(badgeText.trim()).width;
      const bw = tw + 56;
      const bh = Math.round(W * 0.072);
      let bx = W - bw - 48;
      let by = 52;
      if (badgePos === 'top-left') bx = 48;
      else if (badgePos === 'bottom-center') {
        bx = (W - bw) / 2;
        by = H - bh - 54;
      }
      ctx.fillStyle = badgeCol.bg;
      ctx.strokeStyle = badgeCol.border;
      ctx.lineWidth = 4;
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = badgeCol.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText.trim(), bx + bw / 2, by + bh / 2 + 2);
      ctx.restore();
    }

    // 7. Main Khmer / Drama Title with Luxury Multi-Stop Gradient + Outline + Glow
    const centerY = (H * titleY) / 100;
    const lines = (title || '').split('\n').filter((l) => l.trim());
    const scaledSize = Math.round((titleSize / 1080) * W * 1.45);
    const lineHeight = Math.round(scaledSize * 1.32);

    ctx.save();
    ctx.font = `700 ${scaledSize}px '${fontName}', 'Battambang', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    lines.forEach((line, idx) => {
      const ly = centerY + (idx - (lines.length - 1) / 2) * lineHeight;
      const grad = ctx.createLinearGradient(0, ly - scaledSize * 0.6, 0, ly + scaledSize * 0.6);
      grad.addColorStop(0, te.grad[0]);
      grad.addColorStop(0.52, te.grad[1]);
      grad.addColorStop(1, te.grad[2]);

      // Outer shadow + glow
      ctx.shadowColor = te.shadow;
      ctx.shadowBlur = Math.max(8, glowStr);
      ctx.shadowOffsetY = 6;
      if (outlineW > 0) {
        ctx.strokeStyle = te.stroke;
        ctx.lineWidth = outlineW * 2;
        ctx.strokeText(line, W / 2, ly);
      }

      // Colored glow pass
      ctx.shadowColor = te.glow;
      ctx.shadowBlur = glowStr;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = grad;
      ctx.fillText(line, W / 2, ly);
    });
    ctx.restore();

    // 8. Subtitle / Tagline
    if (subtitle.trim()) {
      ctx.save();
      const subSize = Math.max(24, Math.round(scaledSize * 0.42));
      const subY = centerY + ((lines.length || 1) * lineHeight) / 2 + subSize * 0.9;
      ctx.font = `700 ${subSize}px 'Battambang', 'Siemreap', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(0,0,0,0.95)';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 6;
      ctx.strokeText(subtitle.trim(), W / 2, subY);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(subtitle.trim(), W / 2, subY);
      ctx.restore();
    }
  }, [
    aspect, title, subtitle, badgeText, badgePos, badgeColorId,
    moodId, textEffectId, frameId, fontName, titleSize, titleY,
    outlineW, glowStr, vignette, logoScale, imgTick,
  ]);

  const handlePickPoster = async () => {
    const p = await window.studioAPI?.openImage('Select Drama Poster Image');
    if (p) setBgSrc(window.studioAPI.mediaUrl(p));
  };

  const handlePickLogo = async () => {
    const p = await window.studioAPI?.openImage('Select Logo Overlay');
    if (p) setLogoSrc(window.studioAPI.mediaUrl(p));
  };

  const handleRandomStyle = () => {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    setMoodId(pick(COLOR_MOODS).id);
    setTextEffectId(pick(TEXT_EFFECTS).id);
    setFrameId(pick(FRAME_STYLES).id);
    setFontName(pick(POSTER_FONTS).id);
    setBadgeColorId(pick(BADGE_COLORS).id);
  };

  const exportToDiskPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !window.studioAPI?.writePosterPng) return null;
    const dataUrl = canvas.toDataURL('image/png');
    return await window.studioAPI.writePosterPng(dataUrl, `Custom_Poster_${Date.now()}.png`);
  };

  const handleSavePng = async () => {
    setSaving(true);
    try {
      const tmpPng = await exportToDiskPng();
      if (!tmpPng) return;
      const saved = await window.studioAPI.saveImage(tmpPng, `Drama_Poster_${Date.now()}.png`);
      if (saved) onAddLog?.(`Saved Custom Poster HD PNG to: ${saved}`);
    } finally {
      setSaving(false);
    }
  };

  const handleUseOverlay = async () => {
    setSaving(true);
    try {
      const tmpPng = await exportToDiskPng();
      if (tmpPng) onApplyAsLogo?.(tmpPng);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 grid grid-cols-12 gap-4 min-h-0 overflow-hidden">
      {/* Left Controls */}
      <div className="col-span-5 bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-4 flex flex-col gap-3.5 overflow-y-auto">
        {/* Upload Poster + Randomizer */}
        <div className="flex items-center gap-2">
          <button
            onClick={handlePickPoster}
            className="flex-1 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> {bgSrc ? 'Change Poster Image' : 'Upload Drama Poster'}
          </button>
          <button
            onClick={handleRandomStyle}
            title={`Randomize across ${TOTAL_COMBOS.toLocaleString()}+ unique styles`}
            className="py-2 px-3 rounded-lg bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
          >
            <Shuffle className="w-3.5 h-3.5" /> Random Style
          </button>
        </div>

        <div className="text-[10px] text-center text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/20 rounded-lg py-1">
          <Sparkles className="w-3 h-3 inline mr-1" />
          <strong>{TOTAL_COMBOS.toLocaleString()}+ Unique Style Combinations</strong> (20 Color Moods × 16 Text FX × 12 Frames × 5 Khmer Fonts)
        </div>

        {/* Title & Subtitle */}
        <div className="space-y-2">
          <label className="block text-[11px] font-medium text-zinc-300 flex items-center gap-1">
            <Type className="w-3.5 h-3.5 text-indigo-400" /> Main Title (ចំណងជើងរឿង — អាចចុះបន្ទាត់បាន)
          </label>
          <textarea
            rows={2}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="សរសេរចំណងជើងរឿង..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500 resize-none"
          />
          <input
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Subtitle / Tagline (ឧ. និយាយខ្មែរ • ពេញរឿង HD)"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Episode / VIP Badge */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-medium text-zinc-300">Episode / VIP Badge</label>
            <div className="flex gap-1">
              {BADGE_COLORS.map((bc) => (
                <button
                  key={bc.id}
                  onClick={() => setBadgeColorId(bc.id)}
                  className={`w-4 h-4 rounded-full border-2 cursor-pointer ${badgeColorId === bc.id ? 'border-white scale-110' : 'border-zinc-700'}`}
                  style={{ backgroundColor: bc.bg }}
                />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-12 gap-1.5">
            <input
              value={badgeText}
              onChange={(e) => setBadgeText(e.target.value)}
              placeholder="Leave empty to hide"
              className="col-span-7 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
            />
            <select
              value={badgePos}
              onChange={(e) => setBadgePos(e.target.value)}
              className="col-span-5 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              <option value="top-right">Top Right</option>
              <option value="top-left">Top Left</option>
              <option value="bottom-center">Bottom Center</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-1">
            {BADGE_PRESETS.map((bp) => (
              <button
                key={bp}
                onClick={() => setBadgeText(bp)}
                className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
              >
                {bp}
              </button>
            ))}
          </div>
        </div>

        {/* Style Selectors: Font, Text FX, Color Mood, Frame */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Khmer Font</label>
            <select
              value={fontName}
              onChange={(e) => setFontName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              {POSTER_FONTS.map((f) => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" /> Text Effect (16)
            </label>
            <select
              value={textEffectId}
              onChange={(e) => setTextEffectId(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              {TEXT_EFFECTS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1 flex items-center gap-1">
              <Palette className="w-3 h-3 text-sky-400" /> Color Mood (20)
            </label>
            <select
              value={moodId}
              onChange={(e) => setMoodId(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              {COLOR_MOODS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1 flex items-center gap-1">
              <Frame className="w-3 h-3 text-violet-400" /> Frame / Border (12)
            </label>
            <select
              value={frameId}
              onChange={(e) => setFrameId(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              {FRAME_STYLES.map((fr) => (
                <option key={fr.id} value={fr.id}>{fr.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Fine Sliders */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] text-zinc-400">
          <div>
            <label>Title Size ({titleSize})</label>
            <input type="range" min="28" max="110" value={titleSize} onChange={(e) => setTitleSize(Number(e.target.value))} className="w-full accent-indigo-500" />
          </div>
          <div>
            <label>Vertical Pos ({titleY}%)</label>
            <input type="range" min="15" max="90" value={titleY} onChange={(e) => setTitleY(Number(e.target.value))} className="w-full accent-indigo-500" />
          </div>
          <div>
            <label>Outline ({outlineW}px)</label>
            <input type="range" min="0" max="16" value={outlineW} onChange={(e) => setOutlineW(Number(e.target.value))} className="w-full accent-amber-500" />
          </div>
          <div>
            <label>Glow ({glowStr})</label>
            <input type="range" min="0" max="40" value={glowStr} onChange={(e) => setGlowStr(Number(e.target.value))} className="w-full accent-violet-500" />
          </div>
          <div>
            <label>Vignette ({Math.round(vignette * 100)}%)</label>
            <input type="range" min="0" max="0.9" step="0.05" value={vignette} onChange={(e) => setVignette(Number(e.target.value))} className="w-full accent-sky-500" />
          </div>
          <div>
            <label>Aspect Ratio</label>
            <select value={aspect} onChange={(e) => setAspect(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-200">
              <option value="9:16">9:16 TikTok / Reels</option>
              <option value="16:9">16:9 YouTube Cover</option>
              <option value="3:4">3:4 Movie Poster</option>
              <option value="1:1">1:1 Square</option>
            </select>
          </div>
        </div>

        {/* Optional Corner Logo */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/70">
          <button
            onClick={handlePickLogo}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" /> {logoSrc ? 'Change Logo' : 'Add Corner Logo'}
          </button>
          {logoSrc && (
            <div className="flex items-center gap-2 flex-1">
              <input type="range" min="8" max="35" value={logoScale} onChange={(e) => setLogoScale(Number(e.target.value))} className="flex-1 accent-emerald-500" />
              <button onClick={() => setLogoSrc('')} className="text-rose-400 hover:text-rose-300 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right Live HD Canvas Preview */}
      <div className="col-span-7 bg-zinc-900/40 border border-zinc-800/80 rounded-xl p-4 flex flex-col min-h-0 overflow-hidden gap-3">
        <div className="flex-1 min-h-0 bg-zinc-950 rounded-xl border border-zinc-800/80 flex items-center justify-center overflow-hidden p-3">
          <canvas
            ref={canvasRef}
            className="max-h-full max-w-full object-contain rounded-lg shadow-2xl"
          />
        </div>

        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-zinc-400">
            Live HD Canvas • Ratio: <span className="text-zinc-200">{aspect}</span> • Font:{' '}
            <span className="text-zinc-200">{fontName}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleUseOverlay}
              disabled={saving}
              className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-medium text-indigo-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" /> Use as Video Overlay
            </button>
            <button
              onClick={handleSavePng}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Save HD PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
