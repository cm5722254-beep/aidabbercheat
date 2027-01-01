import React from 'react';

/**
 * Global Celestial Cloud Animation Layer (Day Sunlit Clouds <-> Night Moonlit Aurora Clouds)
 * Pure GPU-composited translate3d SVG parallax clouds — ultra-smooth & auto-pauses while rendering.
 */
export default function CelestialCloudLayer({ isDark = true, enabled = true, paused = false }) {
  if (!enabled) return null;

  const cloudFillTop = isDark ? 'rgba(199, 210, 254, 0.09)' : 'rgba(255, 255, 255, 0.72)';
  const cloudFillMid = isDark ? 'rgba(147, 197, 253, 0.07)' : 'rgba(240, 249, 255, 0.62)';
  const cloudFillLow = isDark ? 'rgba(167, 139, 250, 0.06)' : 'rgba(224, 242, 254, 0.55)';

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 pointer-events-none z-[1] overflow-hidden select-none ${
        paused ? 'cloud-anim-paused' : ''
      }`}
    >
      {/* Layer 1: High-Altitude Slow Drifting Clouds */}
      <div className="cloud-track cloud-track-slow absolute top-6 left-0 w-[200vw] h-40 flex">
        {[0, 1].map((copy) => (
          <svg
            key={copy}
            viewBox="0 0 1200 160"
            preserveAspectRatio="none"
            className="w-[100vw] h-full shrink-0"
          >
            <g fill={cloudFillTop}>
              <ellipse cx="140" cy="70" rx="110" ry="34" />
              <circle cx="100" cy="58" r="34" />
              <circle cx="155" cy="48" r="44" />
              <circle cx="205" cy="64" r="30" />

              <ellipse cx="560" cy="56" rx="135" ry="36" />
              <circle cx="500" cy="44" r="38" />
              <circle cx="570" cy="34" r="48" />
              <circle cx="635" cy="50" r="32" />

              <ellipse cx="980" cy="82" rx="120" ry="32" />
              <circle cx="930" cy="70" r="32" />
              <circle cx="990" cy="60" r="42" />
              <circle cx="1045" cy="74" r="28" />
            </g>
          </svg>
        ))}
      </div>

      {/* Layer 2: Mid-Sky Soft Volumetric Cloud Puffs */}
      <div className="cloud-track cloud-track-med absolute top-[34%] left-0 w-[200vw] h-44 flex">
        {[0, 1].map((copy) => (
          <svg
            key={copy}
            viewBox="0 0 1200 180"
            preserveAspectRatio="none"
            className="w-[100vw] h-full shrink-0"
          >
            <g fill={cloudFillMid}>
              <ellipse cx="260" cy="100" rx="140" ry="38" />
              <circle cx="200" cy="86" r="42" />
              <circle cx="275" cy="76" r="50" />
              <circle cx="340" cy="94" r="34" />

              <ellipse cx="820" cy="90" rx="150" ry="40" />
              <circle cx="755" cy="76" r="40" />
              <circle cx="830" cy="66" r="52" />
              <circle cx="900" cy="84" r="36" />
            </g>
          </svg>
        ))}
      </div>

      {/* Layer 3: Lower Horizon Dreamy Cloud Bank */}
      <div className="cloud-track cloud-track-fast absolute bottom-0 left-0 w-[200vw] h-36 flex">
        {[0, 1].map((copy) => (
          <svg
            key={copy}
            viewBox="0 0 1200 140"
            preserveAspectRatio="none"
            className="w-[100vw] h-full shrink-0"
          >
            <g fill={cloudFillLow}>
              <ellipse cx="180" cy="118" rx="190" ry="48" />
              <circle cx="120" cy="100" r="48" />
              <circle cx="215" cy="92" r="58" />
              <ellipse cx="620" cy="122" rx="220" ry="50" />
              <circle cx="560" cy="102" r="52" />
              <circle cx="660" cy="96" r="60" />
              <ellipse cx="1040" cy="118" rx="190" ry="46" />
              <circle cx="990" cy="98" r="46" />
              <circle cx="1080" cy="92" r="54" />
            </g>
          </svg>
        ))}
      </div>
    </div>
  );
}
