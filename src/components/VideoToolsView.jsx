import React, { useState } from 'react';
import {
  FolderInput,
  Scissors,
  Layers,
  Play,
  Square,
  Loader2,
  CheckCircle2,
  FolderOpen,
  Film,
  Upload,
} from 'lucide-react';
import { formatTime, formatBytes } from '../data/voices';

export default function VideoToolsView({ progress, onAddLog, onExportAdded }) {
  const [modeTab, setModeTab] = useState('merge'); // 'merge' | 'split'

  // Merge state
  const [mergeDir, setMergeDir] = useState('');
  const [mergeRecursive, setMergeRecursive] = useState(true);
  const [mergeFiles, setMergeFiles] = useState([]);
  const [mergeEngineMode, setMergeEngineMode] = useState('fast'); // 'fast' | 'safe'
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeResult, setMergeResult] = useState(null);
  const [mergeError, setMergeError] = useState('');

  // Split state
  const [splitFile, setSplitFile] = useState(null); // { path, name, duration, size, width, height }
  const [splitOutDir, setSplitOutDir] = useState('');
  const [splitMode, setSplitMode] = useState('duration'); // 'duration' | 'parts'
  const [partMinutes, setPartMinutes] = useState(10);
  const [partSeconds, setPartSeconds] = useState(0);
  const [numParts, setNumParts] = useState(10);
  const [accurateCut, setAccurateCut] = useState(false);
  const [splitBusy, setSplitBusy] = useState(false);
  const [splitResult, setSplitResult] = useState(null);
  const [splitError, setSplitError] = useState('');

  const scanMergeFolder = async (dir, rec) => {
    if (!dir || !window.studioAPI) return;
    const scanned = await window.studioAPI.scanFolder({
      inputDir: dir,
      outputDir: dir,
      recursive: rec,
      targetLang: 'full',
    });
    setMergeFiles(scanned || []);
    setMergeResult(null);
    setMergeError('');
    onAddLog?.(`Merge Studio: found ${scanned?.length || 0} video(s) in ${dir}`);
  };

  const handlePickMergeFolder = async () => {
    const dir = await window.studioAPI?.openFolder('Select Folder of Videos to Merge (1 to 3,000+ episodes)');
    if (!dir) return;
    setMergeDir(dir);
    await scanMergeFolder(dir, mergeRecursive);
  };

  const handleStartMerge = async () => {
    if (mergeFiles.length < 2 || !window.studioAPI) return;
    const folderName = mergeDir.split(/[\\/]/).pop() || 'Full_Movie';
    const outPath = await window.studioAPI.saveVideo(`${folderName}_Full_Movie.mp4`);
    if (!outPath) return;

    setMergeBusy(true);
    setMergeError('');
    setMergeResult(null);
    try {
      const workDir = await window.studioAPI.createWorkDir(`merge_${Date.now()}`);
      const res = await window.studioAPI.runEngine('merge_videos', {
        inputPaths: mergeFiles.map((f) => f.inputPath),
        outputPath: outPath,
        workDir,
        mode: mergeEngineMode,
      });
      setMergeResult(res);
      onExportAdded?.({
        id: `local_${Date.now()}`,
        name: outPath.split(/[\\/]/).pop(),
        outputPath: res.outputPath,
        srtPath: '',
        targetLang: 'merged',
        segmentsCount: res.count || mergeFiles.length,
        timestamp: new Date().toLocaleTimeString(),
      });
      onAddLog?.(`Merged ${res.count} videos -> ${res.outputPath} (${formatTime(res.duration)})`);
    } catch (err) {
      setMergeError(err.message || 'Merge failed');
    } finally {
      setMergeBusy(false);
    }
  };

  const handlePickSplitVideo = async () => {
    const p = await window.studioAPI?.openVideo();
    if (!p) return;
    setSplitError('');
    setSplitResult(null);
    try {
      const meta = await window.studioAPI.runEngine('probe', { inputPath: p });
      setSplitFile(meta);
      const base = p.replace(/\.[^.]+$/, '');
      setSplitOutDir(`${base}_Parts`);
      onAddLog?.(`Split Studio loaded: ${meta.name} (${formatTime(meta.duration)})`);
    } catch (err) {
      setSplitError(err.message || 'Failed to inspect video');
    }
  };

  const handlePickSplitOutDir = async () => {
    const dir = await window.studioAPI?.openFolder('Select Output Folder for Split Parts');
    if (dir) setSplitOutDir(dir);
  };

  const handleStartSplit = async () => {
    if (!splitFile || !splitOutDir || !window.studioAPI) return;
    setSplitBusy(true);
    setSplitError('');
    setSplitResult(null);
    try {
      const res = await window.studioAPI.runEngine('split_video', {
        inputPath: splitFile.path,
        outputDir: splitOutDir,
        splitMode,
        partMinutes: Number(partMinutes) || 0,
        partSeconds: Number(partSeconds) || 0,
        numParts: Number(numParts) || 2,
        accurate: accurateCut,
      });
      setSplitResult(res);
      onAddLog?.(`Split ${splitFile.name} into ${res.partsCount} part(s) in ${res.outputDir}`);
    } catch (err) {
      setSplitError(err.message || 'Split failed');
    } finally {
      setSplitBusy(false);
    }
  };

  const handleCancel = async () => {
    await window.studioAPI?.cancelEngine();
    setMergeBusy(false);
    setSplitBusy(false);
  };

  const estParts = (() => {
    if (!splitFile?.duration) return 0;
    if (splitMode === 'parts') return Math.max(2, Number(numParts) || 2);
    const sec = (Number(partMinutes) || 0) * 60 + (Number(partSeconds) || 0);
    if (sec < 5) return 0;
    return Math.ceil(splitFile.duration / sec);
  })();

  const estPerPartSec = (() => {
    if (!splitFile?.duration) return 0;
    if (splitMode === 'parts') return splitFile.duration / Math.max(2, Number(numParts) || 2);
    return (Number(partMinutes) || 0) * 60 + (Number(partSeconds) || 0);
  })();

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-5 gap-4">
      {/* Header + Sub-tabs */}
      <div className="flex items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-zinc-100 tracking-tight flex items-center gap-2">
            <Scissors className="w-5 h-5 text-indigo-400" /> Merge &amp; Split Video Studio
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Merge 2 to 3,000+ episodes into one full movie, or split long 1h–5h+ movies into custom parts
          </p>
        </div>

        <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-xl p-1">
          <button
            onClick={() => setModeTab('merge')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              modeTab === 'merge'
                ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Merge Folder → Full Movie
          </button>
          <button
            onClick={() => setModeTab('split')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              modeTab === 'split'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/30'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" /> Split Long Movie → Parts
          </button>
        </div>
      </div>

      {/* TAB 1: MERGE FOLDER INTO ONE FULL MOVIE */}
      {modeTab === 'merge' && (
        <div className="flex-1 flex flex-col min-h-0 gap-4 overflow-hidden">
          <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-4 space-y-3 shrink-0">
            <div className="flex items-center gap-2">
              <button
                onClick={handlePickMergeFolder}
                disabled={mergeBusy}
                className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FolderInput className="w-4 h-4 text-indigo-400" /> Import Video Folder
              </button>
              <div className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-300 truncate">
                {mergeDir || <span className="text-zinc-600">Select a folder containing episodes (Ep 1, Ep 2, ..., Ep 3000)...</span>}
              </div>
              {!mergeBusy ? (
                <button
                  onClick={handleStartMerge}
                  disabled={mergeFiles.length < 2}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> Merge All ({mergeFiles.length})
                </button>
              ) : (
                <button
                  onClick={handleCancel}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Square className="w-3 h-3 fill-current" /> Stop
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 flex-wrap text-xs">
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeRecursive}
                  disabled={mergeBusy}
                  onChange={(e) => {
                    setMergeRecursive(e.target.checked);
                    if (mergeDir) scanMergeFolder(mergeDir, e.target.checked);
                  }}
                  className="accent-indigo-500"
                />
                Include Subfolders
              </label>

              <div className="flex items-center gap-2">
                <span className="text-zinc-400">Merge Mode:</span>
                <select
                  value={mergeEngineMode}
                  disabled={mergeBusy}
                  onChange={(e) => setMergeEngineMode(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-zinc-200"
                >
                  <option value="fast">Fast Lossless (Instant — auto-fallback if mixed codecs)</option>
                  <option value="safe">Safe Normalize (Re-encode uniform HD 30fps — best for mixed clips)</option>
                </select>
              </div>
            </div>

            {mergeBusy && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs text-indigo-300">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> {progress.message}
                  </span>
                  <span>{progress.percent || 0}%</span>
                </div>
                <div className="h-2 bg-zinc-950 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${progress.percent || 0}%` }} />
                </div>
              </div>
            )}

            {mergeError && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2 text-xs text-rose-300">
                {mergeError}
              </div>
            )}

            {mergeResult && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-200">
                <span className="flex items-center gap-2 truncate">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  Merged {mergeResult.count} episodes ({formatTime(mergeResult.duration)} • {formatBytes(mergeResult.size)})!
                </span>
                <button
                  onClick={() => window.studioAPI?.showItemInFolder(mergeResult.outputPath)}
                  className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> Show Movie
                </button>
              </div>
            )}
          </div>

          {/* Detected Episode Order Preview */}
          <div className="flex-1 min-h-0 bg-zinc-900/30 border border-zinc-800/80 rounded-xl flex flex-col overflow-hidden">
            <div className="px-4 py-2 border-b border-zinc-800/80 bg-zinc-900/60 text-xs font-medium text-zinc-300 flex items-center justify-between">
              <span>Merge Order (Natural Episode Sort)</span>
              <span className="text-zinc-500">{mergeFiles.length} video(s)</span>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {mergeFiles.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs">
                  <Film className="w-8 h-8 text-zinc-700 mb-2" />
                  Import a folder to preview all episodes before merging.
                </div>
              ) : (
                <div className="divide-y divide-zinc-800/40 text-xs">
                  {mergeFiles.slice(0, 500).map((f) => (
                    <div key={f.inputPath} className="px-2.5 py-1.5 flex items-center justify-between gap-3">
                      <span className="text-zinc-300 truncate">
                        <span className="font-mono text-zinc-500 mr-2">#{f.index}</span>
                        {f.relPath}
                      </span>
                      <span className="text-[11px] text-zinc-500 shrink-0">{formatBytes(f.size)}</span>
                    </div>
                  ))}
                  {mergeFiles.length > 500 && (
                    <div className="p-3 text-center text-[11px] text-zinc-500">
                      ... and {mergeFiles.length - 500} more episodes (all {mergeFiles.length} will be merged in order)
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SPLIT LONG MOVIE INTO CUSTOM PARTS */}
      {modeTab === 'split' && (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-5 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePickSplitVideo}
                  disabled={splitBusy}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-400" /> Choose Long Video
                </button>
                <div className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-300 truncate">
                  {splitFile
                    ? `${splitFile.name} (${formatTime(splitFile.duration)} • ${splitFile.width}×${splitFile.height} • ${formatBytes(splitFile.size)})`
                    : 'Select a long 1h / 2h / 5h movie to split...'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handlePickSplitOutDir}
                  disabled={splitBusy}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-indigo-400" /> Output Folder
                </button>
                <div className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-300 truncate">
                  {splitOutDir || 'Auto-created next to video file'}
                </div>
              </div>
            </div>

            {/* Split Mode Selection */}
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setSplitMode('duration')}
                className={`p-3 rounded-xl border text-left cursor-pointer ${
                  splitMode === 'duration'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <div className="text-xs font-semibold">Split by Minutes / Seconds</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">e.g. Cut every 5 min, 10 min, or 15 min</div>
              </button>
              <button
                onClick={() => setSplitMode('parts')}
                className={`p-3 rounded-xl border text-left cursor-pointer ${
                  splitMode === 'parts'
                    ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <div className="text-xs font-semibold">Split into Exact Number of Parts</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">e.g. Divide 2h movie into 12 equal parts</div>
              </button>
            </div>

            {splitMode === 'duration' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Minutes per Part (នាទី)</label>
                    <input
                      type="number"
                      min="0"
                      max="300"
                      value={partMinutes}
                      onChange={(e) => setPartMinutes(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Seconds per Part (វិនាទី)</label>
                    <input
                      type="number"
                      min="0"
                      max="59"
                      value={partSeconds}
                      onChange={(e) => setPartSeconds(Math.max(0, Math.min(59, parseInt(e.target.value, 10) || 0)))}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[1, 2, 3, 5, 10, 15, 30].map((m) => (
                    <button
                      key={m}
                      onClick={() => {
                        setPartMinutes(m);
                        setPartSeconds(0);
                      }}
                      className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Number of Equal Parts (ចំនួនកំណាត់)</label>
                <input
                  type="number"
                  min="2"
                  max="500"
                  value={numParts}
                  onChange={(e) => setNumParts(Math.max(2, parseInt(e.target.value, 10) || 2))}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                />
              </div>
            )}

            <div className="flex items-center justify-between bg-zinc-950/70 border border-zinc-800 rounded-lg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-zinc-200">Frame-Accurate Re-Encode</div>
                <div className="text-[11px] text-zinc-500">
                  Off = Ultra-fast lossless cut (instant) • On = Exact millisecond cut (slower)
                </div>
              </div>
              <input
                type="checkbox"
                checked={accurateCut}
                onChange={(e) => setAccurateCut(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 cursor-pointer"
              />
            </div>

            {splitFile && estParts > 0 && (
              <div className="text-xs text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 rounded-lg px-3.5 py-2">
                Preview: Will create <strong>{estParts} parts</strong> (~{formatTime(estPerPartSec)} each)
              </div>
            )}

            {splitBusy && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-emerald-300">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> {progress.message}
                  </span>
                  <span>{progress.percent || 0}%</span>
                </div>
                <div className="h-2 bg-zinc-950 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${progress.percent || 0}%` }} />
                </div>
              </div>
            )}

            {splitError && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2 text-xs text-rose-300">
                {splitError}
              </div>
            )}

            {splitResult && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-200">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Successfully split into <strong>{splitResult.partsCount} parts</strong>!
                </span>
                <button
                  onClick={() => window.studioAPI?.openPath(splitResult.outputDir)}
                  className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> Open Folder
                </button>
              </div>
            )}

            <div className="flex justify-end gap-2">
              {splitBusy ? (
                <button
                  onClick={handleCancel}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" /> Stop Splitting
                </button>
              ) : (
                <button
                  onClick={handleStartSplit}
                  disabled={!splitFile || estParts <= 0}
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" /> Start Splitting ({estParts} Parts)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
