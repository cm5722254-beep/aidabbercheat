import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import {
  SlidersHorizontal,
  Wand2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { formatTime } from '../data/voices';

export default function DubSyncTimeline({
  segments,
  duration,
  onUpdateSegment,
  onAutoFixOverlaps,
  onSeek,
  onRebuildPreview,
  rebuilding = false,
  uiLang = 'km',
}) {
  const isKm = uiLang === 'km';
  const trackRef = useRef(null);
  const dragRef = useRef(null);
  const [zoom, setZoom] = useState(1.5);
  const [selectedId, setSelectedId] = useState(null);

  const totalDur = useMemo(() => {
    const maxEnd = segments.reduce((m, s) => Math.max(m, Number(s.end || 0)), 0);
    return Math.max(Number(duration || 0), maxEnd + 1, 10);
  }, [duration, segments]);

  // Detect any overlapping segment IDs
  const overlapIds = useMemo(() => {
    const sorted = [...segments].sort((a, b) => Number(a.start || 0) - Number(b.start || 0));
    const bad = new Set();
    for (let i = 1; i < sorted.length; i++) {
      if (Number(sorted[i].start || 0) < Number(sorted[i - 1].end || 0) - 0.01) {
        bad.add(sorted[i - 1].id);
        bad.add(sorted[i].id);
      }
    }
    return bad;
  }, [segments]);

  const handlePointerMove = useCallback(
    (e) => {
      const d = dragRef.current;
      const el = trackRef.current;
      if (!d || !el || totalDur <= 0) return;
      const rect = el.getBoundingClientRect();
      const dxSec = ((e.clientX - d.startX) / Math.max(1, rect.width)) * totalDur;

      if (d.edge === 'left') {
        const ns = Math.max(0, Math.min(d.origEnd - 0.15, Number((d.origStart + dxSec).toFixed(2))));
        onUpdateSegment(d.id, { start: ns });
      } else if (d.edge === 'right') {
        const ne = Math.min(totalDur, Math.max(d.origStart + 0.15, Number((d.origEnd + dxSec).toFixed(2))));
        onUpdateSegment(d.id, { end: ne });
      } else {
        const span = Math.max(0.15, d.origEnd - d.origStart);
        const ns = Math.max(0, Math.min(totalDur - span, Number((d.origStart + dxSec).toFixed(2))));
        onUpdateSegment(d.id, { start: ns, end: Number((ns + span).toFixed(2)) });
      }
    },
    [onUpdateSegment, totalDur]
  );

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [handlePointerMove, handlePointerUp]);

  if (!segments.length) return null;

  return (
    <div className="border-b border-zinc-800/70 bg-zinc-950/70 px-3.5 py-2.5 space-y-2 shrink-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-zinc-100 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
            {isKm ? 'Timeline តម្រូវមាត់ (ទាញឃ្លាឆ្វេង/ស្ដាំកុំឱ្យជាន់គ្នា)' : 'Voice Sync Timeline (Drag blocks to lip-sync)'}
          </span>
          {overlapIds.size > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-[10px] font-semibold text-rose-300">
              <AlertTriangle className="w-3 h-3" />
              {overlapIds.size} {isKm ? 'ឃ្លាជាន់គ្នា' : 'overlapping'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300">
              <CheckCircle2 className="w-3 h-3" />
              {isKm ? 'គ្មានឃ្លាជាន់គ្នា 100%' : 'Zero Overlaps'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={onAutoFixOverlaps}
            className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[10px] font-semibold text-amber-200 flex items-center gap-1 cursor-pointer"
          >
            <Wand2 className="w-3 h-3" />
            {isKm ? 'តម្រូវអូតូកុំឱ្យជាន់គ្នា' : 'Auto-Fix Overlaps'}
          </button>

          {onRebuildPreview && (
            <button
              onClick={onRebuildPreview}
              disabled={rebuilding}
              className="px-2.5 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-[10px] font-semibold text-indigo-200 flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              {rebuilding ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              {isKm ? 'ស្ដាប់ Preview ថ្មី' : 'Update Preview'}
            </button>
          )}

          <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg px-1.5 py-0.5">
            <button
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="text-[9px] font-mono text-indigo-300 w-7 text-center">{Math.round(zoom * 100)}%</span>
            <button
              onClick={() => setZoom((z) => Math.min(8, Number((z + 0.5).toFixed(1))))}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Zoomable Voice Track */}
      <div className="overflow-x-auto pb-1">
        <div
          ref={trackRef}
          style={{ width: `${zoom * 100}%`, minWidth: '100%' }}
          className="relative h-12 rounded-xl bg-zinc-900/90 border border-zinc-800/80 select-none overflow-hidden"
        >
          {/* Time ticks */}
          {Array.from({ length: Math.max(6, Math.round(8 * zoom)) + 1 }).map((_, idx, arr) => {
            const frac = idx / (arr.length - 1);
            return (
              <div
                key={idx}
                style={{ left: `${frac * 100}%` }}
                className="absolute top-0 bottom-0 border-l border-zinc-800/60 pointer-events-none"
              >
                <span className="text-[8px] font-mono text-zinc-500 pl-1">{formatTime(frac * totalDur)}</span>
              </div>
            );
          })}

          {/* Draggable Dialogue Segments */}
          {segments.map((seg) => {
            const st = Number(seg.start || 0);
            const en = Math.max(st + 0.15, Number(seg.end || st + 1));
            const leftPct = (st / totalDur) * 100;
            const widthPct = Math.max(1.2, ((en - st) / totalDur) * 100);
            const isBad = overlapIds.has(seg.id);
            const isFemale = seg.gender === 'female';
            const isSel = selectedId === seg.id;
            return (
              <div
                key={seg.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedId(seg.id);
                  onSeek?.(st);
                  dragRef.current = {
                    id: seg.id,
                    edge: 'move',
                    startX: e.clientX,
                    origStart: st,
                    origEnd: en,
                  };
                }}
                title={`#${seg.id} (${formatTime(st)} → ${formatTime(en)}): ${seg.translated || seg.text || ''}`}
                style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                className={`absolute top-4 bottom-1 rounded-md flex items-center justify-between text-[9px] cursor-grab active:cursor-grabbing ${
                  isBad
                    ? 'bg-rose-500/80 border border-rose-200 text-white z-20'
                    : isFemale
                    ? 'bg-pink-500/55 border border-pink-300/60 text-pink-50'
                    : 'bg-indigo-600/65 border border-indigo-300/60 text-indigo-50'
                } ${isSel ? 'ring-2 ring-white z-30' : ''}`}
              >
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedId(seg.id);
                    dragRef.current = { id: seg.id, edge: 'left', startX: e.clientX, origStart: st, origEnd: en };
                  }}
                  className="w-1.5 h-full bg-white/30 hover:bg-white rounded-l cursor-ew-resize shrink-0"
                />
                <span className="truncate px-1 flex-1 font-medium">
                  #{seg.id} {seg.translated || seg.text || ''}
                </span>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedId(seg.id);
                    dragRef.current = { id: seg.id, edge: 'right', startX: e.clientX, origStart: st, origEnd: en };
                  }}
                  className="w-1.5 h-full bg-white/30 hover:bg-white rounded-r cursor-ew-resize shrink-0"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
