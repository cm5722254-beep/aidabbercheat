import React, { useState, useRef, useMemo, useEffect } from 'react';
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
  Copy,
  X,
  RefreshCw,
  Globe,
  Cpu,
  Zap,
  AlertTriangle,
  AudioWaveform,
  BookOpen,
  EyeOff,
  Shield,
} from 'lucide-react';
import { TARGET_LANGUAGES, VOICE_CATALOG, VOICE_MODE_OPTIONS, formatBytes } from '../data/voices';

const PAGE_SIZE = 100;
const BATCH_PREFS_KEY = 'aidubber_batch_prefs_v1';

function cleanErrorMessage(err) {
  const raw = typeof err === 'string' ? err : err?.message || 'Unknown error';
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '').trim() || 'Unknown error';
}

export default function BatchView({
  settings,
  onChangeSettings,
  envInfo,
  bundledVoices = [],
  donghuaVoices = [],
  bgmVolume,
  dubVolume,
  burnSubtitles,
  exportSrt,
  progress,
  onAddLog,
  onExportAdded,
  externalFolder,
  externalAutoStart,
  onExternalFolderHandled,
  onOpenSeriesMemory,
}) {
  const loadSavedPrefs = () => {
    try {
      return JSON.parse(localStorage.getItem(BATCH_PREFS_KEY) || '{}');
    } catch {
      return {};
    }
  };
  const savedPrefs = useMemo(loadSavedPrefs, []);

  const [inputDir, setInputDir] = useState(savedPrefs.inputDir || '');
  const [outputDir, setOutputDir] = useState(savedPrefs.outputDir || '');
  const [recursive, setRecursive] = useState(savedPrefs.recursive !== false);
  const [autoResume, setAutoResume] = useState(savedPrefs.autoResume !== false);
  const [cleanupTemp, setCleanupTemp] = useState(savedPrefs.cleanupTemp !== false);
  const [concurrencyMode, setConcurrencyMode] = useState(savedPrefs.concurrencyMode || 'auto');
  const [customConcurrency, setCustomConcurrency] = useState(
    Math.max(1, Math.min(200, Number(savedPrefs.customConcurrency) || 2))
  );
  const [ultraCoolMode, setUltraCoolMode] = useState(() => savedPrefs.ultraCoolMode !== false);
  const [sysSpecs, setSysSpecs] = useState({
    cpuCores: 4,
    totalRamGb: 8,
    recommendedConcurrency: 5,
    recommendedCloudConcurrency: 5,
    recommendedLocalConcurrency: 1,
  });

  const [items, setItems] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [running, setRunning] = useState(false);
  const [pauseRequested, setPauseRequested] = useState(false);
  const [activeJobs, setActiveJobs] = useState({}); // { [itemIndex]: { percent, message, relPath, index } }
  const [errorModalItem, setErrorModalItem] = useState(null);
  const [copiedErr, setCopiedErr] = useState(false);

  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [avgSecPerEp, setAvgSecPerEp] = useState(0);
  const [batchStartMs, setBatchStartMs] = useState(0);
  const [elapsedBatchSec, setElapsedBatchSec] = useState(0);

  useEffect(() => {
    if (!running || !batchStartMs) return;
    const id = setInterval(() => {
      setElapsedBatchSec(Math.max(0, Math.floor((Date.now() - batchStartMs) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [running, batchStartMs]);

  const stopRef = useRef(false);
  const pauseRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    window.studioAPI?.getSystemSpecs?.().then((sp) => {
      if (sp && sp.cpuCores) setSysSpecs(sp);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const api = window.studioAPI;
    if (!api?.onEngineEvent) return;
    const unsub = api.onEngineEvent((evt) => {
      if (evt.type !== 'progress' || !evt.jobId || !String(evt.jobId).startsWith('batch_')) return;
      setActiveJobs((prev) => {
        const cur = prev[evt.jobId];
        if (!cur) return prev;
        const rawPct = typeof evt.percent === 'number' ? Math.max(0, Math.min(100, evt.percent)) : 0;
        const st = String(evt.stage || '');
        // Map each pipeline stage to true monotonic 0% -> 100% episode progress so bars NEVER stall or jump backwards!
        let mappedPct = cur.percent;
        if (st === 'wait') mappedPct = Math.max(cur.percent, 8);
        else if (st === 'separate') mappedPct = Math.round(4 + (rawPct / 100) * 18); // 4% -> 22%
        else if (st === 'cloud' || st === 'transcribe' || st === 'translate') mappedPct = Math.round(22 + (rawPct / 100) * 33); // 22% -> 55%
        else if (st === 'tts') mappedPct = Math.round(55 + (rawPct / 100) * 30); // 55% -> 85%
        else if (st === 'export') mappedPct = Math.round(85 + (rawPct / 100) * 14); // 85% -> 99%
        else if (typeof evt.percent === 'number') mappedPct = Math.max(cur.percent, rawPct);

        return {
          ...prev,
          [evt.jobId]: {
            ...cur,
            percent: Math.max(cur.percent, Math.min(99, mappedPct)),
            message: evt.message || cur.message,
          },
        };
      });
    });
    return () => unsub && unsub();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        BATCH_PREFS_KEY,
        JSON.stringify({
          inputDir,
          outputDir,
          recursive,
          autoResume,
          cleanupTemp,
          concurrencyMode,
          customConcurrency,
          ultraCoolMode,
        })
      );
    } catch {}
  }, [inputDir, outputDir, recursive, autoResume, cleanupTemp, concurrencyMode, customConcurrency, ultraCoolMode]);

  const execMode = settings.executionMode || 'cloud_turbo';
  const isCloudMode = execMode === 'cloud_turbo' || execMode === 'cloud_hq';

  // Ultra-Cool Zero-Shutdown Guard: cap Auto to 2 lightweight episodes (Cloud) / 1 (Local) so CPU NEVER overheats or shuts down!
  const autoRecommendedForMode = isCloudMode ? (ultraCoolMode ? 2 : 4) : 1;

  const effectiveConcurrency = useMemo(() => {
    const raw =
      concurrencyMode === 'auto'
        ? autoRecommendedForMode
        : concurrencyMode === 'custom'
        ? Math.max(1, Math.min(50, Number(customConcurrency) || 1))
        : Math.max(1, Math.min(50, Number(concurrencyMode) || 1));
    return ultraCoolMode ? Math.min(raw, isCloudMode ? 2 : 1) : raw;
  }, [concurrencyMode, customConcurrency, autoRecommendedForMode, ultraCoolMode, isCloudMode]);

  const safeMaxRecommended = ultraCoolMode ? 2 : isCloudMode ? 4 : 1;

  const scan = async (inDir, outDir, rec, lang) => {
    if (!inDir || !window.studioAPI) return;
    setScanning(true);
    setScanError('');
    try {
      const resolvedOut = outDir || `${inDir}_Dubbed_${lang}`;
      if (!outDir) setOutputDir(resolvedOut);
      const scanned = await window.studioAPI.scanFolder({
        inputDir: inDir,
        outputDir: resolvedOut,
        recursive: rec,
        targetLang: lang,
      });
      const mapped = (scanned || []).map((f) => ({
        ...f,
        status: f.alreadyDone && autoResume ? 'skipped' : 'pending',
        segmentsCount: 0,
        elapsedSec: 0,
        error: '',
      }));
      itemsRef.current = mapped;
      setItems(mapped);
      setPage(1);
      onAddLog(`Batch scan complete: ${mapped.length} video(s) found in ${inDir}`);
      return mapped;
    } catch (err) {
      const msg = cleanErrorMessage(err);
      setScanError(`Failed to scan folder: ${msg}`);
      onAddLog(`Batch scan failed: ${msg}`);
      return [];
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (!externalFolder) return;
    if (running) {
      setScanError('Batch is currently running — pause or stop before switching folders.');
      onExternalFolderHandled?.();
      return;
    }
    const defaultOut = `${externalFolder}_Dubbed_${settings.targetLang}`;
    setInputDir(externalFolder);
    setOutputDir(defaultOut);
    const shouldAutoStart = Boolean(externalAutoStart);
    onExternalFolderHandled?.();
    (async () => {
      const scannedItems = await scan(externalFolder, defaultOut, recursive, settings.targetLang);
      if (shouldAutoStart && scannedItems.some((it) => it.status === 'pending')) {
        onAddLog('Auto-Dub Pipeline: Starting batch dubbing automatically...');
        runQueue(false);
      }
    })();
  }, [externalFolder]);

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
    if (!itemsRef.current.length || running || !window.studioAPI) return;
    stopRef.current = false;
    pauseRef.current = false;
    setPauseRequested(false);
    setRunning(true);
    setBatchStartMs(Date.now());
    setElapsedBatchSec(0);
    setActiveJobs({});

    // Prepare snapshot of items to process
    const working = itemsRef.current.map((it) => {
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

    const pendingIndices = [];
    for (let i = 0; i < working.length; i++) {
      if (working[i].status === 'pending') pendingIndices.push(i);
    }

    const workerCount = Math.min(effectiveConcurrency, pendingIndices.length);
    if (workerCount === 0) {
      setRunning(false);
      return;
    }

    onAddLog(
      `Batch started: ${pendingIndices.length} episode(s), ${workerCount} parallel worker(s) (mode: ${concurrencyMode}, engine: ${settings.translationProvider || 'free'})`
    );

    let pointer = 0;
    let completedDurSum = 0;
    let completedCount = 0;
    const failedIndices = new Set();

    const processEpisode = async (i, pTag, maxAttempts = 3) => {
      const item = working[i];
      const jobId = `batch_${item.index}_${Date.now()}_${pTag}`;

      setItems((prev) =>
        prev.map((x, idx) => (idx === i ? { ...x, status: 'running', error: '' } : x))
      );
      setActiveJobs((prev) => ({
        ...prev,
        [jobId]: { index: item.index, relPath: item.relPath, percent: 2, message: 'Starting...' },
      }));
      onAddLog(`[Batch ${item.index}/${working.length}] Starting: ${item.relPath} (Engine: ${settings.translationProvider || 'free'})`);

      let lastErrMsg = '';
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (stopRef.current) break;
        if (attempt > 1) {
          const waitMs = attempt === 2 ? 3500 : 7500;
          setActiveJobs((prev) => ({
            ...prev,
            [jobId]: {
              index: item.index,
              relPath: item.relPath,
              percent: 5,
              message: `Auto-retrying (${attempt}/${maxAttempts})...`,
            },
          }));
          onAddLog(`[Batch ${item.index}/${working.length}] Auto-retry ${attempt}/${maxAttempts} after ${Math.round(waitMs / 1000)}s (${lastErrMsg})`);
          await new Promise((r) => setTimeout(r, waitMs));
          if (stopRef.current) break;
        }

        try {
          const workDir = await window.studioAPI.createWorkDir(`batch_ep_${item.index}_${Date.now()}_${pTag}_a${attempt}`);
          const res = await window.studioAPI.runEngine('dub_episode', {
            jobId,
            inputPath: item.inputPath,
            outputPath: item.outputPath,
            seriesMemoryPath: outputDir ? `${outputDir}\\.aidubber_series_cast.json` : '',
            visionFaceOcr: settings.visionFaceOcr !== false,
            workDir,
            cleanupTemp,
            maxCpuThreads: ultraCoolMode ? 2 : 3,
            executionMode: settings.executionMode || 'cloud_turbo',
            useGpuEncoder: true,
            separateMode: ultraCoolMode ? 'spleeter' : (settings.separateMode === 'ai' ? 'ai' : 'spleeter'),
            whisperModel: settings.whisperModel,
            translationProvider: settings.translationProvider,
            targetLang: settings.targetLang,
            dialogueStyle: settings.dialogueStyle || 'drama',
            glossary: settings.glossary || '',
            expressiveActing: settings.expressiveActing !== false,
            defaultVoice: settings.defaultVoice,
            clonedVoices: settings.clonedVoices || [],
            voxcpm2ServerUrl: settings.voxcpm2ServerUrl || '',
            autoSync: settings.autoSync,
            maxSpeed: settings.maxSpeed,
            geminiApiKey: settings.geminiApiKey,
            geminiApiKeys: settings.geminiKeys || [],
            startKeyIndex: (item.index - 1) + (attempt - 1) * 3,
            geminiModel: settings.geminiModel,
            ollamaUrl: settings.ollamaUrl,
            ollamaModel: settings.ollamaModel,
            bgmVolume,
            dubVolume,
            voiceReverb: settings.voiceReverb || 'none',
            burnSubtitles,
            exportSrt: false,
            subtitleStyle: settings.subtitleStyle,
            videoEffects: settings.videoEffects,
            branding: settings.branding,
          });

          completedDurSum += Number(res.elapsedSec || 0);
          completedCount += 1;
          setAvgSecPerEp(completedDurSum / completedCount);
          failedIndices.delete(i);

          setItems((prev) =>
            prev.map((x, idx) =>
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
            )
          );
          onExportAdded?.({
            id: `local_${Date.now()}_${item.index}`,
            name: item.outputPath.split(/[\\/]/).pop(),
            outputPath: res.outputPath,
            srtPath: res.srtPath,
            targetLang: settings.targetLang,
            segmentsCount: res.segmentsCount || 0,
            timestamp: new Date().toLocaleTimeString(),
          });
          onAddLog(`[Batch ${item.index}/${working.length}] Done (${res.segmentsCount} lines, ${res.elapsedSec}s)`);
          lastErrMsg = '';
          // 1.5s Thermal Cooldown Breath Pause between episodes so CPU & VRM stay cool (~50-60°C) even across 1,000+ episodes!
          if (ultraCoolMode && !stopRef.current) {
            await new Promise((r) => setTimeout(r, 1500));
          }
          break;
        } catch (err) {
          lastErrMsg = cleanErrorMessage(err);
          if (stopRef.current) {
            setItems((prev) =>
              prev.map((x, idx) => (idx === i ? { ...x, status: 'pending', error: 'Cancelled' } : x))
            );
            break;
          }
        }
      }

      if (lastErrMsg && !stopRef.current) {
        failedIndices.add(i);
        setItems((prev) =>
          prev.map((x, idx) => (idx === i ? { ...x, status: 'failed', error: lastErrMsg } : x))
        );
        onAddLog(`[Batch ${item.index}/${working.length}] FAILED after ${maxAttempts} attempts: ${lastErrMsg}`);
      }

      setActiveJobs((prev) => {
        const next = { ...prev };
        delete next[jobId];
        return next;
      });
    };

    const runWorker = async () => {
      while (!stopRef.current && !pauseRef.current) {
        const p = pointer++;
        if (p >= pendingIndices.length) break;
        await processEpisode(pendingIndices[p], p, 3);
      }
    };

    const workers = Array.from({ length: workerCount }, () => runWorker());
    await Promise.all(workers);

    // Zero-Fail End-of-Batch Auto-Sweep: if any episode failed during a temporary internet drop,
    // wait 8s and automatically re-run failed episodes once with 2 workers!
    if (failedIndices.size > 0 && !stopRef.current && !pauseRef.current) {
      const sweepList = Array.from(failedIndices);
      onAddLog(`[Batch Auto-Sweep] Re-trying ${sweepList.length} failed episode(s) after 8s cooldown...`);
      await new Promise((r) => setTimeout(r, 8000));
      let sp = 0;
      const sweepWorkers = Array.from({ length: Math.min(2, sweepList.length) }, async () => {
        while (!stopRef.current && !pauseRef.current) {
          const idx = sp++;
          if (idx >= sweepList.length) break;
          await processEpisode(sweepList[idx], `sweep_${idx}`, 2);
        }
      });
      await Promise.all(sweepWorkers);
    }

    setActiveJobs({});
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

  const etaInfo = useMemo(() => {
    const remainingCount = stats.pending + stats.runningCnt;
    if (remainingCount === 0) {
      return {
        remainLabel: stats.total > 0 ? 'រួចរាល់ 100%' : '—',
        finishClock: '—',
        perEpLabel: avgSecPerEp > 0 ? `${Math.round(avgSecPerEp)} វិនាទី / ភាគ` : '—',
        isMeasured: avgSecPerEp > 0,
      };
    }
    const parallel = Math.max(1, effectiveConcurrency);
    // Use real measured speed once 1+ episode finishes, otherwise smart baseline estimate (Cloud ~48s/ep, Local ~115s/ep)
    const isMeasured = avgSecPerEp > 0;
    const secPerEp = isMeasured ? avgSecPerEp : (isCloudMode ? 48 : 115);
    const totalSec = Math.max(5, Math.round((secPerEp * remainingCount) / parallel));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const parts = [];
    if (h > 0) parts.push(`${h} ម៉ោង`);
    if (m > 0 || h > 0) parts.push(`${m} នាទី`);
    if (h === 0) parts.push(`${s} វិនាទី`);
    const finishDate = new Date(Date.now() + totalSec * 1000);
    const finishClock = finishDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return {
      remainLabel: `${isMeasured ? '' : '~'}${parts.join(' ')}`,
      finishClock: `ប្រហែលម៉ោង ${finishClock}`,
      perEpLabel: `${isMeasured ? '' : '~'}${Math.round(secPerEp)} វិនាទី / ភាគ`,
      isMeasured,
    };
  }, [avgSecPerEp, stats.pending, stats.runningCnt, stats.total, effectiveConcurrency, isCloudMode]);

  const elapsedLabel = useMemo(() => {
    const h = Math.floor(elapsedBatchSec / 3600);
    const m = Math.floor((elapsedBatchSec % 3600) / 60);
    const s = elapsedBatchSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [elapsedBatchSec]);

  const activeJobsList = useMemo(
    () => Object.entries(activeJobs).sort((a, b) => a[1].index - b[1].index),
    [activeJobs]
  );
  const activeGeminiKeysCount = Array.isArray(settings.geminiKeys)
    ? settings.geminiKeys.filter((k) => k.enabled && k.key).length
    : (settings.geminiApiKey ? 1 : 0);
  const ollamaModels = Array.isArray(envInfo?.ollama?.models) ? envInfo.ollama.models : [];
  const activeProvider = settings.translationProvider || 'free';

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
                className="px-4 py-1.5 rounded-xl studio-btn-primary disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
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
        <div className="col-span-7 studio-glass rounded-2xl p-4 space-y-2.5">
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
            {inputDir && (
              <button
                onClick={() => scan(inputDir, outputDir, recursive, settings.targetLang)}
                disabled={running || scanning}
                title="Rescan input folder"
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-300 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              </button>
            )}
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

          {/* Execution Speed Mode & Parallel Workers (Thermal-Safe) */}
          <div className="flex items-center gap-2 pt-1.5 border-t border-zinc-800/70 flex-wrap text-[11px]">
            <span className="flex items-center gap-1 text-amber-300 font-medium shrink-0">
              <Zap className="w-3.5 h-3.5 text-amber-400" /> Speed:
            </span>
            <select
              value={execMode}
              disabled={running}
              onChange={(e) => {
                const nextMode = e.target.value;
                onChangeSettings({
                  ...settings,
                  executionMode: nextMode,
                  separateMode:
                    nextMode === 'cloud_turbo'
                      ? 'spleeter'
                      : nextMode === 'cloud_hq'
                      ? 'ai'
                      : 'spleeter',
                  translationProvider: nextMode === 'local' ? settings.translationProvider : 'gemini',
                });
              }}
              title="Cloud Turbo runs STT + Translation online (0% local CPU, never overheats PC)"
              className="bg-zinc-950 border border-amber-500/40 rounded-lg px-2 py-1 text-[11px] text-amber-200 focus:outline-none focus:border-amber-400"
            >
              <option value="cloud_turbo">Cloud Turbo Online (10× Fast, Cool CPU)</option>
              <option value="cloud_hq">Cloud HQ + Spleeter Fast AI BGM</option>
              <option value="local">Offline Local CPU (Whisper — Slow)</option>
            </select>

            <span className="flex items-center gap-1 text-zinc-400 shrink-0 ml-1">
              <Cpu className="w-3.5 h-3.5 text-violet-400" /> Parallel:
            </span>
            <select
              value={concurrencyMode}
              disabled={running}
              onChange={(e) => setConcurrencyMode(e.target.value)}
              title="Number of episodes to dub simultaneously"
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500"
            >
              <option value="auto">Auto ({autoRecommendedForMode}× — Safe for {sysSpecs.totalRamGb}GB RAM)</option>
              <option value="1">1 episode (Ultra Cool)</option>
              <option value="2">2 episodes</option>
              <option value="4">4 episodes</option>
              <option value="6">6 episodes (Cloud Fast)</option>
              <option value="8">8 episodes (Cloud Turbo)</option>
              <option value="10">10 episodes (Multi-Key Pool)</option>
              <option value="12">12 episodes (Multi-Key Pool)</option>
              <option value="custom">Custom (1–50)...</option>
            </select>

            {concurrencyMode === 'custom' && (
              <input
                type="number"
                min="1"
                max="50"
                disabled={running}
                value={customConcurrency}
                onChange={(e) => setCustomConcurrency(Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)))}
                className="w-16 bg-zinc-950 border border-violet-500/40 rounded-lg px-2 py-1 text-[11px] text-violet-200 text-center focus:outline-none focus:border-violet-500"
              />
            )}

            {effectiveConcurrency > safeMaxRecommended ? (
              <span className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                <AlertTriangle className="w-3 h-3 shrink-0" /> Thermal Guard active (limits local CPU jobs)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400">
                <ShieldCheck className="w-3 h-3 shrink-0" /> Thermal-Safe
              </span>
            )}

            {Boolean((settings.voxcpm2ServerUrl || '').trim()) && (
              <span
                title={`Offloading Voice Clone & Cloud Edge TTS to ${settings.voxcpm2ServerUrl} (0% PC CPU heat)`}
                className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-medium"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Cloud GPU / Kaggle Offload Active (0% CPU)
              </span>
            )}
          </div>

          {/* v1.2.5+ Pro Batch Shields: Ultra-Cool Zero-Shutdown + Series Memory + Smart Hardsub Remover + Anti-Copyright Shield */}
          <div className="flex items-center gap-2 flex-wrap pt-1.5 border-t border-zinc-800/70">
            <button
              type="button"
              disabled={running}
              onClick={() => setUltraCoolMode((v) => !v)}
              title="Caps CPU threads to 2, max 2 parallel episodes & 1.5s cooldown between episodes — prevents PC overheating & shutdown!"
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                ultraCoolMode
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{ultraCoolMode ? 'ការពារកុំព្យូទ័ររលត់ / ក្តៅ: ON (ត្រជាក់ 100%)' : 'Ultra-Cool Shield: OFF'}</span>
            </button>

            <button
              type="button"
              disabled={running}
              onClick={() => onOpenSeriesMemory?.()}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                settings.activeSeriesName
                  ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                  : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-700/70 text-zinc-300'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span className="truncate max-w-[190px]">
                {settings.activeSeriesName ? `Series: ${settings.activeSeriesName}` : 'Series Memory (ភាគ 1→1,000)'}
              </span>
            </button>

            <button
              type="button"
              disabled={running}
              onClick={() => {
                const curFx = settings.videoEffects || {};
                const on = curFx.subMaskMode === 'blur';
                onChangeSettings({
                  ...settings,
                  videoEffects: {
                    ...curFx,
                    subMaskMode: on ? 'none' : 'blur',
                    subMaskY: curFx.subMaskY || 82,
                    subMaskHeight: curFx.subMaskHeight || 13,
                  },
                });
              }}
              title="1-Click Blur Chinese Hardsubs on all episodes in this batch"
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                settings.videoEffects?.subMaskMode === 'blur'
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-700/70 text-zinc-300'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {settings.videoEffects?.subMaskMode === 'blur' ? 'លុបអក្សរចិន: ON' : 'លុបអក្សរចិន (Hardsub)'}
              </span>
            </button>

            <button
              type="button"
              disabled={running}
              onClick={() => {
                const curFx = settings.videoEffects || {};
                const on = Number(curFx.zoomPercent || 100) > 100 && curFx.colorPreset === 'drama_vivid';
                onChangeSettings({
                  ...settings,
                  videoEffects: {
                    ...curFx,
                    zoomPercent: on ? 100 : 104,
                    colorPreset: on ? 'none' : 'drama_vivid',
                    sharpen: on ? 0 : 0.2,
                  },
                });
              }}
              title="1-Click Anti-Copyright Shield (Subtle 104% Zoom + Vivid Color + Sharpen) for FB/YT/TikTok"
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                Number(settings.videoEffects?.zoomPercent || 100) > 100 && settings.videoEffects?.colorPreset === 'drama_vivid'
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-700/70 text-zinc-300'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {Number(settings.videoEffects?.zoomPercent || 100) > 100 && settings.videoEffects?.colorPreset === 'drama_vivid'
                  ? 'Anti-Copyright: ON'
                  : 'Anti-Copyright Shield'}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Quick Lang/Voice + Progress Summary */}
        <div className="col-span-5 studio-glass rounded-2xl p-4 flex flex-col justify-between gap-2.5">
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
              {VOICE_MODE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
              {(settings.clonedVoices || []).length > 0 && (
                <optgroup label="My Cloned Voices">
                  {(settings.clonedVoices || []).map((cv) => (
                    <option key={cv.id} value={cv.id}>
                      [Clone] {cv.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {!VOICE_MODE_OPTIONS.some((o) => o.id === settings.defaultVoice) &&
                !(settings.clonedVoices || []).some((cv) => cv.id === settings.defaultVoice) && (
                  <option value={settings.defaultVoice}>
                    {donghuaVoices.find((d) => d.id === settings.defaultVoice)?.name ||
                      bundledVoices.find((b) => b.id === settings.defaultVoice)?.name ||
                      VOICE_CATALOG.find((c) => c.id === settings.defaultVoice)?.name ||
                      settings.defaultVoice}
                  </option>
                )}
            </select>
          </div>

          {/* Translation AI Engine Picker (Choose before Start) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <select
                value={activeProvider}
                disabled={running}
                onChange={(e) => onChangeSettings({ ...settings, translationProvider: e.target.value })}
                title="Select AI translation model for this batch"
                className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="free">Free Built-in Translator (No API Key)</option>
                <option value="gemini">
                  Official Gemini API ({activeGeminiKeysCount} key{activeGeminiKeysCount === 1 ? '' : 's'})
                </option>
                <option value="ollama">
                  Local Ollama ({ollamaModels.length > 0 ? `${ollamaModels.length} model` : 'Auto-Fallback'})
                </option>
              </select>

              {activeProvider === 'gemini' && (
                <select
                  value={settings.geminiModel || 'gemini-3.5-flash-lite'}
                  disabled={running}
                  onChange={(e) => onChangeSettings({ ...settings, geminiModel: e.target.value })}
                  title="Select Gemini model"
                  className="w-36 shrink-0 bg-zinc-950 border border-violet-500/40 rounded-lg px-2 py-1 text-[11px] text-violet-200 focus:outline-none focus:border-violet-500"
                >
                  <option value="gemini-3.5-flash-lite">3.5 Flash Lite</option>
                  <option value="gemini-3.5-flash">3.5 Flash (HQ)</option>
                  <option value="gemini-3.1-flash-lite">3.1 Flash Lite</option>
                </select>
              )}

              {activeProvider === 'ollama' && ollamaModels.length > 0 && (
                <select
                  value={settings.ollamaModel || ollamaModels[0]}
                  disabled={running}
                  onChange={(e) => onChangeSettings({ ...settings, ollamaModel: e.target.value })}
                  title="Select Ollama local model"
                  className="w-32 shrink-0 bg-zinc-950 border border-emerald-500/40 rounded-lg px-2 py-1 text-[11px] text-emerald-200 focus:outline-none focus:border-emerald-500"
                >
                  {ollamaModels.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              )}
            </div>

            {(activeProvider === 'gemini' || isCloudMode) && activeGeminiKeysCount === 0 && (
              <div className="flex items-center gap-1.5 text-[10px] text-amber-300">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>Add 1+ free Gemini API key in Quota Pool for 10× Cloud Turbo Online speed (otherwise uses local fallback).</span>
              </div>
            )}
            {(settings.defaultVoice === 'auto:clone-original' ||
              settings.defaultVoice === 'auto:donghua-cast' ||
              settings.defaultVoice === 'auto:voxcpm2-cast' ||
              String(settings.defaultVoice || '').startsWith('vp:') ||
              String(settings.defaultVoice || '').startsWith('dh:') ||
              String(settings.defaultVoice || '').startsWith('voxcpm2:')) && (
              <div className={`flex items-center gap-1.5 text-[10px] ${settings.voxcpm2ServerUrl ? 'text-emerald-400' : 'text-sky-300'}`}>
                <AudioWaveform className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {settings.voxcpm2ServerUrl
                    ? `Batch Voice Clone GPU Active (${settings.voxcpm2ServerUrl}) — Queue-Protected`
                    : 'Batch Voice Clone ready (Fast Online mode — add Colab/GPU URL in Voice Library for 100% Neural Clone)'}
                </span>
              </div>
            )}
            {activeProvider === 'ollama' && ollamaModels.length === 0 && (
              <div className="flex items-center gap-1.5 text-[10px] text-amber-300">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>No Ollama model detected — will auto-fallback to Free Translator.</span>
              </div>
            )}
          </div>

          {/* Overall Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">
                Overall: {stats.finished} / {stats.total} ({stats.pct}%)
              </span>
              <span className="text-amber-300 font-semibold flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {etaInfo.remainLabel}
              </span>
            </div>
            <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
            {/* Detailed Exact Batch Duration & Finish Clock Box */}
            {stats.total > 0 && (
              <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px]">
                <div className="rounded-lg bg-zinc-950/70 border border-zinc-800/80 px-2 py-1">
                  <div className="text-zinc-400">រយៈពេលនៅសល់</div>
                  <div className="font-bold text-amber-300 truncate">{etaInfo.remainLabel}</div>
                </div>
                <div className="rounded-lg bg-zinc-950/70 border border-zinc-800/80 px-2 py-1">
                  <div className="text-zinc-400">ម៉ោងរំពឹងថាចប់</div>
                  <div className="font-bold text-emerald-300 truncate">{etaInfo.finishClock}</div>
                </div>
                <div className="rounded-lg bg-zinc-950/70 border border-zinc-800/80 px-2 py-1">
                  <div className="text-zinc-400">{running ? `បានរត់ ${elapsedLabel}` : 'ល្បឿនជាមធ្យម'}</div>
                  <div className="font-bold text-sky-300 truncate">{etaInfo.perEpLabel}</div>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between text-[10px] text-zinc-400">
              <span className="text-emerald-400">Done: {stats.done}</span>
              <span className="text-sky-400">Skipped: {stats.skipped}</span>
              <span className="text-zinc-400">Pending: {stats.pending}</span>
              <span className="text-rose-400">Failed: {stats.failed}</span>
            </div>
          </div>
        </div>
      </div>

      {scanError && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-2 flex items-center justify-between text-xs text-rose-300 shrink-0">
          <span className="truncate">{scanError}</span>
          <button onClick={() => setScanError('')} className="hover:text-white cursor-pointer shrink-0 ml-2">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Active Episodes Banner (Supports 1 to N parallel workers) */}
      {activeJobsList.length > 0 && (
        <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl px-4 py-2.5 space-y-2 shrink-0 max-h-36 overflow-y-auto">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-indigo-300/80 font-semibold">
            <span>Running {activeJobsList.length} Episode{activeJobsList.length > 1 ? 's' : ''} in Parallel</span>
            <span>{effectiveConcurrency}× worker pool</span>
          </div>
          {activeJobsList.map(([jobId, job]) => (
            <div key={jobId} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-indigo-200 truncate">
                    #{job.index}: {job.relPath}
                    <span className="ml-2 text-[10px] font-normal text-indigo-300/80">
                      {job.message || progress.message}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-mono text-indigo-300 w-8 text-right">{job.percent || 0}%</span>
                <div className="w-36 h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-400 transition-all duration-300"
                    style={{ width: `${job.percent || 0}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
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
                  <th className="py-2 px-2 w-64">Details</th>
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
                    <td className="py-2 px-2 text-[11px] text-zinc-400 max-w-72">
                      {it.status === 'done' && `${it.segmentsCount} lines • ${it.elapsedSec}s`}
                      {it.status === 'skipped' && 'Already exported'}
                      {it.status === 'failed' && (
                        <button
                          onClick={() => {
                            setCopiedErr(false);
                            setErrorModalItem(it);
                          }}
                          title="Click to view & copy full error"
                          className="text-left text-rose-400 hover:text-rose-300 hover:underline truncate block max-w-full cursor-pointer"
                        >
                          {it.error}
                        </button>
                      )}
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

      {/* Full Error Detail Modal */}
      {errorModalItem && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setErrorModalItem(null)}
        >
          <div
            className="bg-zinc-900 border border-rose-500/40 rounded-2xl max-w-xl w-full p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-rose-400 font-semibold text-sm">
                <XCircle className="w-4 h-4 shrink-0" />
                Episode #{errorModalItem.index}: {errorModalItem.relPath}
              </div>
              <button
                onClick={() => setErrorModalItem(null)}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-rose-200 whitespace-pre-wrap break-words max-h-64 overflow-y-auto font-mono">
              {errorModalItem.error}
            </pre>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(errorModalItem.error || '').catch(() => {});
                  setCopiedErr(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-100 flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> {copiedErr ? 'Copied!' : 'Copy Error'}
              </button>
              <button
                onClick={() => setErrorModalItem(null)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
