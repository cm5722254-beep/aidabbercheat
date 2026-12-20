import React, { useState, useRef, useMemo } from 'react';
import {
  FolderInput,
  FolderOutput,
  Play,
  Pause,
  Square,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  ShieldCheck,
  Search,
  FolderOpen,
  SkipForward,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { TARGET_LANGUAGES, VOICE_CATALOG, formatBytes } from '../data/voices';

const PAGE_SIZE = 100;

export default function BatchView({
  settings,
  onChangeSettings,
  bgmVolume,
  dubVolume,
  burnSubtitles,
  exportSrt,
  progress,
  onAddLog,
  onExportAdded,
}) {
  const [inputDir, setInputDir] = useState('');
  const [outputDir, setOutputDir] = useState('');
  const [recursive, setRecursive] = useState(true);
  const [autoResume, setAutoResume] = useState(true);
  const [cleanupTemp, setCleanupTemp] = useState(true);

  const [items, setItems] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [running, setRunning] = useState(false);
  const [pauseRequested, setPauseRequested] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [avgSecPerEp, setAvgSecPerEp] = useState(0);

  const stopRef = useRef(false);
  const pauseRef = useRef(false);

  const scan = async (inDir, outDir, rec, lang) => {
    if (!inDir || !window.studioAPI) return;
    setScanning(true);
    try {
      const resolvedOut = outDir || `${inDir}_Dubbed_${lang}`;
      if (!outDir) setOutputDir(resolvedOut);
      const scanned = await window.studioAPI.scanFolder({
        inputDir: inDir,
        outputDir: resolvedOut,
        recursive: rec,
        targetLang: lang,
      });
      setItems(
        scanned.map((f) => ({
          ...f,
          status: f.alreadyDone && autoResume ? 'skipped' : 'pending',
          segmentsCount: 0,
          elapsedSec: 0,
          error: '',
        }))
      );
      setPage(1);
      onAddLog(`Batch scan complete: ${scanned.length} video(s) found in ${inDir}`);
    } finally {
      setScanning(false);
    }
  };

  const handlePickInput = async () => {
    const dir = await window.studioAPI?.openFolder('Select Input Folder (Episodes)');
    if (!dir) return;
    setInputDir(dir);
    const defaultOut = `${dir}_Dubbed_${settings.targetLang}`;
    setOutputDir(defaultOut);
    await scan(dir, defaultOut, recursive, settings.targetLang);
  };

  const handlePickOutput = async () => {
    const dir = await window.studioAPI?.openFolder('Select Output Folder');
    if (!dir) return;
    setOutputDir(dir);
    if (inputDir) {
      await scan(inputDir, dir, recursive, settings.targetLang);
    }
  };

  const runQueue = async (retryFailedOnly = false) => {
    if (!items.length || running || !window.studioAPI) return;
    stopRef.current = false;
    pauseRef.current = false;
    setPauseRequested(false);
    setRunning(true);

    // Prepare snapshot of items to process
    let working = items.map((it) => {
      if (retryFailedOnly) {
        return it.status === 'failed' ? { ...it, status: 'pending', error: '' } : it;
      }
      if (autoResume && it.alreadyDone) {
        return { ...it, status: 'skipped' };
      }
      if (it.status === 'done' || it.status === 'skipped') return it;
      return { ...it, status: 'pending', error: '' };
    });
    setItems(working);

    let completedDurSum = 0;
    let completedCount = 0;

    for (let i = 0; i < working.length; i++) {
      if (stopRef.current || pauseRef.current) break;
      const item = working[i];
      if (item.status !== 'pending') continue;

      setActiveIdx(i);
      working = working.map((x, idx) => (idx === i ? { ...x, status: 'running', error: '' } : x));
      setItems(working);
      onAddLog(`[Batch ${item.index}/${working.length}] Starting: ${item.relPath}`);

      try {
        const workDir = await window.studioAPI.createWorkDir(`batch_ep_${item.index}_${Date.now()}`);
        const res = await window.studioAPI.runEngine('dub_episode', {
          inputPath: item.inputPath,
          outputPath: item.outputPath,
          workDir,
          cleanupTemp,
          separateMode: settings.separateMode,
          whisperModel: settings.whisperModel,
          translationProvider: settings.translationProvider,
          targetLang: settings.targetLang,
          dialogueStyle: settings.dialogueStyle || 'drama',
          expressiveActing: settings.expressiveActing !== false,
          defaultVoice: settings.defaultVoice,
          autoSync: settings.autoSync,
          maxSpeed: settings.maxSpeed,
          geminiApiKey: settings.geminiApiKey,
          geminiApiKeys: settings.geminiKeys || [],
          geminiModel: settings.geminiModel,
          ollamaUrl: settings.ollamaUrl,
          ollamaModel: settings.ollamaModel,
          bgmVolume,
          dubVolume,
          burnSubtitles,
          exportSrt,
          subtitleStyle: settings.subtitleStyle,
          videoEffects: settings.videoEffects,
          branding: settings.branding,
        });

        completedDurSum += Number(res.elapsedSec || 0);
        completedCount += 1;
        setAvgSecPerEp(completedDurSum / completedCount);

        working = working.map((x, idx) =>
          idx === i
            ? {
                ...x,
                status: 'done',
                alreadyDone: true,
                segmentsCount: res.segmentsCount || 0,
                elapsedSec: res.elapsedSec || 0,
                error: '',
              }
            : x
        );
        setItems(working);
        onExportAdded?.({
          name: item.outputPath.split(/[\\/]/).pop(),
          outputPath: res.outputPath,
          srtPath: res.srtPath,
          timestamp: new Date().toLocaleTimeString(),
        });
        onAddLog(`[Batch ${item.index}/${working.length}] Done (${res.segmentsCount} lines, ${res.elapsedSec}s)`);
      } catch (err) {
        if (stopRef.current) {
          working = working.map((x, idx) => (idx === i ? { ...x, status: 'pending', error: 'Cancelled' } : x));
          setItems(working);
          break;
        }
        working = working.map((x, idx) =>
          idx === i ? { ...x, status: 'failed', error: err.message || 'Unknown error' } : x
        );
        setItems(working);
        onAddLog(`[Batch ${item.index}/${working.length}] FAILED: ${err.message}`);
      }
    }

    setActiveIdx(-1);
    setRunning(false);
    setPauseRequested(false);
  };

  const handlePauseAfterCurrent = () => {
    pauseRef.current = true;
    setPauseRequested(true);
    onAddLog('Batch will pause automatically after the current episode finishes.');
  };

  const handleStopNow = async () => {
    stopRef.current = true;
    await window.studioAPI?.cancelEngine();
    onAddLog('Batch stopped immediately.');
  };

  const stats = useMemo(() => {
    let done = 0, skipped = 0, failed = 0, pending = 0, runningCnt = 0;
    for (const it of items) {
      if (it.status === 'done') done++;
      else if (it.status === 'skipped') skipped++;
      else if (it.status === 'failed') failed++;
      else if (it.status === 'running') runningCnt++;
      else pending++;
    }
    const finished = done + skipped;
    const pct = items.length ? Math.round((finished / items.length) * 1000) / 10 : 0;
    return { total: items.length, done, skipped, failed, pending, runningCnt, finished, pct };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const okStatus = filterStatus === 'all' || it.status === filterStatus;
      const okSearch = !q || it.relPath.toLowerCase().includes(q);
      return okStatus && okSearch;
    });
  }, [items, filterStatus, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const etaText = useMemo(() => {
    if (!avgSecPerEp || stats.pending + stats.runningCnt === 0) return '—';
    const sec = Math.round(avgSecPerEp * (stats.pending + stats.runningCnt));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return `~${h}h ${m}m`;
    return `~${Math.max(1, m)}m`;
  }, [avgSecPerEp, stats.pending, stats.runningCnt]);

  const activeItem = activeIdx >= 0 ? items[activeIdx] : null;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-5 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-zinc-100 tracking-tight">Batch Folder Dubbing</h1>
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
              <ShieldCheck className="w-3 h-3" /> Zero-Drop 4× Retry &amp; Verification
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Process 1,000–2,000+ episodes automatically in natural episode order with Auto-Resume &amp; Auto-Cleanup
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!running ? (
            <>
              {stats.failed > 0 && (
                <button
                  onClick={() => runQueue(true)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-medium text-amber-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Retry Failed ({stats.failed})
                </button>
              )}
              <button
                onClick={() => runQueue(false)}
                disabled={items.length === 0 || stats.pending === 0}
                className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm shadow-indigo-500/20 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Start Batch ({stats.pending})
              </button>
            </>
          ) : (
            <>
              <button
                onClick={handlePauseAfterCurrent}
                disabled={pauseRequested}
                className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-medium text-amber-300 flex items-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                {pauseRequested ? 'Pausing after current...' : 'Pause After Current'}
              </button>
              <button
                onClick={handleStopNow}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" /> Stop Now
              </button>
            </>
          )}
        </div>
      </div>

      {/* Folder Pickers & Batch Options */}
      <div className="grid grid-cols-12 gap-3 shrink-0">
        <div className="col-span-7 bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              onClick={handlePickInput}
              disabled={running}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-100 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5 text-indigo-400" /> Input Folder
            </button>
            <div className="flex-1 bg-zinc-950/70 border border-zinc-800/70 rounded-lg px-3 py-1.5 text-xs text-zinc-300 truncate">
              {inputDir || <span className="text-zinc-600">Select folder containing drama episodes...</span>}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePickOutput}
              disabled={running}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-100 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <FolderOutput className="w-3.5 h-3.5 text-emerald-400" /> Output Folder
            </button>
            <div className="flex-1 bg-zinc-950/70 border border-zinc-800/70 rounded-lg px-3 py-1.5 text-xs text-zinc-300 truncate">
              {outputDir || <span className="text-zinc-600">Auto-created next to input folder</span>}
            </div>
            {outputDir && (
              <button
                onClick={() => window.studioAPI?.openPath(outputDir)}
                title="Open output folder"
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-5 pt-0.5 text-[11px] text-zinc-300 flex-wrap">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={recursive}
                disabled={running}
                onChange={(e) => {
                  setRecursive(e.target.checked);
                  if (inputDir) scan(inputDir, outputDir, e.target.checked, settings.targetLang);
                }}
                className="accent-indigo-500"
              />
              Include Subfolders
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoResume}
                disabled={running}
                onChange={(e) => setAutoResume(e.target.checked)}
                className="accent-indigo-500"
              />
              Auto-Resume (Skip Completed)
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupTemp}
                disabled={running}
                onChange={(e) => setCleanupTemp(e.target.checked)}
                className="accent-indigo-500"
              />
              Auto-Clean Temp (Saves Disk)
            </label>
          </div>
        </div>

        {/* Right: Quick Lang/Voice + Progress Summary */}
        <div className="col-span-5 bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-3.5 flex flex-col justify-between gap-2.5">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={settings.targetLang}
              disabled={running}
              onChange={(e) => {
                const langObj = TARGET_LANGUAGES.find((l) => l.code === e.target.value);
                const next = {
                  ...settings,
                  targetLang: e.target.value,
                  defaultVoice: langObj?.defaultVoice || settings.defaultVoice,
                };
                onChangeSettings(next);
                if (inputDir) scan(inputDir, outputDir, recursive, e.target.value);
              }}
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
            >
              {TARGET_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>

            <select
              value={settings.defaultVoice}
              disabled={running}
              onChange={(e) => onChangeSettings({ ...settings, defaultVoice: e.target.value })}
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
            >
              {VOICE_CATALOG.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>

          {/* Overall Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">
                Overall: {stats.finished} / {stats.total} ({stats.pct}%)
              </span>
              <span className="text-zinc-500">ETA: {etaText}</span>
            </div>
            <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] text-zinc-400">
              <span className="text-emerald-400">Done: {stats.done}</span>
              <span className="text-sky-400">Skipped: {stats.skipped}</span>
              <span className="text-zinc-400">Pending: {stats.pending}</span>
              <span className="text-rose-400">Failed: {stats.failed}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Live Active Episode Banner */}
      {activeItem && (
        <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl px-4 py-2.5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-indigo-200 truncate">
                Episode #{activeItem.index}: {activeItem.relPath}
              </div>
              <div className="text-[11px] text-indigo-300/80 truncate">{progress.message}</div>
            </div>
          </div>
          <div className="w-44 h-1.5 bg-zinc-900 rounded-full overflow-hidden shrink-0">
            <div
              className="h-full bg-indigo-400 transition-all duration-300"
              style={{ width: `${progress.percent || 0}%` }}
            />
          </div>
        </div>
      )}

      {/* Episode Queue Table */}
      <div className="flex-1 min-h-0 rounded-xl border border-zinc-800/80 bg-zinc-900/30 flex flex-col overflow-hidden">
        <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/70 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px]">
            {[
              { id: 'all', label: `All (${stats.total})` },
              { id: 'pending', label: `Pending (${stats.pending})` },
              { id: 'done', label: `Done (${stats.done})` },
              { id: 'skipped', label: `Skipped (${stats.skipped})` },
              { id: 'failed', label: `Failed (${stats.failed})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setFilterStatus(tab.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  filterStatus === tab.id
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                    : 'text-zinc-400 hover:bg-zinc-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter episodes..."
                className="bg-zinc-950 border border-zinc-800 rounded-md pl-7 pr-2.5 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 w-44"
              />
            </div>

            {items.length > 0 && !running && (
              <button
                onClick={() => setItems([])}
                title="Clear queue"
                className="p-1.5 rounded-md hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {scanning ? (
            <div className="h-full flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" /> Scanning folder...
            </div>
          ) : pageItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 text-zinc-500">
              <FolderInput className="w-8 h-8 text-zinc-700 mb-2" />
              <div className="text-xs font-medium text-zinc-400">
                {items.length === 0 ? 'No folder selected yet' : 'No episodes match this filter'}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Click <strong className="text-zinc-300">Input Folder</strong> to load 1 to 2,000+ episodes automatically.
              </div>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-zinc-950/95 backdrop-blur border-b border-zinc-800/80 text-[10px] uppercase tracking-wider text-zinc-500 z-10">
                <tr>
                  <th className="py-2 pl-3 pr-2 w-14">#</th>
                  <th className="py-2 px-2">Episode File</th>
                  <th className="py-2 px-2 w-24">Size</th>
                  <th className="py-2 px-2 w-32">Status</th>
                  <th className="py-2 px-2 w-36">Details</th>
                  <th className="py-2 pl-2 pr-3 w-20 text-right">Output</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50 text-xs">
                {pageItems.map((it) => (
                  <tr key={it.inputPath} className="hover:bg-zinc-900/60 transition-colors">
                    <td className="py-2 pl-3 pr-2 font-mono text-[11px] text-zinc-500">{it.index}</td>
                    <td className="py-2 px-2 text-zinc-200 truncate max-w-md" title={it.relPath}>
                      {it.relPath}
                    </td>
                    <td className="py-2 px-2 text-[11px] text-zinc-400">{formatBytes(it.size)}</td>
                    <td className="py-2 px-2">
                      {it.status === 'done' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Done
                        </span>
                      )}
                      {it.status === 'skipped' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-sky-400">
                          <SkipForward className="w-3.5 h-3.5" /> Resumed
                        </span>
                      )}
                      {it.status === 'running' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-indigo-300 font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Dubbing...
                        </span>
                      )}
                      {it.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-rose-400" title={it.error}>
                          <XCircle className="w-3.5 h-3.5" /> Failed
                        </span>
                      )}
                      {it.status === 'pending' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                          <Clock className="w-3.5 h-3.5" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-[11px] text-zinc-400 truncate max-w-44" title={it.error || ''}>
                      {it.status === 'done' && `${it.segmentsCount} lines • ${it.elapsedSec}s`}
                      {it.status === 'skipped' && 'Already exported'}
                      {it.status === 'failed' && <span className="text-rose-400">{it.error}</span>}
                    </td>
                    <td className="py-2 pl-2 pr-3 text-right">
                      {(it.status === 'done' || it.status === 'skipped') && (
                        <button
                          onClick={() => window.studioAPI?.showItemInFolder(it.outputPath)}
                          className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                          title="Show dubbed MP4 in folder"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Bar for 1,000-2,000+ episodes */}
        {totalPages > 1 && (
          <div className="px-3.5 py-2 border-t border-zinc-800/80 bg-zinc-900/60 flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} episodes
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-zinc-300">
                Page {safePage} / {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
