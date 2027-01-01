import React, { useMemo } from 'react';
import {
  Zap,
  RefreshCw,
  Plus,
  Sun,
  Play,
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { playSfx } from '../lib/sfx';

function maskNodeIdentity(entry) {
  const email = (entry.email || '').trim();
  if (email && email.includes('@')) {
    const [local, domain] = email.split('@');
    const prefix = local.slice(0, 3);
    const domPrefix = domain.split('.')[0].slice(0, 3);
    return `${prefix}***@${domPrefix}***`;
  }
  const label = (entry.label || '').trim();
  if (label) {
    return label.length > 15 ? `${label.slice(0, 13)}...` : label;
  }
  const k = (entry.key || '').trim();
  if (k.length >= 10) return `${k.slice(0, 5)}***${k.slice(-3)}`;
  return 'api-node';
}

function formatErrorShort(err) {
  const s = String(err || '').trim();
  if (!s) return 'Invalid key';
  const m = s.match(/\b(400|401|403|404|429|500|503)\b/);
  if (m) return `[${m[1]}]: HTTP ${m[1]}`;
  return s.length > 22 ? `${s.slice(0, 20)}...` : s;
}

export default function OrbitalPoolVisualizer({
  geminiKeys = [],
  routingStrategy = 'round_robin',
  onChangeStrategy,
  inFlightMap = {},
  onSendTest,
  onVerifyAll,
  onTestNode,
  onFocusAddKey,
  testingAll = false,
  testProgress = { done: 0, total: 0 },
  streamLog = null,
  sessionStats = { served: 0, failed: 0 },
  hasSharedPoolKey = false,
}) {
  const inFlightIds = Object.keys(inFlightMap).filter((id) => inFlightMap[id] > 0);
  const inFlightTotal = inFlightIds.reduce((sum, id) => sum + Number(inFlightMap[id] || 0), 0);

  // Show up to 14 nodes on the orbital stage (prioritizing active/working/enabled keys)
  const visibleNodes = useMemo(() => {
    const sorted = [...geminiKeys].sort((a, b) => {
      const aWork = inFlightMap[a.id] ? 2 : a.enabled ? 1 : 0;
      const bWork = inFlightMap[b.id] ? 2 : b.enabled ? 1 : 0;
      return bWork - aWork;
    });
    return sorted.slice(0, 14);
  }, [geminiKeys, inFlightMap]);

  const counts = useMemo(() => {
    let ready = 0;
    let failed = 0;
    let cooldown = 0;
    let totalServed = 0;
    for (const k of geminiKeys) {
      totalServed += Number(k.requests || 0);
      const hasKey = !!(k.key || '').trim();
      const eff = !k.enabled
        ? 'disabled'
        : !hasKey
          ? hasSharedPoolKey
            ? 'active'
            : 'untested'
          : k.status || 'untested';
      if (eff === 'active') ready++;
      else if (eff === 'cooldown') cooldown++;
      else if (eff === 'invalid') failed++;
    }
    return {
      ready,
      inPool: geminiKeys.length,
      cooldown,
      failed: Math.max(failed, Number(sessionStats.failed || 0)),
      served: Math.max(totalServed, Number(sessionStats.served || 0)),
    };
  }, [geminiKeys, hasSharedPoolKey, sessionStats]);

  // SVG coordinate system: 920 x 440, Center at (460, 220)
  const W = 920;
  const H = 440;
  const CX = W / 2;
  const CY = H / 2;
  const RX = 320;
  const RY = 162;

  const nodeLayouts = useMemo(() => {
    const n = visibleNodes.length;
    if (n === 0) return [];
    return visibleNodes.map((entry, idx) => {
      // Distribute cleanly around ellipse starting from top-left (-115 deg)
      const angle = (idx / n) * Math.PI * 2 - Math.PI * 0.62;
      const x = CX + Math.cos(angle) * RX;
      const y = CY + Math.sin(angle) * RY;

      // Spiral swirl control point (perpendicular twist for iconic curved orbital beam)
      const midX = (CX + x) / 2;
      const midY = (CY + y) / 2;
      const dx = x - CX;
      const dy = y - CY;
      const len = Math.hypot(dx, dy) || 1;
      const swirl = 58;
      const ctrlX = midX + (-dy / len) * swirl;
      const ctrlY = midY + (dx / len) * swirl;

      const hasKey = !!(entry.key || '').trim();
      const inFlightCount = Number(inFlightMap[entry.id] || 0);
      let visualState = 'untested';
      if (inFlightCount > 0) visualState = 'working';
      else if (!entry.enabled) visualState = 'disabled';
      else if (!hasKey) visualState = hasSharedPoolKey ? 'active' : 'untested';
      else if (entry.status === 'active') visualState = 'active';
      else if (entry.status === 'cooldown') visualState = 'cooldown';
      else if (entry.status === 'invalid') visualState = 'invalid';

      return {
        entry,
        x,
        y,
        xPct: (x / W) * 100,
        yPct: (y / H) * 100,
        pathD: `M ${CX} ${CY} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`,
        visualState,
        inFlightCount,
      };
    });
  }, [visibleNodes, inFlightMap, hasSharedPoolKey]);

  const strategies = [
    { id: 'round_robin', label: 'Round robin' },
    { id: 'least_used', label: 'Least used' },
    { id: 'random', label: 'Random' },
  ];

  const healthPct = counts.inPool > 0 ? Math.round((counts.ready / counts.inPool) * 100) : 0;
  const failPct = counts.inPool > 0 ? Math.min(100 - healthPct, Math.round((counts.failed / Math.max(counts.inPool, counts.served + counts.failed, 1)) * 100)) : 0;

  return (
    <div className="orbital-pool-shell relative rounded-2xl border border-zinc-800/90 bg-[#0b0d13] overflow-hidden shadow-2xl shadow-black/40 shrink-0">
      {/* Top Control Header */}
      <div className="px-4 pt-3.5 pb-3 border-b border-zinc-800/80 flex flex-col gap-2.5 bg-gradient-to-b from-zinc-900/75 to-transparent">
        {/* Row 1: Brand + Live Endpoint + Working Pill */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-sm font-bold tracking-tight text-zinc-100 flex items-center gap-1.5">
              Gemini Pool <span className="text-amber-400">PRO</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900/90 border border-zinc-700/70 text-[11px] font-mono text-zinc-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              generativelanguage.googleapis.com
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                inFlightTotal > 0
                  ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  inFlightTotal > 0 ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'
                }`}
              />
              {inFlightTotal > 0 ? `Working · ${inFlightTotal}` : `Ready · ${counts.ready}`}
            </span>
          </div>

          <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Official Gemini HTTPS Router (100% Real)
          </div>
        </div>

        {/* Row 2: Routing Strategy + Action Buttons */}
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Strategy Segmented Pill */}
            <div className="inline-flex items-center p-0.5 rounded-full bg-zinc-950/90 border border-zinc-800">
              {strategies.map((s) => {
                const active = routingStrategy === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      playSfx?.('click');
                      onChangeStrategy?.(s.id);
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-zinc-950 shadow-sm shadow-amber-500/40'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>

            {/* Send a Real Test Button */}
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                onSendTest?.();
              }}
              disabled={counts.inPool === 0}
              className="px-3.5 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-sky-500/50 disabled:opacity-40 text-[11px] font-semibold text-zinc-100 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Zap className={`w-3.5 h-3.5 ${inFlightTotal > 0 ? 'text-sky-400 animate-pulse' : 'text-amber-400'}`} />
              Send a test
            </button>

            {/* Verify All Button */}
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                onVerifyAll?.();
              }}
              disabled={testingAll || counts.inPool === 0}
              className="px-3.5 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-emerald-500/50 disabled:opacity-40 text-[11px] font-semibold text-zinc-100 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${testingAll ? 'animate-spin' : ''}`} />
              {testingAll ? `Verifying ${testProgress.done}/${testProgress.total}` : 'Verify all'}
            </button>

            {/* + Add Account / Key Button */}
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                onFocusAddKey?.();
              }}
              className="px-3.5 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-[11px] font-bold text-zinc-950 flex items-center gap-1 shadow-md shadow-amber-500/25 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              Add key
            </button>
          </div>

          {geminiKeys.length > 14 && (
            <span className="text-[10px] text-zinc-500">
              Showing 14 of {geminiKeys.length} nodes in orbit (all {geminiKeys.length} active in router)
            </span>
          )}
        </div>
      </div>

      {/* Main Orbital Stage */}
      <div className="relative w-full h-[380px] sm:h-[420px] select-none overflow-hidden bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.10)_0%,rgba(11,13,19,0.96)_62%)]">
        {/* SVG Orbital Rings & Curved Swirl Energy Beams */}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <radialGradient id="orbitalCoreGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.55" />
              <stop offset="45%" stopColor="#d97706" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0b0d13" stopOpacity="0" />
            </radialGradient>
            <filter id="beamGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Concentric Radar Rings */}
          <ellipse cx={CX} cy={CY} rx={115} ry={75} fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
          <ellipse cx={CX} cy={CY} rx={215} ry={125} fill="none" stroke="rgba(148,163,184,0.07)" strokeWidth="1" />
          <ellipse cx={CX} cy={CY} rx={320} ry={162} fill="none" stroke="rgba(148,163,184,0.06)" strokeWidth="1" strokeDasharray="4 6" />

          {/* Ambient Core Halo */}
          <circle cx={CX} cy={CY} r={inFlightTotal > 0 ? 115 : 92} fill="url(#orbitalCoreGlow)" className="transition-all duration-500" />

          {/* Curved Energy Beams from Core to Every Node */}
          {nodeLayouts.map((node) => {
            const isWorking = node.visualState === 'working';
            const isActive = node.visualState === 'active';
            const isCooldown = node.visualState === 'cooldown';
            const isInvalid = node.visualState === 'invalid';

            const strokeColor = isWorking
              ? '#38bdf8'
              : isActive
                ? '#10b981'
                : isCooldown
                  ? '#f59e0b'
                  : isInvalid
                    ? '#f59e0b'
                    : '#475569';

            const strokeOpacity = isWorking
              ? 0.95
              : isActive
                ? 0.35
                : isCooldown
                  ? 0.65
                  : isInvalid
                    ? 0.55
                    : 0.22;

            return (
              <g key={`beam_${node.entry.id}`}>
                <path
                  d={node.pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={isWorking ? 2.6 : isCooldown || isInvalid ? 1.8 : 1.3}
                  strokeDasharray={isWorking ? '7 6' : '5 7'}
                  filter={isWorking ? 'url(#beamGlow)' : undefined}
                  className={
                    isWorking
                      ? 'orbital-beam-active'
                      : isActive || isCooldown
                        ? 'orbital-beam-idle'
                        : ''
                  }
                />
                {isWorking && (
                  <circle r="4" fill="#7dd3fc" filter="url(#beamGlow)">
                    <animateMotion dur="0.95s" repeatCount="indefinite" path={node.pathD} />
                  </circle>
                )}
              </g>
            );
          })}
        </svg>

        {/* Central Core Orb */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none z-10"
        >
          <div
            className={`relative w-16 h-16 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
              inFlightTotal > 0
                ? 'bg-zinc-950/95 border-amber-400 shadow-[0_0_38px_rgba(245,158,11,0.65)] scale-105'
                : 'bg-zinc-950/95 border-amber-500/70 shadow-[0_0_26px_rgba(245,158,11,0.35)]'
            }`}
          >
            <div className={`absolute -inset-2 rounded-full border border-amber-400/30 ${inFlightTotal > 0 ? 'orbital-core-ring' : ''}`} />
            <Sun className={`w-6 h-6 text-amber-400 ${inFlightTotal > 0 ? 'animate-spin' : ''}`} style={{ animationDuration: '4s' }} />
          </div>
          <div className="mt-1.5 text-xs font-bold text-zinc-100 tracking-wide drop-shadow">Core</div>
          <div
            className={`text-[10px] font-medium ${
              inFlightTotal > 0 ? 'text-sky-400' : 'text-zinc-400'
            }`}
          >
            {inFlightTotal > 0
              ? `Routing ${inFlightTotal} request${inFlightTotal > 1 ? 's' : ''}`
              : `${counts.ready} ready · ${routingStrategy.replace('_', ' ')}`}
          </div>
        </div>

        {/* Empty Pool Prompt */}
        {visibleNodes.length === 0 && (
          <div className="absolute inset-x-0 bottom-14 flex justify-center z-20">
            <button
              type="button"
              onClick={() => onFocusAddKey?.()}
              className="px-4 py-2 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-200 flex items-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              Add your first official Gemini API key to activate the Orbital Router
            </button>
          </div>
        )}

        {/* Positioned Radial Account / Key Nodes */}
        {nodeLayouts.map(({ entry, xPct, yPct, visualState, inFlightCount }) => {
          const isWorking = visualState === 'working';
          const isActive = visualState === 'active';
          const isCooldown = visualState === 'cooldown';
          const isInvalid = visualState === 'invalid';

          const borderCls = isWorking
            ? 'border-sky-400/90 bg-[#0d1929]/95 shadow-[0_0_22px_rgba(56,189,248,0.45)] ring-1 ring-sky-400/40'
            : isActive
              ? 'border-zinc-700/80 hover:border-emerald-400/60 bg-[#12151f]/92'
              : isCooldown
                ? 'border-amber-500/45 bg-[#19150d]/92'
                : isInvalid
                  ? 'border-rose-500/45 bg-[#1a1114]/92'
                  : 'border-zinc-800 bg-[#11131a]/88 opacity-80';

          const dotCls = isWorking
            ? 'bg-sky-400 animate-pulse'
            : isActive
              ? 'bg-emerald-400'
              : isCooldown
                ? 'bg-amber-400'
                : isInvalid
                  ? 'bg-rose-500'
                  : 'bg-zinc-500';

          const statusText = isWorking
            ? `Working · ${inFlightCount} req`
            : isActive
              ? 'Ready'
              : isCooldown
                ? 'Rate limited'
                : isInvalid
                  ? formatErrorShort(entry.lastError)
                  : entry.enabled
                    ? 'Untested'
                    : 'Paused';

          const statusColor = isWorking
            ? 'text-sky-300'
            : isActive
              ? 'text-emerald-400'
              : isCooldown
                ? 'text-amber-400'
                : isInvalid
                  ? 'text-rose-400'
                  : 'text-zinc-500';

          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                playSfx?.('click');
                onTestNode?.(entry);
              }}
              title={`Click to send a live HTTPS test to ${entry.label || entry.email || 'this key'}`}
              style={{
                left: `${xPct}%`,
                top: `${yPct}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full border backdrop-blur-md transition-all duration-200 hover:scale-105 hover:z-30 cursor-pointer max-w-[215px] ${borderCls}`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${dotCls}`} />
              <div className="text-left min-w-0">
                <div className="text-[11px] font-bold text-zinc-100 leading-tight truncate max-w-[110px]">
                  {maskNodeIdentity(entry)}
                </div>
                <div className={`text-[9.5px] font-medium leading-tight truncate max-w-[115px] ${statusColor}`}>
                  {statusText}
                </div>
              </div>

              <span className="px-1.5 py-0.5 rounded bg-zinc-800/90 border border-zinc-700/70 text-[9px] font-bold text-zinc-300 uppercase shrink-0">
                API
              </span>

              {isWorking && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-sky-500/25 border border-sky-400/50 text-[9px] font-bold text-sky-200 shrink-0">
                  <Play className="w-2.5 h-2.5 fill-current" />
                  {inFlightCount}
                </span>
              )}

              <span className="text-[11px] font-bold font-mono text-zinc-200 tabular-nums shrink-0 pl-0.5">
                {Number(entry.requests || 0)}
              </span>
            </button>
          );
        })}

        {/* Live Response Stream Pill (Bottom-Left inside stage) */}
        <div className="absolute left-3.5 bottom-3 z-20 max-w-[92%]">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950/90 border border-zinc-800/90 backdrop-blur-md shadow-lg text-[11px]">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-semibold border ${
                streamLog?.state === 'streaming'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : streamLog?.state === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : streamLog?.state === 'error'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  streamLog?.state === 'streaming'
                    ? 'bg-amber-400 animate-ping'
                    : streamLog?.state === 'ok'
                      ? 'bg-emerald-400'
                      : streamLog?.state === 'error'
                        ? 'bg-rose-400'
                        : 'bg-zinc-500'
                }`}
              />
              {streamLog?.state === 'streaming'
                ? 'Streaming'
                : streamLog?.state === 'ok'
                  ? 'Answered'
                  : streamLog?.state === 'error'
                    ? 'Error'
                    : 'Standby'}
            </span>
            {streamLog?.seq > 0 && (
              <span className="w-5 h-5 rounded-full bg-zinc-800 border border-zinc-700 text-[10px] font-mono font-bold text-amber-300 flex items-center justify-center shrink-0">
                {streamLog.seq}
              </span>
            )}
            <span className="text-zinc-300 font-mono truncate">
              {streamLog?.text || 'Click "Send a test" to route a real HTTPS request to Gemini API.'}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Live Telemetry Footer */}
      <div className="px-4 py-2.5 border-t border-zinc-800/80 bg-zinc-950/90 flex items-center justify-between gap-4 flex-wrap text-xs">
        <div className="flex items-center gap-4 flex-wrap font-mono">
          <span className="flex items-center gap-1.5">
            <strong className="text-emerald-400">{counts.ready}</strong>
            <span className="text-zinc-400 text-[11px]">ready</span>
          </span>
          <span className="flex items-center gap-1.5">
            <strong className="text-zinc-100">{counts.inPool}</strong>
            <span className="text-zinc-400 text-[11px]">in the pool</span>
          </span>
          <span className="flex items-center gap-1.5">
            <strong className={inFlightTotal > 0 ? 'text-sky-400' : 'text-zinc-300'}>{inFlightTotal}</strong>
            <span className="text-zinc-400 text-[11px]">in flight</span>
          </span>
          <span className="flex items-center gap-1.5">
            <strong className="text-zinc-100">{counts.served}</strong>
            <span className="text-zinc-400 text-[11px]">served</span>
          </span>
          <span className="flex items-center gap-1.5">
            <strong className="text-rose-400">{counts.failed}</strong>
            <span className="text-zinc-400 text-[11px]">failed</span>
          </span>
        </div>

        {/* Proportional Health Bar */}
        <div className="flex items-center gap-2">
          <div className="w-32 h-2 rounded-full bg-zinc-800 overflow-hidden flex">
            <div
              className="h-full bg-emerald-400 transition-all duration-500"
              style={{ width: `${healthPct}%` }}
            />
            <div
              className="h-full bg-amber-400 transition-all duration-500"
              style={{ width: `${failPct}%` }}
            />
          </div>
          <span className="text-[10px] font-mono text-zinc-400">{healthPct}%</span>
        </div>
      </div>
    </div>
  );
}
