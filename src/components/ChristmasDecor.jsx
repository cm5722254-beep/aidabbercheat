import React from 'react';
import { Gift, Snowflake, Sparkles, Trees } from 'lucide-react';

const BULBS = [
  { cx: 35, color: '#ef4444', glow: 'rgba(239,68,68,0.8)', delay: '0s' },
  { cx: 105, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', delay: '0.4s' },
  { cx: 175, color: '#10b981', glow: 'rgba(16,185,129,0.8)', delay: '0.8s' },
  { cx: 245, color: '#38bdf8', glow: 'rgba(56,189,248,0.8)', delay: '1.2s' },
  { cx: 315, color: '#ef4444', glow: 'rgba(239,68,68,0.8)', delay: '0.2s' },
  { cx: 385, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', delay: '0.6s' },
  { cx: 455, color: '#10b981', glow: 'rgba(16,185,129,0.8)', delay: '1.0s' },
  { cx: 525, color: '#f43f5e', glow: 'rgba(244,63,94,0.8)', delay: '1.4s' },
  { cx: 595, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', delay: '0.3s' },
  { cx: 665, color: '#10b981', glow: 'rgba(16,185,129,0.8)', delay: '0.7s' },
  { cx: 735, color: '#38bdf8', glow: 'rgba(56,189,248,0.8)', delay: '1.1s' },
  { cx: 805, color: '#ef4444', glow: 'rgba(239,68,68,0.8)', delay: '0.5s' },
  { cx: 875, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', delay: '0.9s' },
  { cx: 945, color: '#10b981', glow: 'rgba(16,185,129,0.8)', delay: '1.3s' },
  { cx: 1015, color: '#ef4444', glow: 'rgba(239,68,68,0.8)', delay: '0.1s' },
  { cx: 1085, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', delay: '0.5s' },
  { cx: 1155, color: '#38bdf8', glow: 'rgba(56,189,248,0.8)', delay: '0.9s' },
];

export function ChristmasLightsStrip() {
  return (
    <div
      aria-hidden="true"
      className="w-full h-3.5 overflow-hidden pointer-events-none shrink-0 relative bg-gradient-to-b from-red-950/20 to-transparent"
    >
      <svg
        viewBox="0 0 1200 18"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        <path
          d="M0,2 Q75,11 150,2 T300,2 T450,2 T600,2 T750,2 T900,2 T1050,2 T1200,2"
          fill="none"
          stroke="rgba(148, 163, 184, 0.35)"
          strokeWidth="1.2"
        />
        {BULBS.map((b, i) => (
          <g key={i}>
            <circle
              cx={b.cx}
              cy={8.5}
              r="5.2"
              fill={b.glow}
              opacity="0.28"
              className="xmas-bulb-twinkle"
              style={{ animationDelay: b.delay }}
            />
            <circle
              cx={b.cx}
              cy={8.5}
              r="2.4"
              fill={b.color}
              className="xmas-bulb-twinkle"
              style={{ animationDelay: b.delay }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function ChristmasSidebarCard({ uiLang = 'km' }) {
  return (
    <div className="mb-3 px-2.5 py-2 rounded-xl border border-amber-400/30 bg-gradient-to-br from-red-600/18 via-emerald-700/15 to-amber-500/15 relative overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-red-600 to-rose-700 text-amber-200 flex items-center justify-center shrink-0 shadow-sm border border-amber-300/35">
            <Trees className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-amber-200 truncate flex items-center gap-1">
              <span>Merry Christmas</span>
              <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
            </div>
            <div className="text-[10px] text-emerald-200/90 truncate">
              {uiLang === 'km' ? 'រីករាយបុណ្យណូអែល 2026' : 'Holiday Pro Edition'}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-center gap-0.5 shrink-0 opacity-85">
          <Snowflake className="w-3 h-3 text-sky-300" />
          <Gift className="w-3 h-3 text-red-400" />
        </div>
      </div>
    </div>
  );
}
