import React, { useEffect, useRef } from 'react';

export default function ChristmasSnowOverlay({ enabled = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!enabled) return;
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

    const FLAKE_COUNT = 52;
    const flakes = Array.from({ length: FLAKE_COUNT }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.1 + Math.random() * 2.4,
      vy: 0.45 + Math.random() * 0.95,
      vx: (Math.random() - 0.5) * 0.35,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.008 + Math.random() * 0.015,
      alpha: 0.25 + Math.random() * 0.55,
      goldTint: i % 9 === 0,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const isLight = document.documentElement.classList.contains('light');
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += f.phaseSpeed;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.phase) * 0.35;

        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x > width + 8) f.x = -8;
        if (f.x < -8) f.x = width + 8;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        if (f.goldTint) {
          ctx.fillStyle = isLight
            ? `rgba(217, 119, 6, ${(f.alpha * 0.55).toFixed(2)})`
            : `rgba(253, 224, 71, ${(f.alpha * 0.72).toFixed(2)})`;
        } else {
          ctx.fillStyle = isLight
            ? `rgba(148, 163, 184, ${(f.alpha * 0.55).toFixed(2)})`
            : `rgba(241, 245, 249, ${f.alpha.toFixed(2)})`;
        }
        ctx.fill();
      }
      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[45]"
      style={{ width: '100vw', height: '100vh' }}
    />
  );
}
