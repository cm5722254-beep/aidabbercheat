import React from 'react';

/**
 * Eclipse Day / Night Animated Toggle Switch
 * - Day (Light Mode): Bright sky blue pill, drifting clouds, warm golden Sun with radiant corona.
 * - Night (Dark Mode): Deep starry indigo sky, twinkling stars, Eclipse shadow sliding across to reveal a glowing crescent/cratered Moon.
 */
export default function EclipseThemeToggle({ isDark, onToggle, title }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={title || (isDark ? 'Switch to Day Light Mode' : 'Switch to Night Dark Mode')}
      title={title || (isDark ? 'ប្តូរទៅពេលថ្ងៃ (Light Mode)' : 'ប្តូរទៅពេលយប់ (Dark Mode)')}
      onClick={onToggle}
      className="relative inline-flex items-center h-7 w-[58px] rounded-full p-[3px] cursor-pointer overflow-hidden select-none shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
      style={{
        background: isDark
          ? 'linear-gradient(135deg, #0b1026 0%, #1a1f4b 55%, #2d2666 100%)'
          : 'linear-gradient(135deg, #0ea5e9 0%, #38bdf8 55%, #7dd3fc 100%)',
        boxShadow: isDark
          ? 'inset 0 2px 6px rgba(0,0,0,0.65), 0 0 12px rgba(99,102,241,0.32), 0 0 0 1px rgba(148,163,184,0.28)'
          : 'inset 0 2px 5px rgba(2,132,199,0.38), 0 0 12px rgba(251,191,36,0.35), 0 0 0 1px rgba(255,255,255,0.45)',
        transition: 'background 0.55s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.55s ease',
      }}
    >
      {/* Night Stars Layer (Left Side) */}
      <svg
        viewBox="0 0 58 28"
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          opacity: isDark ? 1 : 0,
          transform: isDark ? 'translateY(0)' : 'translateY(-8px)',
          transition: 'opacity 0.45s ease, transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <circle cx="10" cy="8" r="1.1" fill="#fef08a" opacity="0.95" />
        <circle cx="18" cy="14" r="0.85" fill="#e0f2fe" opacity="0.85" />
        <circle cx="12" cy="20" r="0.9" fill="#fde68a" opacity="0.8" />
        <circle cx="24" cy="7" r="1.25" fill="#ffffff" opacity="0.95" />
        <circle cx="26" cy="21" r="0.75" fill="#c7d2fe" opacity="0.8" />
        <path
          d="M17 6 L17.6 7.4 L19 8 L17.6 8.6 L17 10 L16.4 8.6 L15 8 L16.4 7.4 Z"
          fill="#fef9c3"
          opacity="0.95"
        />
      </svg>

      {/* Day Fluffy Clouds Layer (Right Side) */}
      <svg
        viewBox="0 0 58 28"
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          opacity: isDark ? 0 : 1,
          transform: isDark ? 'translateY(10px)' : 'translateY(0)',
          transition: 'opacity 0.45s ease, transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <g fill="#ffffff" opacity="0.92">
          <circle cx="38" cy="22" r="5" />
          <circle cx="44" cy="20" r="6" />
          <circle cx="51" cy="22" r="5" />
          <circle cx="32" cy="24" r="4" />
        </g>
        <g fill="#e0f2fe" opacity="0.55">
          <circle cx="40" cy="13" r="3" />
          <circle cx="45" cy="12" r="3.6" />
          <circle cx="50" cy="13" r="2.8" />
        </g>
      </svg>

      {/* Sliding Sun <-> Eclipse Moon Orb */}
      <span
        className="relative z-10 w-[22px] h-[22px] rounded-full overflow-hidden flex items-center justify-center"
        style={{
          transform: isDark ? 'translateX(30px) rotate(-18deg)' : 'translateX(0px) rotate(0deg)',
          background: isDark
            ? 'radial-gradient(circle at 35% 35%, #f8fafc 0%, #e2e8f0 62%, #94a3b8 100%)'
            : 'radial-gradient(circle at 35% 35%, #fef9c3 0%, #fde047 50%, #f59e0b 100%)',
          boxShadow: isDark
            ? '0 0 10px 2px rgba(226,232,240,0.55), inset -2px -2px 4px rgba(100,116,139,0.5)'
            : '0 0 12px 3px rgba(253,224,71,0.75), 0 0 4px 1px rgba(245,158,11,0.6)',
          transition:
            'transform 0.52s cubic-bezier(0.34, 1.4, 0.64, 1), background 0.45s ease, box-shadow 0.45s ease',
        }}
      >
        {/* Eclipse Shadow Disc (slides cleanly in to carve the crescent Moon silhouette!) */}
        <span
          className="absolute rounded-full pointer-events-none"
          style={{
            width: '18px',
            height: '18px',
            top: '-3px',
            right: '-4px',
            background: '#161b42',
            transform: isDark ? 'translate(0px, 0px) scale(1)' : 'translate(18px, -18px) scale(0.4)',
            opacity: isDark ? 0.92 : 0,
            transition: 'transform 0.52s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease',
          }}
        />
        {/* Subtle Moon Craters (visible in Night Mode) */}
        <span
          className="absolute rounded-full pointer-events-none"
          style={{
            width: '4px',
            height: '4px',
            bottom: '4px',
            left: '5px',
            background: 'rgba(100, 116, 139, 0.38)',
            opacity: isDark ? 1 : 0,
            transition: 'opacity 0.35s ease 0.15s',
          }}
        />
        <span
          className="absolute rounded-full pointer-events-none"
          style={{
            width: '2.5px',
            height: '2.5px',
            bottom: '9px',
            left: '3.5px',
            background: 'rgba(100, 116, 139, 0.32)',
            opacity: isDark ? 1 : 0,
            transition: 'opacity 0.35s ease 0.18s',
          }}
        />
      </span>
    </button>
  );
}
