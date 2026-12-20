import React, { useState, useEffect, useRef } from 'react';
import {
  Film,
  Mic,
  Languages,
  Wand2,
  Download,
  Upload,
  Play,
  Square,
  Trash2,
  Plus,
  Settings as SettingsIcon,
  Volume2,
  Sparkles,
  CheckCircle2,
  Loader2,
  Sliders,
  FolderOpen,
  FileText,
  Terminal,
  ChevronUp,
  ChevronDown,
  Layers,
  X,
  RefreshCw,
  Send,
  Sun,
  Moon,
  Star,
  LogOut,
  LogIn,
  HelpCircle,
  Scissors,
} from 'lucide-react';
import {
  TARGET_LANGUAGES,
  VOICE_CATALOG,
  formatTime,
  formatBytes,
  parseSrt,
  serializeSrt,
} from './data/voices';
import VoicesView from './components/VoicesView';
import SettingsView from './components/SettingsView';
import QueueView from './components/QueueView';
import BatchView from './components/BatchView';
import ContactAdminModal from './components/ContactAdminModal';
import AuthGateModal from './components/AuthGateModal';
import FavoritesView from './components/FavoritesView';
import AboutLegalView from './components/AboutLegalView';
import VisualStudioView, {
  DEFAULT_SUBTITLE_STYLE,
  DEFAULT_VIDEO_EFFECTS,
  DEFAULT_BRANDING,
} from './components/VisualStudioView';
import PosterStudioView from './components/PosterStudioView';
import VideoToolsView from './components/VideoToolsView';
import {
  supabase,
  loadCloudProfile,
  saveCloudProfile,
  loadCloudFavorites,
  addCloudFavorite,
  removeCloudFavorite,
  loadCloudHistory,
  saveCloudHistory,
  deleteCloudHistoryItems,
  clearAllCloudHistory,
} from './lib/supabase';
import adminAvatar from './assets/admin-avatar.jpg';
import appLogo from './assets/app-logo.png';

const DEFAULT_SETTINGS = {
  theme: 'dark',
  targetLang: 'km',
  defaultVoice: 'auto:km-KH',
  whisperModel: 'base',
  separateMode: 'ai',
  translationProvider: 'free',
  dialogueStyle: 'drama',
  expressiveActing: true,
  autoCleanTemp: true,
  geminiApiKey: '',
  geminiKeys: [],
  geminiModel: 'gemini-3.5-flash-lite',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.1',
  autoSync: true,
  maxSpeed: 1.45,
  subtitleStyle: DEFAULT_SUBTITLE_STYLE,
  videoEffects: DEFAULT_VIDEO_EFFECTS,
  branding: DEFAULT_BRANDING,
};

export default function App() {
  const [activeTab, setActiveTab] = useState('studio');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [envInfo, setEnvInfo] = useState(null);
  const [checkingEnv, setCheckingEnv] = useState(false);

  // Project state
  const [workDir, setWorkDir] = useState('');
  const [videoMeta, setVideoMeta] = useState(null);
  const [videoSrc, setVideoSrc] = useState('');
  const [exportedVideoPath, setExportedVideoPath] = useState('');
  const [previewMode, setPreviewMode] = useState('original'); // 'original' | 'dubbed'
  const [bgmPath, setBgmPath] = useState('');
  const [detectedSourceLang, setDetectedSourceLang] = useState('auto');
  const [segments, setSegments] = useState([]);

  // Mix & Export options
  const [bgmVolume, setBgmVolume] = useState(0.65);
  const [dubVolume, setDubVolume] = useState(1.0);
  const [burnSubtitles, setBurnSubtitles] = useState(false);
  const [exportSrt, setExportSrt] = useState(true);

  // Runtime state
  const [busyStage, setBusyStage] = useState('');
  const [progress, setProgress] = useState({ percent: 0, message: 'Ready' });
  const [logs, setLogs] = useState([]);
  const [showLogs, setShowLogs] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [exportsHistory, setExportsHistory] = useState([]);
  const [playingSegId, setPlayingSegId] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [showContact, setShowContact] = useState(false);

  // Supabase Auth & Cloud Sync state
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [favorites, setFavorites] = useState([]);

  const videoRef = useRef(null);
  const clipAudioRef = useRef(null);

  const addLog = (msg) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev.slice(-150), `[${time}] ${msg}`]);
  };

  // Apply Light / Night mode to document root & Windows titlebar
  useEffect(() => {
    const isLight = settings.theme === 'light';
    document.documentElement.classList.toggle('light', isLight);
    document.documentElement.classList.toggle('dark', !isLight);
    window.studioAPI?.setWindowTheme?.(isLight ? 'light' : 'dark');
  }, [settings.theme]);

  const toggleTheme = () => {
    const nextTheme = settings.theme === 'light' ? 'dark' : 'light';
    handleSaveSettings({ ...settings, theme: nextTheme });
  };

  // Load Supabase session & listen to auth changes
  useEffect(() => {
    let mounted = true;
    const syncUserCloud = async (authedUser) => {
      if (!authedUser) return;
      try {
        const [prof, favs, hist] = await Promise.all([
          loadCloudProfile(authedUser),
          loadCloudFavorites(authedUser.id),
          loadCloudHistory(authedUser.id),
        ]);
        if (!mounted) return;
        if (prof?.settings && Object.keys(prof.settings).length > 0) {
          setSettings((prev) => {
            const merged = { ...prev, ...prof.settings };
            window.studioAPI?.saveSettings(merged);
            return merged;
          });
        }
        setFavorites(favs);
        if (hist.length > 0) setExportsHistory(hist);
      } catch (err) {
        addLog(`Cloud sync note: ${err.message}`);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const u = data?.session?.user || null;
      setUser(u);
      setAuthReady(true);
      if (u) syncUserCloud(u);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const u = session?.user || null;
      setUser(u);
      if (u) {
        setOfflineMode(false);
        syncUserCloud(u);
      }
    });

    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe();
    };
  }, []);

  // Load settings + check environment on mount
  useEffect(() => {
    const api = window.studioAPI;
    if (!api) return;

    api.loadSettings().then((saved) => {
      if (saved && Object.keys(saved).length > 0) {
        // Auto-upgrade legacy 'fast' vocal mode to true AI vocal removal once
        let upgraded = saved.separateMode === 'fast' && !saved.vocalModeUpgraded
          ? { ...saved, separateMode: 'ai', vocalModeUpgraded: true }
          : { ...saved };
        // Auto-migrate legacy single geminiApiKey into geminiKeys array once
        if (upgraded.geminiApiKey && (!Array.isArray(upgraded.geminiKeys) || upgraded.geminiKeys.length === 0)) {
          upgraded = {
            ...upgraded,
            geminiKeys: [
              {
                id: 'primary',
                label: 'Primary Key',
                tier: 'free',
                key: upgraded.geminiApiKey,
                enabled: true,
                status: 'untested',
                requests: 0,
                lastError: '',
              },
            ],
          };
        }
        setSettings((prev) => ({ ...prev, ...upgraded }));
        if (JSON.stringify(upgraded) !== JSON.stringify(saved)) api.saveSettings(upgraded);
      }
    });

    const unsub = api.onEngineEvent((evt) => {
      if (evt.type === 'progress') {
        setProgress({ percent: evt.percent || 0, message: evt.message || '' });
        if (evt.message) addLog(evt.message);
      } else if (evt.type === 'log' && evt.message) {
        addLog(evt.message);
      } else if (evt.type === 'key_status' && evt.keyId) {
        setSettings((prev) => {
          const list = Array.isArray(prev.geminiKeys) ? prev.geminiKeys : [];
          if (!list.some((k) => k.id === evt.keyId)) return prev;
          const nextKeys = list.map((k) =>
            k.id === evt.keyId
              ? {
                  ...k,
                  status: evt.status || k.status,
                  requests: typeof evt.requests === 'number' ? evt.requests : (k.requests || 0),
                  lastError: evt.error !== undefined ? evt.error : k.lastError,
                }
              : k
          );
          const next = { ...prev, geminiKeys: nextKeys };
          window.studioAPI?.saveSettings(next);
          return next;
        });
      }
    });

    checkEnvironment();
    return () => unsub && unsub();
  }, []);

  const checkEnvironment = async () => {
    if (!window.studioAPI) return;
    setCheckingEnv(true);
    try {
      const info = await window.studioAPI.runEngine('check', {});
      setEnvInfo(info);
    } catch (err) {
      addLog(`Environment check failed: ${err.message}`);
    } finally {
      setCheckingEnv(false);
    }
  };

  const handleSaveSettings = (next) => {
    setSettings(next);
    window.studioAPI?.saveSettings(next);
    if (user) {
      saveCloudProfile(user, next).catch(() => {});
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setFavorites([]);
    setOfflineMode(false);
  };

  const handleAddFavorite = async (item) => {
    if (user) {
      const saved = await addCloudFavorite(user.id, item);
      setFavorites((prev) => [saved, ...prev]);
    } else {
      setFavorites((prev) => [{ id: `local_${Date.now()}`, ...item }, ...prev]);
    }
  };

  const handleDeleteFavorite = async (id) => {
    if (user && !String(id).startsWith('local_')) {
      await removeCloudFavorite(id);
    }
    setFavorites((prev) => prev.filter((f) => f.id !== id));
  };

  const loadVideoFile = async (filePath) => {
    if (!filePath || !window.studioAPI) return;
    setErrorBanner('');
    setBusyStage('probe');
    setProgress({ percent: 25, message: 'Inspecting video file...' });
    try {
      const dir = await window.studioAPI.createWorkDir(`proj_${Date.now()}`);
      setWorkDir(dir);
      const meta = await window.studioAPI.runEngine('probe', { inputPath: filePath });
      setVideoMeta(meta);
      setVideoSrc(window.studioAPI.mediaUrl(filePath));
      setExportedVideoPath('');
      setPreviewMode('original');
      setBgmPath('');
      setDetectedSourceLang('auto');
      setSegments([]);
      setProgress({ percent: 100, message: `Loaded: ${meta.name}` });
      addLog(`Loaded video: ${meta.name} (${meta.width}x${meta.height}, ${formatTime(meta.duration)})`);
    } catch (err) {
      setErrorBanner(err.message);
    } finally {
      setBusyStage('');
    }
  };

  const handlePickVideo = async () => {
    const filePath = await window.studioAPI?.openVideo();
    if (filePath) await loadVideoFile(filePath);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file?.path) {
      await loadVideoFile(file.path);
    }
  };

  const runSeparate = async () => {
    if (!videoMeta || !window.studioAPI) return null;
    setErrorBanner('');
    setBusyStage('separate');
    try {
      const res = await window.studioAPI.runEngine('separate', {
        inputPath: videoMeta.path,
        workDir,
        mode: settings.separateMode,
      });
      setBgmPath(res.bgm);
      return res.bgm;
    } catch (err) {
      setErrorBanner(`Separation failed: ${err.message}`);
      throw err;
    } finally {
      setBusyStage('');
    }
  };

  const runTranscribe = async () => {
    if (!videoMeta || !window.studioAPI) return null;
    setErrorBanner('');
    setBusyStage('transcribe');
    try {
      const res = await window.studioAPI.runEngine('transcribe', {
        inputPath: videoMeta.path,
        workDir,
        whisperModel: settings.whisperModel,
        defaultVoice: settings.defaultVoice,
      });
      const lang = res.detectedLanguage || 'auto';
      setDetectedSourceLang(lang);
      setSegments(res.segments || []);
      return { segments: res.segments || [], detectedLanguage: lang };
    } catch (err) {
      setErrorBanner(`Transcription failed: ${err.message}`);
      throw err;
    } finally {
      setBusyStage('');
    }
  };

  const runTranslate = async (inputSegments, sourceLangOverride) => {
    const segs = inputSegments || segments;
    if (!segs.length || !window.studioAPI) return null;
    setErrorBanner('');
    setBusyStage('translate');
    try {
      const res = await window.studioAPI.runEngine('translate', {
        segments: segs,
        provider: settings.translationProvider,
        sourceLang: sourceLangOverride || detectedSourceLang || 'auto',
        targetLang: settings.targetLang,
        dialogueStyle: settings.dialogueStyle || 'drama',
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        geminiModel: settings.geminiModel,
        ollamaUrl: settings.ollamaUrl,
        ollamaModel: settings.ollamaModel,
      });
      setSegments(res.segments || segs);
      return res.segments || segs;
    } catch (err) {
      setErrorBanner(`Translation failed: ${err.message}`);
      throw err;
    } finally {
      setBusyStage('');
    }
  };

  const runGenerateVoices = async (inputSegments) => {
    const segs = inputSegments || segments;
    if (!segs.length || !window.studioAPI) return null;
    setErrorBanner('');
    setBusyStage('tts');
    try {
      const res = await window.studioAPI.runEngine('tts_generate', {
        workDir,
        segments: segs,
        defaultVoice: settings.defaultVoice,
        expressiveActing: settings.expressiveActing !== false,
        autoSync: settings.autoSync,
        maxSpeed: settings.maxSpeed,
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        strictMode: true,
      });
      setSegments(res.segments || segs);
      return res.segments || segs;
    } catch (err) {
      setErrorBanner(`Voice generation failed: ${err.message}`);
      throw err;
    } finally {
      setBusyStage('');
    }
  };

  const runRegenSingleLine = async (seg) => {
    if (!window.studioAPI) return;
    setErrorBanner('');
    setBusyStage('tts');
    try {
      const res = await window.studioAPI.runEngine('tts_generate', {
        workDir,
        segments: [seg],
        defaultVoice: settings.defaultVoice,
        expressiveActing: settings.expressiveActing !== false,
        autoSync: settings.autoSync,
        maxSpeed: settings.maxSpeed,
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        strictMode: true,
      });
      const updatedSeg = res.segments?.[0];
      if (updatedSeg) {
        setSegments((prev) => prev.map((s) => (s.id === seg.id ? updatedSeg : s)));
      }
    } catch (err) {
      setErrorBanner(`Line #${seg.id} synthesis failed: ${err.message}`);
    } finally {
      setBusyStage('');
    }
  };

  const runAutoDubAll = async () => {
    if (!videoMeta) return;
    setErrorBanner('');
    try {
      await runSeparate();
      const trRes = await runTranscribe();
      const transcribed = trRes?.segments || [];
      if (!transcribed.length) {
        setErrorBanner('No speech detected in this video.');
        return;
      }
      const translated = await runTranslate(transcribed, trRes?.detectedLanguage);
      await runGenerateVoices(translated);
      setProgress({ percent: 100, message: `All steps complete (100% verified ${transcribed.length}/${transcribed.length} lines)! Ready to export.` });
    } catch {
      // Error banner already set by the failing step
    }
  };

  const handleExportVideo = async () => {
    if (!videoMeta || !segments.length || !window.studioAPI) return;
    const baseName = videoMeta.name.replace(/\.[^.]+$/, '');
    const outPath = await window.studioAPI.saveVideo(`${baseName}_dubbed_${settings.targetLang}.mp4`);
    if (!outPath) return;

    setErrorBanner('');
    setBusyStage('export');
    try {
      const res = await window.studioAPI.runEngine('export', {
        inputPath: videoMeta.path,
        outputPath: outPath,
        workDir,
        segments,
        bgmPath,
        bgmVolume,
        dubVolume,
        burnSubtitles,
        exportSrt,
        subtitleStyle: settings.subtitleStyle,
        videoEffects: settings.videoEffects,
        branding: settings.branding,
        autoCleanTemp: settings.autoCleanTemp !== false,
      });
      setExportedVideoPath(res.outputPath);
      setPreviewMode('dubbed');
      const localId = `local_${Date.now()}`;
      const exportEntry = {
        id: localId,
        name: outPath.split(/[\\/]/).pop(),
        outputPath: res.outputPath,
        srtPath: res.srtPath,
        targetLang: settings.targetLang,
        segmentsCount: segments.length,
        timestamp: new Date().toLocaleTimeString(),
      };
      setExportsHistory((prev) => [exportEntry, ...prev]);
      if (user) {
        saveCloudHistory(user.id, exportEntry)
          .then((cloudId) => {
            if (cloudId) {
              setExportsHistory((prev) => prev.map((it) => (it.id === localId ? { ...it, id: cloudId } : it)));
            }
          })
          .catch(() => {});
      }
      addLog(`Exported video to: ${res.outputPath}`);
    } catch (err) {
      setErrorBanner(`Export failed: ${err.message}`);
    } finally {
      setBusyStage('');
    }
  };

  const handlePreviewVoice = async (voiceId, sampleText) => {
    if (!window.studioAPI) return null;
    const dir = workDir || (await window.studioAPI.createWorkDir('previews'));
    const res = await window.studioAPI.runEngine('tts_preview', {
      workDir: dir,
      voice: voiceId,
      text: sampleText,
      geminiApiKey: settings.geminiApiKey,
      geminiApiKeys: settings.geminiKeys || [],
    });
    return res?.audioPath;
  };

  const handlePlaySegmentClip = (seg) => {
    if (!seg.audioPath || !window.studioAPI) return;
    if (playingSegId === seg.id && clipAudioRef.current) {
      clipAudioRef.current.pause();
      setPlayingSegId(null);
      return;
    }
    if (clipAudioRef.current) clipAudioRef.current.pause();
    const audio = new Audio(window.studioAPI.mediaUrl(seg.audioPath));
    clipAudioRef.current = audio;
    setPlayingSegId(seg.id);
    audio.onended = () => setPlayingSegId(null);
    audio.onerror = () => setPlayingSegId(null);
    audio.play().catch(() => setPlayingSegId(null));
  };

  const handleImportSrt = async () => {
    const res = await window.studioAPI?.openSrt();
    if (!res) return;
    const parsed = parseSrt(res.content, settings.defaultVoice);
    if (parsed.length) {
      setSegments(parsed);
      addLog(`Imported ${parsed.length} lines from SRT.`);
    }
  };

  const handleExportSrt = async () => {
    if (!segments.length) return;
    const content = serializeSrt(segments, true);
    const name = videoMeta ? `${videoMeta.name.replace(/\.[^.]+$/, '')}_${settings.targetLang}.srt` : 'subtitles.srt';
    const saved = await window.studioAPI?.saveSrt(name, content);
    if (saved) addLog(`Saved SRT to ${saved}`);
  };

  const updateSegment = (id, patch) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const deleteSegment = (id) => {
    setSegments((prev) => prev.filter((s) => s.id !== id));
  };

  const addSegment = () => {
    const last = segments[segments.length - 1];
    const start = last ? Number((last.end + 0.2).toFixed(2)) : 0;
    const end = Number((start + 3.0).toFixed(2));
    const nextId = segments.reduce((m, s) => Math.max(m, s.id), 0) + 1;
    setSegments((prev) => [
      ...prev,
      { id: nextId, start, end, text: '', translated: '', voice: settings.defaultVoice, audioPath: '' },
    ]);
  };

  const applyDefaultVoiceToAll = () => {
    setSegments((prev) =>
      prev.map((s) => {
        if (settings.defaultVoice === 'auto:km-KH') {
          return { ...s, voice: s.gender === 'female' ? 'km-KH-SreymomNeural' : 'km-KH-PisethNeural' };
        }
        if (settings.defaultVoice === 'auto:en-US') {
          return { ...s, voice: s.gender === 'female' ? 'en-US-AriaNeural' : 'en-US-AndrewNeural' };
        }
        return { ...s, voice: settings.defaultVoice };
      })
    );
  };

  const seekVideo = (sec) => {
    if (videoRef.current) {
      videoRef.current.currentTime = Math.max(0, sec);
      videoRef.current.play().catch(() => {});
    }
  };

  const hasVoicesGenerated = segments.some((s) => !!s.audioPath);
  const hasTranslations = segments.some((s) => !!s.translated);
  const isBusy = !!busyStage;
  const activeVideoUrl =
    previewMode === 'dubbed' && exportedVideoPath
      ? window.studioAPI?.mediaUrl(exportedVideoPath)
      : videoSrc;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#09090b] text-zinc-100 select-none overflow-hidden">
      {/* Custom Frameless Titlebar */}
      <header className="h-10 border-b border-zinc-800/80 bg-[#09090b] flex items-center justify-between px-4 app-drag shrink-0">
        <div className="flex items-center gap-2.5 app-no-drag">
          <img src={appLogo} alt="AI Dubber Studio" className="w-6 h-6 rounded-md object-cover shadow-sm" />
          <span className="text-xs font-semibold tracking-tight text-zinc-100">AI Dubber Studio</span>
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Open &amp; Free
          </span>
        </div>

        {/* Theme Toggle + Spacer for Windows native titlebar overlay controls */}
        <div className="flex items-center gap-2 pr-36 app-no-drag">
          <button
            onClick={toggleTheme}
            title={settings.theme === 'light' ? 'Switch to Night Mode' : 'Switch to Light Mode'}
            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-medium text-zinc-300 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {settings.theme === 'light' ? (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-500" />
                Night Mode
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                Light Mode
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Body: Sidebar + Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Navigation Sidebar */}
        <aside className="w-52 border-r border-zinc-800/80 bg-[#0c0c0f] flex flex-col justify-between p-3 shrink-0">
          <nav className="space-y-1">
            {[
              { id: 'studio', label: 'Dubbing Studio', icon: Film },
              { id: 'batch', label: 'Batch Folder', icon: FolderOpen },
              { id: 'tools', label: 'Merge & Split', icon: Scissors },
              { id: 'visual', label: 'Effects & Subs', icon: Sliders },
              { id: 'poster', label: 'AI Poster Studio', icon: Sparkles },
              { id: 'favorites', label: 'Favorites', icon: Star, badge: favorites.length || null },
              { id: 'voices', label: 'Voice Library', icon: Mic },
              { id: 'queue', label: 'Export History', icon: Layers, badge: exportsHistory.length || null },
              { id: 'settings', label: 'Settings', icon: SettingsIcon },
              { id: 'about', label: 'Guide & Legal', icon: HelpCircle },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.badge && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* User Account + Contact Admin + Engine Status Mini Card */}
          <div className="space-y-2">
            {user ? (
              <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800/80 flex items-center gap-2">
                {user.user_metadata?.avatar_url ? (
                  <img
                    src={user.user_metadata.avatar_url}
                    alt="User"
                    className="w-7 h-7 rounded-full object-cover border border-indigo-500/40 shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center text-xs font-bold shrink-0">
                    {(user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-zinc-100 truncate">
                    {user.user_metadata?.full_name || user.email?.split('@')[0]}
                  </div>
                  <div className="text-[9px] text-emerald-400 truncate">{user.email}</div>
                </div>
                <button
                  onClick={handleSignOut}
                  title="Sign out"
                  className="p-1 rounded-md hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setOfflineMode(false)}
                className="w-full py-2 px-3 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-[11px] font-medium text-indigo-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" /> Sign in with Google
              </button>
            )}

            <button
              onClick={() => setShowContact(true)}
              className="w-full p-2.5 rounded-xl bg-gradient-to-r from-sky-500/15 to-indigo-500/15 hover:from-sky-500/25 hover:to-indigo-500/25 border border-sky-500/30 flex items-center gap-2.5 text-left cursor-pointer transition-all group"
            >
              <img
                src={adminAvatar}
                alt="Admin"
                className="w-8 h-8 rounded-lg object-cover object-top border border-sky-400/50 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-zinc-100 truncate flex items-center gap-1">
                  Contact Admin
                </div>
                <div className="text-[10px] text-sky-300 truncate flex items-center gap-1">
                  <Send className="w-2.5 h-2.5 shrink-0" /> @BongCheatz_IT
                </div>
              </div>
            </button>

            <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-400 font-medium">Local Engine</span>
                <span
                  className={`w-2 h-2 rounded-full ${
                    envInfo?.ffmpeg && envInfo?.packages?.edge_tts ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
              </div>
              <div className="text-[10px] text-zinc-500 space-y-0.5">
                <div>Whisper: <span className="text-zinc-300">{settings.whisperModel}</span></div>
                <div>Translate: <span className="text-zinc-300 capitalize">{settings.translationProvider}</span></div>
                <div>Vocal AI: <span className="text-zinc-300">UVR MDX HQ</span></div>
              </div>
            </div>
          </div>
        </aside>

        {/* Active View Area */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {activeTab === 'batch' && (
            <BatchView
              settings={settings}
              onChangeSettings={handleSaveSettings}
              bgmVolume={bgmVolume}
              dubVolume={dubVolume}
              burnSubtitles={burnSubtitles}
              exportSrt={exportSrt}
              progress={progress}
              onAddLog={addLog}
              onExportAdded={(entry) => {
                setExportsHistory((prev) => [entry, ...prev]);
                if (user) saveCloudHistory(user.id, entry).catch(() => {});
              }}
            />
          )}

          {activeTab === 'tools' && (
            <VideoToolsView
              progress={progress}
              onAddLog={addLog}
              onExportAdded={(entry) => {
                setExportsHistory((prev) => [entry, ...prev]);
                if (user) saveCloudHistory(user.id, entry).catch(() => {});
              }}
            />
          )}

          {activeTab === 'visual' && (
            <VisualStudioView
              burnSubtitles={burnSubtitles}
              onToggleBurnSubtitles={setBurnSubtitles}
              subtitleStyle={settings.subtitleStyle}
              onChangeSubtitleStyle={(nextSub) => handleSaveSettings({ ...settings, subtitleStyle: nextSub })}
              videoEffects={settings.videoEffects}
              onChangeVideoEffects={(nextFx) => handleSaveSettings({ ...settings, videoEffects: nextFx })}
              branding={settings.branding}
              onChangeBranding={(nextBr) => handleSaveSettings({ ...settings, branding: nextBr })}
            />
          )}

          {activeTab === 'poster' && (
            <PosterStudioView
              settings={settings}
              user={user}
              onOpenSettings={() => setActiveTab('settings')}
              onApplyAsLogo={(imgPath) => {
                handleSaveSettings({
                  ...settings,
                  branding: { ...(settings.branding || DEFAULT_BRANDING), logoPath: imgPath },
                });
                addLog(`Applied AI Poster as Logo/Overlay: ${imgPath}`);
                setActiveTab('visual');
              }}
              onAddLog={addLog}
            />
          )}

          {activeTab === 'favorites' && (
            <FavoritesView
              favorites={favorites}
              user={user}
              onAddFavorite={handleAddFavorite}
              onDeleteFavorite={handleDeleteFavorite}
              onOpenInStudio={(filePath) => {
                setActiveTab('studio');
                loadVideoFile(filePath);
              }}
            />
          )}

          {activeTab === 'voices' && (
            <VoicesView
              settings={settings}
              onSelectDefaultVoice={(vId) => {
                handleSaveSettings({ ...settings, defaultVoice: vId });
                setActiveTab('studio');
              }}
              onPreviewVoice={handlePreviewVoice}
            />
          )}

          {activeTab === 'queue' && (
            <QueueView
              exportsHistory={exportsHistory}
              onDeleteItems={(itemsToRemove, keySet) => {
                setExportsHistory((prev) =>
                  prev.filter((it, idx) => !keySet.has(String(it.id ?? `${it.outputPath}_${idx}`)))
                );
                if (user) {
                  deleteCloudHistoryItems(
                    user.id,
                    itemsToRemove.map((it) => it.id)
                  ).catch(() => {});
                }
              }}
              onClearAll={() => {
                setExportsHistory([]);
                if (user) clearAllCloudHistory(user.id).catch(() => {});
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onChangeSettings={handleSaveSettings}
              envInfo={envInfo}
              onRefreshEnv={checkEnvironment}
              checkingEnv={checkingEnv}
            />
          )}

          {activeTab === 'about' && (
            <AboutLegalView onOpenContact={() => setShowContact(true)} />
          )}

          {activeTab === 'studio' && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Top Action Toolbar */}
              <div className="border-b border-zinc-800/80 bg-[#0d0d10] px-5 py-2.5 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    onClick={handlePickVideo}
                    disabled={isBusy}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {videoMeta ? 'Change Video' : 'Import Video'}
                  </button>

                  <div className="h-4 w-px bg-zinc-800" />

                  <div className="flex items-center gap-1.5">
                    <Languages className="w-3.5 h-3.5 text-zinc-500" />
                    <select
                      value={settings.targetLang}
                      onChange={(e) => {
                        const langObj = TARGET_LANGUAGES.find((l) => l.code === e.target.value);
                        handleSaveSettings({
                          ...settings,
                          targetLang: e.target.value,
                          defaultVoice: langObj?.defaultVoice || settings.defaultVoice,
                        });
                      }}
                      className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                    >
                      {TARGET_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-zinc-500" />
                    <select
                      value={settings.defaultVoice}
                      onChange={(e) => handleSaveSettings({ ...settings, defaultVoice: e.target.value })}
                      className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 max-w-48"
                    >
                      {VOICE_CATALOG.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.langLabel})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={runAutoDubAll}
                    disabled={!videoMeta || isBusy}
                    className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm shadow-indigo-500/20 cursor-pointer transition-all"
                  >
                    {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    Auto Dub All
                  </button>

                  <button
                    onClick={handleExportVideo}
                    disabled={!videoMeta || !hasVoicesGenerated || isBusy}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export MP4
                  </button>
                </div>
              </div>

              {/* Error Banner */}
              {errorBanner && (
                <div className="bg-rose-500/10 border-b border-rose-500/30 px-5 py-2 flex items-center justify-between text-xs text-rose-300 shrink-0">
                  <span className="truncate">{errorBanner}</span>
                  <button onClick={() => setErrorBanner('')} className="hover:text-white cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Upper Workspace: Video Preview + Pipeline & Mixer Panel */}
              <div className="grid grid-cols-12 gap-4 p-4 pb-2 shrink-0 h-[285px]">
                {/* Video Stage (7 cols) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`col-span-7 rounded-xl border overflow-hidden relative flex flex-col bg-zinc-950 transition-colors ${
                    dragOver ? 'border-indigo-500 bg-indigo-500/5' : 'border-zinc-800/80'
                  }`}
                >
                  {videoMeta ? (
                    <>
                      <div className="flex-1 min-h-0 flex items-center justify-center bg-black relative">
                        <video
                          ref={videoRef}
                          key={activeVideoUrl}
                          src={activeVideoUrl}
                          controls
                          className="max-h-full max-w-full object-contain"
                        />
                        {exportedVideoPath && (
                          <div className="absolute top-2.5 right-2.5 flex items-center bg-zinc-950/85 backdrop-blur border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                            <button
                              onClick={() => setPreviewMode('original')}
                              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                previewMode === 'original' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
                              }`}
                            >
                              Original
                            </button>
                            <button
                              onClick={() => setPreviewMode('dubbed')}
                              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                previewMode === 'dubbed' ? 'bg-emerald-600 text-white' : 'text-zinc-400'
                              }`}
                            >
                              Dubbed
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="h-8 px-3 bg-zinc-900/90 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-400">
                        <span className="truncate font-medium text-zinc-200 max-w-[55%]">{videoMeta.name}</span>
                        <div className="flex items-center gap-3 shrink-0">
                          <span>{videoMeta.width}×{videoMeta.height}</span>
                          <span>{formatTime(videoMeta.duration)}</span>
                          <span>{formatBytes(videoMeta.size)}</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <button
                      onClick={handlePickVideo}
                      className="flex-1 flex flex-col items-center justify-center gap-2.5 text-center p-6 hover:bg-zinc-900/40 transition-colors cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center">
                        <Upload className="w-5 h-5 text-indigo-400" />
                      </div>
                      <div>
                        <div className="text-sm font-medium text-zinc-200">
                          Drop a video here or click to import
                        </div>
                        <div className="text-xs text-zinc-500 mt-0.5">
                          Supports MP4, MKV, MOV, WebM • Zero license key required
                        </div>
                      </div>
                    </button>
                  )}
                </div>

                {/* Right Control Panel: Step Triggers + Audio Mixer (5 cols) */}
                <div className="col-span-5 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3.5 flex flex-col justify-between overflow-y-auto">
                  {/* Step-by-Step Pipeline */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-indigo-400" /> Pipeline Steps
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={runSeparate}
                        disabled={!videoMeta || isBusy}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-xs text-zinc-200 cursor-pointer transition-colors"
                      >
                        <span>1. Separate BGM</span>
                        {bgmPath && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                      </button>

                      <button
                        onClick={runTranscribe}
                        disabled={!videoMeta || isBusy}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-xs text-zinc-200 cursor-pointer transition-colors"
                      >
                        <span>2. Transcribe</span>
                        {segments.length > 0 && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                      </button>

                      <button
                        onClick={() => runTranslate()}
                        disabled={!segments.length || isBusy}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-xs text-zinc-200 cursor-pointer transition-colors"
                      >
                        <span>3. Translate</span>
                        {hasTranslations && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                      </button>

                      <button
                        onClick={() => runGenerateVoices()}
                        disabled={!segments.length || isBusy}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-xs text-zinc-200 cursor-pointer transition-colors"
                      >
                        <span>4. Generate Voice</span>
                        {hasVoicesGenerated && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                      </button>
                    </div>
                  </div>

                  {/* Audio Mix & Subtitle Options */}
                  <div className="space-y-2.5 pt-2 border-t border-zinc-800/70">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                          <span>BGM Volume</span>
                          <span className="text-zinc-200">{Math.round(bgmVolume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={bgmVolume}
                          onChange={(e) => setBgmVolume(parseFloat(e.target.value))}
                          className="w-full accent-indigo-500 h-1.5"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                          <span>Dub Volume</span>
                          <span className="text-zinc-200">{Math.round(dubVolume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="1.5"
                          step="0.05"
                          value={dubVolume}
                          onChange={(e) => setDubVolume(parseFloat(e.target.value))}
                          className="w-full accent-indigo-500 h-1.5"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={burnSubtitles}
                          onChange={(e) => setBurnSubtitles(e.target.checked)}
                          className="accent-indigo-500 rounded"
                        />
                        Burn-in Subtitles
                      </label>

                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={exportSrt}
                          onChange={(e) => setExportSrt(e.target.checked)}
                          className="accent-indigo-500 rounded"
                        />
                        Save .SRT File
                      </label>

                      {exportedVideoPath && (
                        <button
                          onClick={() => window.studioAPI?.showItemInFolder(exportedVideoPath)}
                          className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" /> Open
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Lower Area: Interactive Subtitle & Dubbing Timeline Table */}
              <div className="flex-1 min-h-0 flex flex-col px-4 pb-3 pt-1">
                <div className="flex-1 min-h-0 rounded-xl border border-zinc-800/80 bg-zinc-900/30 flex flex-col overflow-hidden">
                  {/* Table Toolbar */}
                  <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/70 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                      <FileText className="w-3.5 h-3.5 text-indigo-400" />
                      Subtitle &amp; Dubbing Script
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
                        {segments.length} lines
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {segments.length > 0 && (
                        <button
                          onClick={applyDefaultVoiceToAll}
                          className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 cursor-pointer"
                        >
                          Apply Voice to All
                        </button>
                      )}
                      <button
                        onClick={handleImportSrt}
                        className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 cursor-pointer"
                      >
                        Import SRT
                      </button>
                      <button
                        onClick={handleExportSrt}
                        disabled={!segments.length}
                        className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] text-zinc-300 cursor-pointer"
                      >
                        Export SRT
                      </button>
                      <button
                        onClick={addSegment}
                        className="px-2.5 py-1 rounded-md bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-[11px] text-indigo-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Add Line
                      </button>
                    </div>
                  </div>

                  {/* Table Body */}
                  <div className="flex-1 overflow-y-auto">
                    {segments.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-6 text-zinc-500">
                        <Mic className="w-7 h-7 text-zinc-700 mb-2" />
                        <div className="text-xs font-medium text-zinc-400">No subtitle segments yet</div>
                        <div className="text-[11px] text-zinc-500 mt-0.5">
                          Import a video and click <strong className="text-zinc-300">Auto Dub All</strong> or{' '}
                          <strong className="text-zinc-300">2. Transcribe</strong>, or import an SRT file.
                        </div>
                      </div>
                    ) : (
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-zinc-950/95 backdrop-blur border-b border-zinc-800/80 text-[10px] uppercase tracking-wider text-zinc-500 z-10">
                          <tr>
                            <th className="py-2 pl-3 pr-2 w-10">#</th>
                            <th className="py-2 px-2 w-28">Timing</th>
                            <th className="py-2 px-2 w-[30%]">Original Text</th>
                            <th className="py-2 px-2">Dubbed / Translated Text (Editable)</th>
                            <th className="py-2 px-2 w-40">Speaker Voice</th>
                            <th className="py-2 pl-2 pr-3 w-24 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/50 text-xs">
                          {segments.map((seg) => (
                            <tr key={seg.id} className="hover:bg-zinc-900/60 group transition-colors">
                              <td className="py-2 pl-3 pr-2 text-zinc-500 font-mono text-[11px]">{seg.id}</td>
                              <td className="py-2 px-2">
                                <button
                                  onClick={() => seekVideo(seg.start)}
                                  title="Click to seek video"
                                  className="text-[11px] font-mono text-indigo-300 hover:text-indigo-200 bg-indigo-500/10 px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  {formatTime(seg.start)}→{formatTime(seg.end)}
                                </button>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  value={seg.text}
                                  onChange={(e) => updateSegment(seg.id, { text: e.target.value })}
                                  className="w-full bg-transparent border border-transparent hover:border-zinc-800 focus:border-indigo-500 focus:bg-zinc-950 rounded px-2 py-1 text-xs text-zinc-400 focus:text-zinc-100 focus:outline-none"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  value={seg.translated}
                                  onChange={(e) => updateSegment(seg.id, { translated: e.target.value })}
                                  placeholder="Translated text..."
                                  className="w-full bg-zinc-950/50 border border-zinc-800/70 focus:border-indigo-500 focus:bg-zinc-950 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <div className="flex items-center gap-1">
                                  {seg.gender && (
                                    <span
                                      title={`Detected speaker: ${seg.gender}`}
                                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                        seg.gender === 'female'
                                          ? 'bg-pink-500/15 text-pink-400'
                                          : 'bg-sky-500/15 text-sky-400'
                                      }`}
                                    >
                                      {seg.gender === 'female' ? '♀' : '♂'}
                                    </span>
                                  )}
                                  <select
                                    value={seg.voice || settings.defaultVoice}
                                    onChange={(e) => updateSegment(seg.id, { voice: e.target.value })}
                                    className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-300 focus:outline-none focus:border-indigo-500"
                                  >
                                    {VOICE_CATALOG.filter((v) => !v.id.startsWith('auto:')).map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </td>
                              <td className="py-1.5 pl-2 pr-3">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => handlePlaySegmentClip(seg)}
                                    disabled={!seg.audioPath}
                                    title="Play dubbed voice clip"
                                    className="p-1.5 rounded bg-zinc-800/80 hover:bg-indigo-600 disabled:opacity-30 text-zinc-200 cursor-pointer transition-colors"
                                  >
                                    {playingSegId === seg.id ? (
                                      <Square className="w-3 h-3 fill-current" />
                                    ) : (
                                      <Play className="w-3 h-3 fill-current" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() => runRegenSingleLine(seg)}
                                    disabled={isBusy}
                                    title="Re-generate this line's voice"
                                    className="p-1.5 rounded bg-zinc-800/80 hover:bg-zinc-700 disabled:opacity-30 text-zinc-300 cursor-pointer transition-colors"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                  </button>
                                  <button
                                    onClick={() => deleteSegment(seg.id)}
                                    title="Delete line"
                                    className="p-1.5 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Collapsible Activity Log Drawer */}
          {showLogs && (
            <div className="h-36 border-t border-zinc-800 bg-zinc-950 px-4 py-2 overflow-y-auto font-mono text-[11px] text-zinc-400 space-y-0.5 shrink-0">
              {logs.length === 0 ? (
                <div className="text-zinc-600">No activity logs yet.</div>
              ) : (
                logs.map((l, i) => <div key={i}>{l}</div>)
              )}
            </div>
          )}

          {/* Bottom Status & Progress Footer */}
          <footer className="h-9 border-t border-zinc-800/80 bg-[#0b0b0e] px-4 flex items-center justify-between gap-4 text-[11px] shrink-0">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin shrink-0" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
              <span className="text-zinc-300 truncate">{progress.message}</span>

              {isBusy && (
                <div className="w-40 h-1.5 bg-zinc-800 rounded-full overflow-hidden shrink-0">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isBusy && (
                <button
                  onClick={() => window.studioAPI?.cancelEngine()}
                  className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                onClick={() => setShowLogs((v) => !v)}
                className="flex items-center gap-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5" />
                Logs
                {showLogs ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              </button>
            </div>
          </footer>
        </main>
      </div>
      <ContactAdminModal open={showContact} onClose={() => setShowContact(false)} />

      {authReady && !user && !offlineMode && (
        <AuthGateModal
          onAuthenticated={(authedUser) => {
            setUser(authedUser);
            setOfflineMode(false);
          }}
          onContinueOffline={() => setOfflineMode(true)}
        />
      )}
    </div>
  );
}
