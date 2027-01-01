import React, { useState, useEffect, useRef } from 'react';
import {
  Film,
  Clapperboard,
  Mic,
  AudioWaveform,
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
  SlidersHorizontal,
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
  KeyRound,
  Zap,
  User,
  UserRound,
  Users,
  AlertTriangle,
  Lock,
  ScanFace,
  VolumeX,
  BookOpen,
  ShieldCheck,
  Radio,
  Snowflake,
  Gift,
  Palette,
  Copy,
  Check,
} from 'lucide-react';
import { getThemeStyle } from './data/themes';
import {
  ThemeWallpaperBackdrop,
  ThemeCanvasOverlay,
  ThemeTopGarland,
  ThemeUnderHeaderDecor,
  ThemeSidebarCard,
  ThemeLaunchSplash,
  ThemePickerModal,
} from './components/ThemeEffects';
import EclipseThemeToggle from './components/EclipseThemeToggle';
import CelestialCloudLayer from './components/CelestialCloudLayer';
import { Cinematic3DLaunchShowcase } from './components/Cinematic3DShowcase';
import { configureSfx, playSfx } from './lib/sfx';
import {
  TARGET_LANGUAGES,
  VOICE_CATALOG,
  VOICE_MODE_OPTIONS,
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
import SeriesMemoryModal from './components/SeriesMemoryModal';
import RecapStudioView from './components/RecapStudioView';
import AdminPanelView from './components/AdminPanelView';
import FavoritesView from './components/FavoritesView';
import AboutLegalView from './components/AboutLegalView';
import VisualStudioView, {
  DEFAULT_SUBTITLE_STYLE,
  DEFAULT_VIDEO_EFFECTS,
  DEFAULT_BRANDING,
} from './components/VisualStudioView';
import PosterStudioView from './components/PosterStudioView';
import VideoToolsView from './components/VideoToolsView';
import CapCutEditorView from './components/CapCutEditorView';
import DubSyncTimeline from './components/DubSyncTimeline';
import QuotaPoolView from './components/QuotaPoolView';
import { getUiText } from './data/i18n';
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
  themeStyle: 'christmas',
  themeAnimationMode: 'auto',
  themeBgOpacity: 0.42,
  themeCustomBg: '',
  uiLang: 'en',
  christmasSnow: true,
  uiSoundEnabled: true,
  uiSoundTheme: 'crystal',
  uiSoundVolume: 0.45,
  voiceReverb: 'none',
  updateRepo: 'https://cheathomehomework8.duckdns.org/aidubber-updates',
  voxcpm2ServerUrl: 'https://cheathomehomework8.duckdns.org/aidubber-api',
  targetLang: 'km',
  defaultVoice: 'auto:voxcpm2-cast',
  executionMode: 'cloud_turbo',
  useGpuEncoder: false,
  visionFaceOcr: true,
  whisperModel: 'base',
  separateMode: 'spleeter',
  translationProvider: 'gemini',
  dialogueStyle: 'drama',
  expressiveActing: true,
  autoCleanTemp: true,
  geminiApiKey: '',
  geminiKeys: [],
  geminiModel: 'gemini-3.5-flash-lite',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.1',
  autoSync: true,
  maxSpeed: 1.12,
  subtitleStyle: DEFAULT_SUBTITLE_STYLE,
  videoEffects: DEFAULT_VIDEO_EFFECTS,
  branding: DEFAULT_BRANDING,
  clonedVoices: [],
  glossary: '',
};

const CLOUD_UI_VERSION = '1.5.1';
const CLOUD_VERSION_URL = 'https://cheathomehomework8.duckdns.org/aidubber-app/version.json';
const EC2_API_BASE = 'https://cheathomehomework8.duckdns.org/aidubber-api';
const STUDIO_SESSION_KEY = 'aidubber_studio_session_v1';
const DEFAULT_CHANGELOG = [
  'Gemini Pool PRO — Orbital Core Router (v1.5.1 — ១០០% ដំណើរការពិតប្រាកដ)៖ បង្ហាញ Core Router វិលជុំវិញជាមួយខ្សែថាមពល SVG Animation ពិតៗ រាល់ពេលបញ្ជូន Request ទៅ Gemini API',
  'គាំទ្ររបៀបបែងចែកកូតា ៣ បែបពិតៗ៖ Round robin (ប្តូរវេន), Least used (ប្រើ Key ណាទំនេរជាងគេ), Random + ប៊ូតុង Send a test និង Verify all ភ្ជាប់ HTTPS ពិតប្រាកដទៅ Official Gemini API',
  'បង្ហាញស្ថានភាពពិតៗតាម Node នីមួយៗ (Ready / Working / Rate limited 429 / Invalid 403), ល្បឿនឆ្លើយតបពិតជាវិនាទី (Streaming Telemetry) និងចំនួន Request សរុបនៅខាងក្រោម',
];

export default function App() {
  const [activeTab, setActiveTab] = useState('studio');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [envInfo, setEnvInfo] = useState(null);
  const [checkingEnv, setCheckingEnv] = useState(false);
  const [bundledVoices, setBundledVoices] = useState([]);
  const [donghuaVoices, setDonghuaVoices] = useState([]);

  // Project state
  const [workDir, setWorkDir] = useState('');
  const [videoMeta, setVideoMeta] = useState(null);
  const [videoSrc, setVideoSrc] = useState('');
  const [previewDubbedPath, setPreviewDubbedPath] = useState('');
  const [exportedVideoPath, setExportedVideoPath] = useState('');
  const [previewMode, setPreviewMode] = useState('original'); // 'original' | 'dubbed'
  const [bgmPath, setBgmPath] = useState('');
  const [detectedSourceLang, setDetectedSourceLang] = useState('auto');
  const [segments, setSegments] = useState([]);

  // Mix & Export options
  const [bgmVolume, setBgmVolume] = useState(0.85);
  const [dubVolume, setDubVolume] = useState(1.0);
  const [burnSubtitles, setBurnSubtitles] = useState(false);
  const [exportSrt, setExportSrt] = useState(false);

  // Runtime state
  const [busyStage, setBusyStage] = useState('');
  const [progress, setProgress] = useState({ percent: 0, message: 'Ready' });
  const [logs, setLogs] = useState([]);
  const [showLogs, setShowLogs] = useState(false);
  const [showSyncTimeline, setShowSyncTimeline] = useState(true);
  const [appVersion, setAppVersion] = useState(CLOUD_UI_VERSION);
  const [updateState, setUpdateState] = useState({
    status: 'idle',
    version: CLOUD_UI_VERSION,
    sizeLabel: '2.4 MB',
    apiSummary: 'Gemini 3.5 Flash Lite Pool • EC2 Cloud TTS • VoxCPM2 GPU Proxy',
    changelog: DEFAULT_CHANGELOG,
    percent: 0,
    message: '',
  });
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [exportsHistory, setExportsHistory] = useState([]);
  const [playingSegId, setPlayingSegId] = useState(null);
  const [selectedSegIds, setSelectedSegIds] = useState([]);
  const [bulkVoice, setBulkVoice] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [showSeriesMemory, setShowSeriesMemory] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showLaunchSplash, setShowLaunchSplash] = useState(true);
  const [showSrtPanel, setShowSrtPanel] = useState(false);
  const [srtTagMode, setSrtTagMode] = useState('archetype'); // 'archetype' | 'gender' | 'clean'
  const [copiedSrt, setCopiedSrt] = useState(false);
  const [cloudBroadcast, setCloudBroadcast] = useState({ text: '', type: 'info', dismissed: false });

  // Supabase Auth & Cloud Sync state
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [pendingBatchFolder, setPendingBatchFolder] = useState('');
  const [pendingBatchAutoStart, setPendingBatchAutoStart] = useState(false);

  const videoRef = useRef(null);
  const clipAudioRef = useRef(null);
  const settingsDirtyRef = useRef(false);
  const settingsLatestRef = useRef(settings);
  useEffect(() => {
    settingsLatestRef.current = settings;
    if (settingsDirtyRef.current) {
      const t = setTimeout(() => {
        settingsDirtyRef.current = false;
        window.studioAPI?.saveSettings(settingsLatestRef.current);
      }, 250);
      return () => clearTimeout(t);
    }
  }, [settings]);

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

  // Auto-restore Studio project session so clicking Update NEVER loses current video or translated lines!
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STUDIO_SESSION_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved?.videoMeta?.path) {
        setVideoMeta(saved.videoMeta);
        setVideoSrc(saved.videoSrc || '');
        setWorkDir(saved.workDir || '');
        setBgmPath(saved.bgmPath || '');
        setDetectedSourceLang(saved.detectedSourceLang || 'auto');
        if (Array.isArray(saved.segments)) setSegments(saved.segments);
        if (saved.previewDubbedPath) setPreviewDubbedPath(saved.previewDubbedPath);
        if (saved.exportedVideoPath) setExportedVideoPath(saved.exportedVideoPath);
        if (typeof saved.bgmVolume === 'number') setBgmVolume(saved.bgmVolume);
        if (typeof saved.dubVolume === 'number') setDubVolume(saved.dubVolume);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (!videoMeta?.path && (!segments || !segments.length)) return;
        localStorage.setItem(
          STUDIO_SESSION_KEY,
          JSON.stringify({
            videoMeta,
            videoSrc,
            workDir,
            bgmPath,
            detectedSourceLang,
            segments,
            previewDubbedPath,
            exportedVideoPath,
            bgmVolume,
            dubVolume,
            savedAt: Date.now(),
          })
        );
      } catch {}
    }, 450);
    return () => clearTimeout(t);
  }, [videoMeta, videoSrc, workDir, bgmPath, detectedSourceLang, segments, previewDubbedPath, exportedVideoPath, bgmVolume, dubVolume]);

  // Global Harmonic Studio SFX on EVERY button & control across all tabs
  useEffect(() => {
    const onGlobalClick = (e) => {
      const target = e.target?.closest?.('button, input[type="checkbox"], select');
      if (!target || target.disabled) return;
      playSfx('click');
    };
    document.addEventListener('click', onGlobalClick, true);
    return () => document.removeEventListener('click', onGlobalClick, true);
  }, []);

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
        setSettings((prev) => {
          const cloudSettings = prof?.settings && Object.keys(prof.settings).length > 0 ? prof.settings : {};
          const localKeys = Array.isArray(prev.geminiKeys) ? prev.geminiKeys : [];
          const cloudKeys = Array.isArray(cloudSettings.geminiKeys) ? cloudSettings.geminiKeys : [];
          const seen = new Set();
          const mergedKeys = [];
          for (const entry of [...localKeys, ...cloudKeys]) {
            const kv = String(entry?.key || '').trim();
            const em = String(entry?.email || '').trim().toLowerCase();
            const dedupId = kv ? `key:${kv}` : em ? `email:${em}` : entry?.sessionId ? `web:${entry.sessionId}` : '';
            if (!dedupId || seen.has(dedupId)) continue;
            seen.add(dedupId);
            mergedKeys.push(entry);
          }

          // Auto-bind signed-in Google Chrome account into Quota Pool (WEB Shared Pool) if not already present
          const userEmail = String(authedUser?.email || '').trim().toLowerCase();
          if (userEmail && !mergedKeys.some((k) => String(k.email || '').trim().toLowerCase() === userEmail)) {
            const hasActiveKey = mergedKeys.some((k) => k.enabled && (k.key || '').trim());
            const meta = authedUser?.user_metadata || {};
            mergedKeys.unshift({
              id: `gweb_user_${Date.now()}`,
              sessionId: `web_user_${authedUser.id || Date.now()}`,
              type: 'WEB',
              label: meta.full_name || meta.name || userEmail.split('@')[0],
              email: userEmail,
              picture: meta.avatar_url || meta.picture || '',
              tier: 'pro',
              key: '',
              enabled: true,
              status: hasActiveKey ? 'active' : 'untested',
              requests: 0,
              lastError: hasActiveKey ? 'Google Chrome Connected (Shared Pool Active)' : 'Connected — add at least 1 API key',
            });
          }

          const rawModel = cloudSettings.geminiModel || prev.geminiModel;
          const safeModel =
            !rawModel || /^gemini-(1\.|2\.0|2\.5)/.test(String(rawModel))
              ? 'gemini-3.5-flash-lite'
              : rawModel;
          const firstActive = mergedKeys.find((k) => k.enabled && (k.key || '').trim())?.key || '';
          const rawUpdateRepo = String(cloudSettings.updateRepo || prev.updateRepo || '').trim();
          const safeUpdateRepo =
            !rawUpdateRepo || rawUpdateRepo === 'cm5722254-beep/ai-dubber-studio'
              ? 'https://cheathomehomework8.duckdns.org/aidubber-updates'
              : rawUpdateRepo;
          const merged = {
            ...prev,
            ...cloudSettings,
            geminiKeys: mergedKeys,
            geminiApiKey: firstActive,
            geminiModel: safeModel,
            updateRepo: safeUpdateRepo,
          };
          window.studioAPI?.saveSettings(merged);
          if (
            mergedKeys.length !== cloudKeys.length ||
            safeModel !== cloudSettings.geminiModel ||
            safeUpdateRepo !== cloudSettings.updateRepo
          ) {
            saveCloudProfile(authedUser, merged).catch(() => {});
          }
          return merged;
        });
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
        let upgraded = { ...saved };
        // Auto-upgrade legacy retired Gemini text models (e.g. gemini-2.5-flash -> HTTP 404) to active gemini-3.5-flash-lite
        if (!upgraded.geminiModel || /^gemini-(1\.|2\.0|2\.5)/.test(String(upgraded.geminiModel))) {
          upgraded = { ...upgraded, geminiModel: 'gemini-3.5-flash-lite' };
        }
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
        if (!upgraded.executionMode) {
          upgraded = { ...upgraded, executionMode: 'cloud_turbo', separateMode: 'spleeter', useGpuEncoder: true };
        }
        // Upgrade weak 'fast' FFmpeg stereo cut to 0.6s Spleeter Fast AI (zero Chinese vocal bleed!)
        if (upgraded.separateMode === 'fast' && !upgraded.spleeterDefaultUpgraded) {
          upgraded = { ...upgraded, separateMode: 'spleeter', spleeterDefaultUpgraded: true };
        }
        // Auto-migrate legacy GitHub updateRepo to direct EC2 HTTPS Auto-Update Server
        if (!upgraded.updateRepo || upgraded.updateRepo === 'cm5722254-beep/ai-dubber-studio') {
          upgraded = { ...upgraded, updateRepo: 'https://cheathomehomework8.duckdns.org/aidubber-updates' };
        }
        setSettings((prev) => ({ ...prev, ...upgraded }));
        if (JSON.stringify(upgraded) !== JSON.stringify(saved)) api.saveSettings(upgraded);
      }
    });

    const unsub = api.onEngineEvent((evt) => {
      if (evt.type === 'progress') {
        if (evt.percent === 100) {
          if (['tts', 'export', 'merge', 'editor', 'split'].includes(evt.stage)) {
            playSfx('success');
          } else if (['separate', 'transcribe', 'translate', 'cloud'].includes(evt.stage)) {
            playSfx('stepDone');
          }
        }
        setProgress({ percent: evt.percent || 0, message: evt.message || '' });
        if (evt.message) addLog(evt.message);
      } else if (evt.type === 'error') {
        playSfx('error');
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
          settingsDirtyRef.current = true;
          return { ...prev, geminiKeys: nextKeys };
        });
      }
    });

    checkEnvironment();
    api.listBundledVoices?.().then((list) => {
      if (Array.isArray(list)) setBundledVoices(list);
    }).catch(() => {});
    api.listDonghuaVoices?.().then((list) => {
      if (Array.isArray(list)) setDonghuaVoices(list);
    }).catch(() => {});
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
      setPreviewDubbedPath('');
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

  const runSeparate = async (modeOverride) => {
    if (!videoMeta || !window.studioAPI) return null;
    setErrorBanner('');
    setBusyStage('separate');
    const effMode = modeOverride || (settings.separateMode === 'fast' ? 'spleeter' : settings.separateMode || 'spleeter');
    try {
      const res = await window.studioAPI.runEngine('separate', {
        inputPath: videoMeta.path,
        workDir,
        mode: effMode,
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
        glossary: settings.glossary || '',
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

  const buildDubbedPreview = async (inputSegments, bgmOverride) => {
    const segs = inputSegments || segments;
    if (!videoMeta || !segs.some((s) => !!s.audioPath) || !window.studioAPI) return null;
    try {
      setProgress({ percent: 96, message: 'Preparing instant Khmer dubbed video preview...' });
      const res = await window.studioAPI.runEngine('build_preview', {
        inputPath: videoMeta.path,
        workDir,
        segments: segs,
        bgmPath: bgmOverride !== undefined ? bgmOverride : bgmPath,
        bgmVolume,
        dubVolume,
        voiceReverb: settings.voiceReverb || 'cinema_room',
        separateMode: settings.separateMode || 'spleeter',
      });
      if (res?.previewPath) {
        setPreviewDubbedPath(res.previewPath);
        setPreviewMode('dubbed');
        addLog('Instant Khmer dubbed preview ready — click Play to watch & listen before exporting!');
        return res.previewPath;
      }
    } catch (err) {
      addLog(`Preview build note: ${err.message}`);
    }
    return null;
  };

  const runGenerateVoices = async (inputSegments, bgmOverride) => {
    const segs = inputSegments || segments;
    if (!segs.length || !window.studioAPI) return null;
    setErrorBanner('');
    setBusyStage('tts');
    try {
      const res = await window.studioAPI.runEngine('tts_generate', {
        inputPath: videoMeta?.path || '',
        workDir,
        segments: segs,
        defaultVoice: settings.defaultVoice,
        clonedVoices: settings.clonedVoices || [],
        voxcpm2ServerUrl: settings.voxcpm2ServerUrl || '',
        expressiveActing: settings.expressiveActing !== false,
        autoSync: settings.autoSync,
        maxSpeed: settings.maxSpeed,
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        strictMode: true,
      });
      const outSegs = res.segments || segs;
      setSegments(outSegs);
      // Automatically build & load the Khmer-dubbed video preview into the player!
      await buildDubbedPreview(outSegs, bgmOverride);
      setProgress({ percent: 100, message: 'Khmer dubbed preview loaded! Press Play to listen, then click Export MP4.' });
      return outSegs;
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
        inputPath: videoMeta?.path || '',
        workDir,
        segments: [seg],
        defaultVoice: settings.defaultVoice,
        clonedVoices: settings.clonedVoices || [],
        voxcpm2ServerUrl: settings.voxcpm2ServerUrl || '',
        expressiveActing: settings.expressiveActing !== false,
        autoSync: settings.autoSync,
        maxSpeed: settings.maxSpeed,
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        strictMode: true,
      });
      const updatedSeg = res.segments?.[0];
      if (updatedSeg) {
        const nextSegs = segments.map((s) => (s.id === seg.id ? updatedSeg : s));
        setSegments(nextSegs);
        await buildDubbedPreview(nextSegs);
      }
    } catch (err) {
      setErrorBanner(`Line #${seg.id} synthesis failed: ${err.message}`);
    } finally {
      setBusyStage('');
    }
  };

  const toggleSelectSeg = (id) => {
    setSelectedSegIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllSegs = () => {
    if (selectedSegIds.length === segments.length && segments.length > 0) {
      setSelectedSegIds([]);
    } else {
      setSelectedSegIds(segments.map((s) => s.id));
    }
  };

  const selectSpeakerSegs = (speakerId) => {
    if (!speakerId) return;
    const spkIds = segments.filter((s) => s.speakerId === speakerId).map((s) => s.id);
    const allAlready = spkIds.length > 0 && spkIds.every((id) => selectedSegIds.includes(id));
    if (allAlready) {
      setSelectedSegIds((prev) => prev.filter((id) => !spkIds.includes(id)));
    } else {
      setSelectedSegIds((prev) => Array.from(new Set([...prev, ...spkIds])));
    }
  };

  const applyVoiceToSelected = (voiceId) => {
    const chosen = voiceId || bulkVoice || donghuaVoices[0]?.id || settings.defaultVoice;
    if (!chosen || !segments.length) return null;
    const idSet = new Set(selectedSegIds.length > 0 ? selectedSegIds : segments.map((s) => s.id));
    const nextSegs = segments.map((s) => (idSet.has(s.id) ? { ...s, voice: chosen } : s));
    setSegments(nextSegs);
    addLog(`Updated character voice to "${chosen}" on ${idSet.size} line(s).`);
    return { nextSegs, idSet };
  };

  const runRegenSelected = async (applyNewVoiceFirst = false) => {
    if (!window.studioAPI || !segments.length) return;
    let workingSegs = segments;
    let targetIdSet = new Set(selectedSegIds.length > 0 ? selectedSegIds : segments.map((s) => s.id));
    if (applyNewVoiceFirst) {
      const chosen = bulkVoice || donghuaVoices[0]?.id || settings.defaultVoice;
      if (chosen) {
        workingSegs = segments.map((s) => (targetIdSet.has(s.id) ? { ...s, voice: chosen } : s));
        setSegments(workingSegs);
        addLog(`Swapped voice to "${chosen}" & regenerating ${targetIdSet.size} line(s)...`);
      }
    }
    const targetSegs = workingSegs.filter((s) => targetIdSet.has(s.id));
    if (!targetSegs.length) return;

    setErrorBanner('');
    setBusyStage('tts');
    try {
      const res = await window.studioAPI.runEngine('tts_generate', {
        inputPath: videoMeta?.path || '',
        workDir,
        segments: targetSegs,
        defaultVoice: settings.defaultVoice,
        clonedVoices: settings.clonedVoices || [],
        voxcpm2ServerUrl: settings.voxcpm2ServerUrl || '',
        expressiveActing: settings.expressiveActing !== false,
        autoSync: settings.autoSync,
        maxSpeed: settings.maxSpeed,
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        strictMode: true,
      });
      const updatedMap = new Map((res.segments || []).map((u) => [u.id, u]));
      const mergedSegs = workingSegs.map((s) => updatedMap.get(s.id) || s);
      setSegments(mergedSegs);
      await buildDubbedPreview(mergedSegs);
      setProgress({
        percent: 100,
        message: `Regenerated ${targetSegs.length} line(s) & refreshed dubbed preview!`,
      });
    } catch (err) {
      setErrorBanner(`Regenerate failed: ${err.message}`);
    } finally {
      setBusyStage('');
    }
  };

  const resolveVoiceForGender = (gender, voiceOptOverride = null) => {
    const opt = voiceOptOverride || settings.defaultVoice;
    const isFemale = String(gender || '').toLowerCase().startsWith('f');
    if (opt === 'auto:donghua-cast') {
      return isFemale ? 'dh:dh_empress_lady' : 'dh:dh_epic_narrator';
    }
    if (opt === 'auto:km-KH') {
      return isFemale ? 'km-KH-SreymomNeural' : 'km-KH-PisethNeural';
    }
    if (opt === 'km-KH-PisethNeural') return 'km-KH-PisethNeural';
    if (opt === 'km-KH-SreymomNeural') return 'km-KH-SreymomNeural';
    if (opt === 'auto:clone-original') return 'auto:clone-original';
    if (opt === 'auto:km-KH-drama') {
      return isFemale ? 'char:km_heroine_female' : 'char:km_hero_male';
    }
    if (opt === 'auto:en-US') {
      return isFemale ? 'en-US-AriaNeural' : 'en-US-AndrewNeural';
    }
    if (opt === 'auto:voxcpm2-cast') {
      const pool = (bundledVoices || []).filter((v) =>
        isFemale ? String(v.gender || '').toLowerCase().startsWith('f') : !String(v.gender || '').toLowerCase().startsWith('f')
      );
      if (pool.length) return pool[0].id;
    }
    return isFemale ? 'km-KH-SreymomNeural' : 'km-KH-PisethNeural';
  };

  const enforceVoiceOptionIsolation = (segs, optionId) => {
    if (!Array.isArray(segs) || !segs.length) return segs || [];
    const opt = String(optionId || settings.defaultVoice || '');
    if (opt === 'km-KH-PisethNeural' || opt === 'km-KH-SreymomNeural' || opt === 'auto:clone-original') {
      return segs.map((s) => ({ ...s, voice: opt }));
    }
    if (opt === 'auto:km-KH') {
      return segs.map((s) => {
        const isFem = String(s.gender || '').toLowerCase().startsWith('f');
        return { ...s, voice: isFem ? 'km-KH-SreymomNeural' : 'km-KH-PisethNeural' };
      });
    }
    if (opt === 'auto:donghua-cast') {
      return segs.map((s) => {
        const isFem = String(s.gender || '').toLowerCase().startsWith('f');
        return { ...s, voice: isFem ? 'dh:dh_empress_lady' : 'dh:dh_epic_narrator' };
      });
    }
    if (opt === 'auto:en-US') {
      return segs.map((s) => {
        const isFem = String(s.gender || '').toLowerCase().startsWith('f');
        return { ...s, voice: isFem ? 'en-US-AriaNeural' : 'en-US-AndrewNeural' };
      });
    }
    if (opt === 'auto:km-KH-drama') {
      return segs.map((s) => {
        if (String(s.voice || '').startsWith('char:km_')) return s;
        const isFem = String(s.gender || '').toLowerCase().startsWith('f');
        return { ...s, voice: isFem ? 'char:km_heroine_female' : 'char:km_hero_male' };
      });
    }
    if (opt === 'auto:voxcpm2-cast') {
      const mPool = (bundledVoices || []).filter((v) => !String(v.gender || '').toLowerCase().startsWith('f'));
      const fPool = (bundledVoices || []).filter((v) => String(v.gender || '').toLowerCase().startsWith('f'));
      const spkMap = new Map();
      let mIdx = 0;
      let fIdx = 0;
      return segs.map((s) => {
        const spk = s.speakerId || `S${s.id}`;
        const isFem = String(s.gender || '').toLowerCase().startsWith('f');
        if (!spkMap.has(spk)) {
          const pool = isFem ? fPool : mPool;
          const picked = pool.length ? pool[(isFem ? fIdx++ : mIdx++) % pool.length].id : (isFem ? 'km-KH-SreymomNeural' : 'km-KH-PisethNeural');
          spkMap.set(spk, picked);
        }
        return { ...s, voice: spkMap.get(spk) };
      });
    }
    return segs;
  };

  const toggleCharacterGender = (speakerId) => {
    if (!speakerId) return;
    setSegments((prev) => {
      const sample = prev.find((s) => (s.speakerId || 'S1') === speakerId);
      const currentFemale = String(sample?.gender || '').toLowerCase().startsWith('f');
      const nextGender = currentFemale ? 'male' : 'female';
      const nextVoice = resolveVoiceForGender(nextGender);
      return prev.map((s) =>
        (s.speakerId || 'S1') === speakerId
          ? {
              ...s,
              gender: nextGender,
              voice: nextVoice,
              genderConfidence: 1.0,
              genderUncertain: false,
              manualGenderLocked: true,
            }
          : s
      );
    });
    playSfx('click');
  };

  const toggleLineGender = (segId) => {
    setSegments((prev) =>
      prev.map((s) => {
        if (s.id !== segId) return s;
        const nextGender = String(s.gender || '').toLowerCase().startsWith('f') ? 'male' : 'female';
        return {
          ...s,
          gender: nextGender,
          voice: resolveVoiceForGender(nextGender),
          genderConfidence: 1.0,
          genderUncertain: false,
          manualGenderLocked: true,
        };
      })
    );
    playSfx('click');
  };

  const runReanalyzeGenders = async () => {
    if (!window.studioAPI || !segments.length) return;
    setErrorBanner('');
    setBusyStage('transcribe');
    setProgress({
      percent: 15,
      message: uiLang === 'km' ? 'កំពុងវិភាគបែងចែកតួអង្គប្រុស/ស្រី...' : 'Re-analyzing male/female speakers...',
    });
    try {
      const res = await window.studioAPI.runEngine('reanalyze_genders', {
        inputPath: videoMeta?.path || '',
        workDir,
        segments,
        defaultVoice: settings.defaultVoice,
      });
      const updated = res?.segments || [];
      if (updated.length) {
        const manualMap = new Map(segments.filter((s) => s.manualGenderLocked).map((s) => [s.id, s]));
        const merged = updated.map((u) => {
          const locked = manualMap.get(u.id);
          return locked
            ? {
                ...u,
                gender: locked.gender,
                voice: locked.voice,
                genderConfidence: 1.0,
                genderUncertain: false,
                manualGenderLocked: true,
              }
            : u;
        });
        setSegments(merged);
        const chars = res?.characters || [];
        addLog(`Gender re-analysis complete: ${chars.length} character(s) detected`);
        setProgress({
          percent: 100,
          message:
            uiLang === 'km'
              ? `បែងចែកតួអង្គរួចរាល់ (${chars.length} តួអង្គ)`
              : `Re-analyzed ${chars.length} speaker(s) — manual edits preserved`,
        });
        playSfx('success');
      }
    } catch (err) {
      setErrorBanner(`Gender re-analysis failed: ${err.message}`);
    } finally {
      setBusyStage('');
    }
  };

  const enforceDonghuaTwoVoiceLock = (segs, defaultVoice) => {
    if (defaultVoice !== 'auto:donghua-cast' || !Array.isArray(segs)) return segs || [];
    return segs.map((s) => {
      const g = String(s.gender || s.speakerGender || '').toLowerCase();
      const v = String(s.voice || '');
      const isFemale =
        g.startsWith('f') ||
        v.includes('empress') ||
        v.includes('sweet') ||
        v.includes('ma_f') ||
        v.includes('princess') ||
        v.includes('Sreymom');
      return { ...s, voice: isFemale ? 'dh:dh_empress_lady' : 'dh:dh_epic_narrator' };
    });
  };

  const runCloudAnalyze = async () => {
    if (!videoMeta || !window.studioAPI) return null;
    setErrorBanner('');
    setBusyStage('transcribe');
    try {
      const res = await window.studioAPI.runEngine('cloud_analyze', {
        inputPath: videoMeta.path,
        workDir,
        targetLang: settings.targetLang,
        dialogueStyle: settings.dialogueStyle || 'drama',
        defaultVoice: settings.defaultVoice,
        visionFaceOcr: settings.visionFaceOcr !== false,
        glossary: settings.glossary || '',
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        geminiModel: settings.geminiModel,
      });
      const lang = res.detectedLanguage || 'auto';
      const lockedSegs = enforceVoiceOptionIsolation(res.segments || [], settings.defaultVoice);
      setDetectedSourceLang(lang);
      setSegments(lockedSegs);
      return { segments: lockedSegs, detectedLanguage: lang };
    } catch (err) {
      addLog(`Cloud Turbo fallback note: ${err.message}`);
      return null;
    } finally {
      setBusyStage('');
    }
  };

  const runAutoDubAll = async () => {
    if (!videoMeta) return;
    setErrorBanner('');
    const execMode = settings.executionMode || 'cloud_turbo';
    const hasGeminiKey =
      !!(settings.geminiApiKey || '').trim() ||
      (Array.isArray(settings.geminiKeys) && settings.geminiKeys.some((k) => k.enabled && (k.key || '').trim()));
    try {
      const needCleanVocals = settings.defaultVoice === 'auto:clone-original';
      const sepBgm = await runSeparate(
        needCleanVocals
          ? 'spleeter'
          : settings.separateMode === 'ai'
          ? 'ai'
          : 'spleeter'
      );

      let translated = null;
      if ((execMode === 'cloud_turbo' || execMode === 'cloud_hq') && hasGeminiKey) {
        const cloudRes = await runCloudAnalyze();
        if (cloudRes?.segments?.length) {
          translated = cloudRes.segments;
        }
      }

      if (!translated) {
        const trRes = await runTranscribe();
        const transcribed = trRes?.segments || [];
        if (!transcribed.length) {
          setErrorBanner('No speech detected in this video.');
          return;
        }
        translated = await runTranslate(transcribed, trRes?.detectedLanguage);
      }

      await runGenerateVoices(translated, sepBgm);
      setProgress({
        percent: 100,
        message: `All steps complete (${translated.length} lines) — Khmer preview ready to watch & listen!`,
      });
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
    const effSepMode = settings.separateMode || 'spleeter';
    try {
      const res = await window.studioAPI.runEngine('export', {
        inputPath: videoMeta.path,
        outputPath: outPath,
        workDir,
        segments,
        bgmPath,
        bgmVolume,
        dubVolume,
        voiceReverb: settings.voiceReverb || 'cinema_room',
        burnSubtitles,
        exportSrt,
        subtitleStyle: settings.subtitleStyle,
        videoEffects: settings.videoEffects,
        branding: settings.branding,
        autoCleanTemp: settings.autoCleanTemp !== false,
        separateMode: effSepMode,
        fastBgm: effSepMode === 'fast',
        useGpuEncoder: settings.useGpuEncoder !== false,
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
      clonedVoices: settings.clonedVoices || [],
      voxcpm2ServerUrl: settings.voxcpm2ServerUrl || '',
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

  const handleAutoFixOverlaps = () => {
    setSegments((prev) => {
      const sorted = [...prev].sort((a, b) => Number(a.start || 0) - Number(b.start || 0));
      let prevEnd = 0;
      return sorted.map((s) => {
        let st = Math.max(0, Number(s.start || 0));
        const dur = Math.max(0.2, Number(s.end || st + 1) - st);
        if (prevEnd > 0 && st < prevEnd + 0.05) {
          st = Number((prevEnd + 0.05).toFixed(2));
        }
        const en = Number((st + dur).toFixed(2));
        prevEnd = en;
        return { ...s, start: st, end: en };
      });
    });
    addLog('Auto-Fixed all overlapping dialogue timings (50ms clean breath gap).');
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
    setSegments((prev) => {
      const dv = settings.defaultVoice;
      if (dv === 'auto:donghua-cast') {
        // STRICT CURATED 6-VOICE DONGHUA CAST (4 Male + 2 Female — exact role lock!)
        const malePool = ['dh:dh_ma_m04', 'dh:dh_epic_narrator', 'dh:dh_ma_m08', 'dh:dh_ma_m02'];
        const femalePool = ['dh:dh_empress_lady', 'dh:dh_sweet_maiden'];
        const spkMap = new Map();
        const used = new Set();
        return prev.map((s) => {
          const g = s.gender === 'female' ? 'female' : 'male';
          const role = String(s.speakerRole || '').toLowerCase();
          const spk = s.speakerId || `${g === 'female' ? 'F' : 'M'}_${role || '1'}`;
          if (!spkMap.has(spk)) {
            let pick = '';
            if (g === 'male') {
              if (role.includes('monk') || role.includes('elder')) pick = 'dh:dh_ma_m02';
              else if (role.includes('narrator') || role.includes('boss') || role.includes('villain')) pick = 'dh:dh_epic_narrator';
              else if (role.includes('young') || role.includes('friend') || role.includes('servant') || role.includes('child')) pick = 'dh:dh_ma_m08';
              else pick = malePool.find((id) => !used.has(id)) || malePool[0];
            } else {
              if (role.includes('friend') || role.includes('sweet') || role.includes('child')) pick = 'dh:dh_sweet_maiden';
              else pick = femalePool.find((id) => !used.has(id)) || femalePool[0];
            }
            used.add(pick);
            spkMap.set(spk, pick);
          }
          return { ...s, voice: spkMap.get(spk) };
        });
      }
      if (dv === 'auto:voxcpm2-cast' && bundledVoices.length > 0) {
        const pool = bundledVoices;
        const spkMap = new Map();
        const used = new Set();
        return prev.map((s) => {
          const g = s.gender === 'female' ? 'female' : 'male';
          const spk = s.speakerId || `${g === 'female' ? 'F' : 'M'}_${s.speakerRole || '1'}`;
          if (!spkMap.has(spk)) {
            const pick =
              pool.find((vp) => vp.gender === g && !used.has(vp.id)) ||
              pool.find((vp) => vp.gender === g) ||
              pool[0];
            if (pick) {
              used.add(pick.id);
              spkMap.set(spk, pick.id);
            }
          }
          return { ...s, voice: spkMap.get(spk) || s.voice };
        });
      }
      if (dv === 'auto:km-KH-drama') {
        // STRICT ISOLATION: Auto 9 Drama Characters uses ONLY the 9 char:km_* system voices (1 character = 1 unique voice!)
        const malePool = ['char:km_hero_male', 'char:km_boss_deep', 'char:km_young_prince', 'char:km_narrator', 'char:km_elder_male'];
        const femalePool = ['char:km_heroine_female', 'char:km_sweet_girl', 'char:km_elder_female', 'char:km_child'];
        const spkMap = new Map();
        const used = new Set();
        return prev.map((s) => {
          const g = s.gender === 'female' ? 'female' : 'male';
          const spk = s.speakerId || `${g === 'female' ? 'F' : 'M'}_${s.speakerRole || '1'}`;
          if (!spkMap.has(spk)) {
            const pool = g === 'female' ? femalePool : malePool;
            const pick = pool.find((id) => !used.has(id)) || pool[0];
            used.add(pick);
            spkMap.set(spk, pick);
          }
          return { ...s, voice: spkMap.get(spk) };
        });
      }
      return prev.map((s) => {
        if (dv === 'auto:km-KH') {
          return { ...s, voice: s.gender === 'female' ? 'km-KH-SreymomNeural' : 'km-KH-PisethNeural' };
        }
        if (dv === 'auto:en-US') {
          return { ...s, voice: s.gender === 'female' ? 'en-US-AriaNeural' : 'en-US-AndrewNeural' };
        }
        return { ...s, voice: dv };
      });
    });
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
  const uiLang = settings.uiLang === 'km' ? 'km' : 'en';
  const t = (key) => getUiText(uiLang, key);
  const setUiLang = (lang) => handleSaveSettings({ ...settings, uiLang: lang === 'km' ? 'km' : 'en' });
  const dubbedPlayablePath = exportedVideoPath || previewDubbedPath;
  const activeVideoUrl =
    previewMode === 'dubbed' && dubbedPlayablePath
      ? window.studioAPI?.mediaUrl(dubbedPlayablePath)
      : videoSrc;
  const activeKeyCount = (settings.geminiKeys || []).filter((k) => k.enabled && k.key).length;
  const hasVoxServer = Boolean((settings.voxcpm2ServerUrl || '').trim());

  useEffect(() => {
    configureSfx({
      enabled: settings.uiSoundEnabled !== false,
      theme: settings.uiSoundTheme || 'crystal',
      volume: Number(settings.uiSoundVolume ?? 0.45),
    });
  }, [settings.uiSoundEnabled, settings.uiSoundTheme, settings.uiSoundVolume]);

  // Global crisp button click sound across all tabs and controls
  useEffect(() => {
    const onGlobalClick = (e) => {
      const btn = e.target?.closest?.('button, [role="button"], select');
      if (!btn || btn.disabled) return;
      playSfx('click');
    };
    window.addEventListener('pointerdown', onGlobalClick, { passive: true });
    return () => window.removeEventListener('pointerdown', onGlobalClick);
  }, []);

  const checkCloudHotUpdate = async (silent = false) => {
    if (!silent) {
      setUpdateState((prev) => ({ ...prev, status: 'checking', message: 'កំពុងពិនិត្យមើល Version ថ្មីពី Cloud Server...' }));
    }
    try {
      const resp = await fetch(`${CLOUD_VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const remoteVer = String(data?.version || '').trim();
      const sizeLabel = String(data?.sizeLabel || '2.4 MB').trim();
      const apiSummary = String(
        data?.apiSummary || 'Gemini 3.5 Flash Lite Pool • EC2 Cloud TTS • VoxCPM2 GPU Proxy'
      ).trim();
      const changelog =
        Array.isArray(data?.changelog) && data.changelog.length > 0
          ? data.changelog
          : data?.notes
          ? [String(data.notes)]
          : DEFAULT_CHANGELOG;

      if (remoteVer && remoteVer !== CLOUD_UI_VERSION) {
        setUpdateState({
          status: 'hot-available',
          version: remoteVer,
          sizeLabel,
          apiSummary,
          changelog,
          percent: 0,
          message: String(data?.notes || ''),
        });
        // NEVER auto-popup the update modal during background/silent checks so it NEVER interrupts active work!
        if (!silent) {
          setShowUpdateModal(true);
          playSfx('notify');
        }
        return true;
      }
      if (!silent) {
        setUpdateState({
          status: 'uptodate',
          version: CLOUD_UI_VERSION,
          sizeLabel,
          apiSummary,
          changelog,
          percent: 100,
          message: '',
        });
      }
      return false;
    } catch {
      if (!silent) {
        setUpdateState((prev) => ({
          ...prev,
          status: 'uptodate',
          version: CLOUD_UI_VERSION,
          changelog: prev.changelog?.length ? prev.changelog : DEFAULT_CHANGELOG,
          percent: 100,
          message: '',
        }));
      }
      return false;
    }
  };

  useEffect(() => {
    const api = window.studioAPI;
    setAppVersion(CLOUD_UI_VERSION);
    const unsub = api?.onUpdateEvent
      ? api.onUpdateEvent((evt) => {
          if (evt.status === 'available' || evt.status === 'downloading' || evt.status === 'downloaded') {
            setUpdateState((prev) => ({ ...prev, ...evt }));
            // Keep update notification quiet on the Sidebar button — never interrupt active work with a popup!
          }
        })
      : null;

    // Instant lightweight 1-second Cloud OTA check (no 450MB .exe reinstall!)
    const initCheckId = setTimeout(() => {
      checkCloudHotUpdate(true);
    }, 3000);
    const pollId = setInterval(() => {
      checkCloudHotUpdate(true);
    }, 5 * 60 * 1000);
    return () => {
      unsub && unsub();
      clearTimeout(initCheckId);
      clearInterval(pollId);
    };
  }, []);

  // Live EC2 Heartbeat & Global Admin Broadcast Receiver
  useEffect(() => {
    const pingCloud = async () => {
      try {
        const resp = await fetch(`${EC2_API_BASE}/api/ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: user?.email || 'guest@local',
            name: user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Guest',
            version: CLOUD_UI_VERSION,
          }),
        });
        if (!resp.ok) return;
        const data = await resp.json();
        const ann = String(data?.announcement || '').trim();
        setCloudBroadcast((prev) => ({
          text: ann,
          type: String(data?.announcementType || 'info'),
          dismissed: ann === prev.text ? prev.dismissed : false,
        }));
      } catch {}
    };
    const t0 = setTimeout(pingCloud, 2000);
    const iv = setInterval(pingCloud, 60000);
    return () => {
      clearTimeout(t0);
      clearInterval(iv);
    };
  }, [user]);

  const handleCheckUpdate = async () => {
    await checkCloudHotUpdate(false);
  };

  const handleApplyHotUpdate = () => {
    if (isBusy) {
      setErrorBanner(
        uiLang === 'km'
          ? 'កំពុងមានការងារបកប្រែ/បញ្ចូលសំឡេងកំពុងដំណើរការ! សូមរង់ចាំឱ្យចប់សិន មុននឹងចុច Update។'
          : 'A dubbing or export job is currently running. Please wait for it to finish before updating.'
      );
      return;
    }
    playSfx('success');
    setUpdateState((prev) => ({
      ...prev,
      status: 'downloading',
      percent: 45,
      message: uiLang === 'km' ? 'កំពុងរក្សាទុកការងារ និងទាញយក Version ថ្មី...' : 'Saving session & applying update...',
    }));
    setTimeout(() => {
      setUpdateState((prev) => ({ ...prev, percent: 100 }));
      const ver = encodeURIComponent(updateState.version || Date.now());
      if (window.location.href.startsWith('http')) {
        const base = window.location.href.split('?')[0];
        window.location.replace(`${base}?v=${ver}&t=${Date.now()}`);
      } else {
        window.location.reload();
      }
    }, 550);
  };

  const handleDownloadUpdate = async () => {
    setUpdateState((prev) => ({ ...prev, status: 'downloading', percent: 0, message: 'Starting download...' }));
    await window.studioAPI?.downloadUpdate?.();
  };

  const handleInstallUpdate = async () => {
    await window.studioAPI?.installUpdateNow?.();
  };

  const navGroups = [
    {
      label: t('navGroups.workflow'),
      items: [
        { id: 'studio', label: t('nav.studio'), icon: Clapperboard },
        { id: 'batch', label: t('nav.batch'), icon: FolderOpen },
        { id: 'recap', label: uiLang === 'km' ? 'សង្ខេបរឿង AI' : 'AI Viral Recap', icon: Sparkles },
        { id: 'editor', label: t('nav.editor'), icon: Film },
        { id: 'tools', label: t('nav.tools'), icon: Scissors },
        { id: 'queue', label: t('nav.queue'), icon: Layers, badge: exportsHistory.length || null },
      ],
    },
    {
      label: t('navGroups.creative'),
      items: [
        { id: 'voices', label: t('nav.voices'), icon: AudioWaveform, badge: (bundledVoices.length + donghuaVoices.length) ? `${bundledVoices.length + donghuaVoices.length + (settings.clonedVoices || []).length}` : null },
        { id: 'visual', label: t('nav.visual'), icon: SlidersHorizontal },
        { id: 'poster', label: t('nav.poster'), icon: Sparkles },
        { id: 'favorites', label: t('nav.favorites'), icon: Star, badge: favorites.length || null },
      ],
    },
    {
      label: t('navGroups.system'),
      items: [
        { id: 'pool', label: t('nav.pool'), icon: KeyRound, badge: activeKeyCount || null },
        { id: 'settings', label: t('nav.settings'), icon: SettingsIcon },
        { id: 'admin', label: uiLang === 'km' ? 'Admin Control' : 'Admin Control', icon: ShieldCheck },
        { id: 'about', label: t('nav.about'), icon: HelpCircle },
      ],
    },
  ];

  const activeThemeStyle = settings.themeStyle || 'christmas';
  const activeThemeObj = getThemeStyle(activeThemeStyle);

  return (
    <div className={`xmas-theme theme-${activeThemeStyle} h-screen w-screen flex flex-col studio-shell-bg text-zinc-100 select-none overflow-hidden relative`}>
      {/* Real Theme Illustrated Wallpaper Backdrop */}
      <ThemeWallpaperBackdrop
        themeStyle={activeThemeStyle}
        customBgUrl={settings.themeCustomBg || ''}
        bgOpacity={settings.themeBgOpacity ?? 0.42}
        paused={!!busyStage || showLaunchSplash}
      />
      {/* Global 3-Layer Drifting Celestial Cloud Animation (Auto-Pauses on launch & during dubbing/export) */}
      <CelestialCloudLayer
        isDark={settings.theme !== 'light'}
        enabled={settings.christmasSnow !== false}
        paused={!!busyStage || showLaunchSplash}
      />
      {/* Interactive 3D Cinematic Feature Showcase Reel on Startup (or Replay) */}
      {showLaunchSplash && (
        <Cinematic3DLaunchShowcase
          themeStyle={activeThemeStyle}
          customBgUrl={settings.themeCustomBg || ''}
          appLogo={appLogo}
          uiLang={uiLang}
          onEnterFeature={(tabId) => {
            setShowLaunchSplash(false);
            setActiveTab(tabId);
          }}
          onClose={() => setShowLaunchSplash(false)}
        />
      )}
      {/* 24fps Ultra-Light Theme Ambient Effects (Auto-Pauses on launch & while Dubbing/Exporting) */}
      <ThemeCanvasOverlay
        themeStyle={activeThemeStyle}
        animationMode={settings.themeAnimationMode || 'auto'}
        enabled={settings.christmasSnow !== false}
        paused={!!busyStage || showLaunchSplash}
      />
      {/* Dynamic Theme Top Garland Bar */}
      <ThemeTopGarland themeStyle={activeThemeStyle} />
      {/* Unified Frameless Global Header with Live Status Pills */}
      <header className="h-11 border-b border-zinc-800/80 bg-[#09090b]/95 flex items-center justify-between px-4 app-drag shrink-0 relative z-10">
        <div className="flex items-center gap-2 app-no-drag">
          <img src={appLogo} alt="AI Dubber Studio" className="w-6 h-6 rounded-lg object-cover ring-1 ring-amber-400/50 shadow-sm" />
          <span className="text-xs font-bold tracking-tight text-zinc-100">{t('appTitle')}</span>
          <button
            type="button"
            onClick={() => {
              setShowThemePicker(true);
              playSfx('click');
            }}
            title={uiLang === 'km' ? 'ចុចដើម្បីប្តូរ Theme Style (ណូអែល, ចូលឆ្នាំខ្មែរ, អុំទូក, ដុងហ័រ...)' : 'Click to switch Theme Style'}
            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border border-indigo-500/35 cursor-pointer transition-colors"
          >
            <Palette className="w-2.5 h-2.5 text-indigo-300" />
            <span>{activeThemeObj.badge}</span>
          </button>
          <button
            onClick={() => {
              setShowUpdateModal(true);
              handleCheckUpdate(settings.updateRepo);
            }}
            title={uiLang === 'km' ? 'ចុចដើម្បីពិនិត្យមើល Version ថ្មី (Auto-Update)' : 'Click to check for updates'}
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border border-indigo-500/30 cursor-pointer transition-colors flex items-center gap-1"
          >
            <span>v{appVersion}</span>
            {updateState.status === 'checking' && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
          </button>
          {updateState.status === 'available' && (
            <button
              onClick={handleDownloadUpdate}
              title={`Click to download v${updateState.version}`}
              className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-[10px] font-semibold text-emerald-200 flex items-center gap-1 cursor-pointer animate-pulse"
            >
              <Download className="w-3 h-3" /> Update v{updateState.version}
            </button>
          )}
          {updateState.status === 'downloading' && (
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-[10px] font-mono text-indigo-200 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" /> {updateState.percent || 0}%
            </span>
          )}
          {updateState.status === 'downloaded' && (
            <button
              onClick={handleInstallUpdate}
              className="px-2.5 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-[10px] font-bold text-white flex items-center gap-1 cursor-pointer shadow-sm"
            >
              <RefreshCw className="w-3 h-3" /> Restart &amp; Install v{updateState.version}
            </button>
          )}
        </div>

        {/* Global Quick-Jump Live Status Pills (Always visible from any tab!) */}
        <div className="hidden lg:flex items-center gap-1.5 app-no-drag">
          <button
            onClick={() => setActiveTab('settings')}
            title="Switch Cloud Turbo / Offline Mode"
            className="px-2.5 py-1 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-medium text-zinc-300 flex items-center gap-1.5 cursor-pointer"
          >
            <Zap className="w-3 h-3 text-amber-400" />
            <span>{settings.executionMode === 'local' ? 'Local CPU' : 'Cloud Turbo'}</span>
            {envInfo?.gpuEncoder?.isGpu && (
              <span className="text-emerald-400 border-l border-zinc-700 pl-1.5">{envInfo.gpuEncoder.label}</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('voices')}
            title={hasVoxServer ? `VoxCPM2 Connected: ${settings.voxcpm2ServerUrl}` : 'Connect Colab Free GPU or NVIDIA VoxCPM2 Server'}
            className={`px-2.5 py-1 rounded-full border text-[10px] font-medium flex items-center gap-1.5 cursor-pointer ${
              hasVoxServer
                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-800 text-zinc-400'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${hasVoxServer ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'}`} />
            <span>{hasVoxServer ? 'VoxCPM2 GPU Live' : 'VoxCPM2: Fast Mode'}</span>
          </button>

          <button
            onClick={() => handleSaveSettings({ ...settings, visionFaceOcr: settings.visionFaceOcr === false })}
            title="Toggle Vision Face & Subtitle OCR Scan (sees speaking character faces & reads on-screen subtitles)"
            className={`px-2.5 py-1 rounded-full border text-[10px] font-medium flex items-center gap-1.5 cursor-pointer ${
              settings.visionFaceOcr !== false
                ? 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-500/35 text-indigo-300'
                : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-800 text-zinc-400'
            }`}
          >
            <ScanFace className="w-3 h-3" />
            <span>{settings.visionFaceOcr !== false ? 'Face + OCR: ON' : 'Face + OCR: OFF'}</span>
          </button>

          <button
            onClick={() => setShowThemePicker(true)}
            title={uiLang === 'km' ? 'ជ្រើសរើស Theme Style & Effect' : 'Choose Theme Style & Effect'}
            className="px-2 py-1 rounded-full border bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-500/35 text-indigo-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Palette className="w-3 h-3" />
            <span>Theme</span>
          </button>

          <button
            onClick={() => {
              const next = settings.uiSoundEnabled === false;
              handleSaveSettings({ ...settings, uiSoundEnabled: next });
              if (next) playSfx('notify');
            }}
            title={settings.uiSoundEnabled !== false ? 'UI Sound Effects: ON (Click to mute)' : 'UI Sound Effects: OFF (Click to enable)'}
            className={`px-2 py-1 rounded-full border text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
              settings.uiSoundEnabled !== false
                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-800 text-zinc-500'
            }`}
          >
            {settings.uiSoundEnabled !== false ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            <span>{settings.uiSoundEnabled !== false ? 'SFX' : 'Mute'}</span>
          </button>

          <button
            onClick={() => setActiveTab('pool')}
            title="Manage Gemini API Keys"
            className="px-2.5 py-1 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-medium text-zinc-300 flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3 h-3 text-violet-400" />
            <span>{activeKeyCount} Keys</span>
          </button>
        </div>

        {/* Language EN/KH + Theme Toggle + Windows Titlebar Overlay Spacer */}
        <div className="flex items-center gap-2 pr-36 app-no-drag">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-semibold">
            <button
              onClick={() => setUiLang('en')}
              className={`px-2 py-0.5 rounded-md cursor-pointer ${
                uiLang === 'en'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              EN
            </button>
            <button
              onClick={() => setUiLang('km')}
              className={`px-2 py-0.5 rounded-md cursor-pointer ${
                uiLang === 'km'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              KH
            </button>
          </div>
          <EclipseThemeToggle
            isDark={settings.theme !== 'light'}
            onToggle={() => {
              toggleTheme();
              playSfx('toggle');
            }}
            title={
              settings.theme === 'light'
                ? uiLang === 'km' ? 'ប្តូរទៅពេលយប់ (Dark Mode)' : 'Switch to Night Mode'
                : uiLang === 'km' ? 'ប្តូរទៅពេលថ្ងៃ (Light Mode)' : 'Switch to Day Mode'
            }
          />
        </div>
      </header>
      {/* Dynamic Under-Header Decor */}
      <ThemeUnderHeaderDecor themeStyle={activeThemeStyle} />

      {/* Main Body: Grouped Sleek Sidebar + Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative z-10">
        {/* Left Navigation Sidebar */}
        <aside className="w-56 border-r border-zinc-800/80 bg-[#0c0c0f]/95 flex flex-col justify-between p-3 shrink-0 overflow-y-auto">
          <div>
            <ThemeSidebarCard
              themeStyle={activeThemeStyle}
              customBgUrl={settings.themeCustomBg || ''}
              uiLang={uiLang}
              onOpenPicker={() => {
                setShowThemePicker(true);
                playSfx('click');
              }}
            />
            <nav className="space-y-4">
            {navGroups.map((group) => (
              <div key={group.label} className="space-y-1">
                <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (activeTab !== item.id) {
                          setActiveTab(item.id);
                          playSfx('tab');
                        }
                      }}
                      className={`studio-nav-item group w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                        active
                          ? 'studio-nav-active studio-btn-primary text-white border border-indigo-400/35'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/80 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <span
                          className={`studio-icon-badge w-6 h-6 shrink-0 transition-colors ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-zinc-800/70 text-zinc-400 group-hover:text-indigo-300 group-hover:bg-indigo-500/15'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${
                            active ? 'bg-white/20 text-white' : 'bg-indigo-500/15 text-indigo-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          </div>

          {/* Compact Account, Online Update & Admin Footer */}
          <div className="space-y-2 pt-3 border-t border-zinc-800/70 mt-3">
            <button
              onClick={() => {
                setShowUpdateModal(true);
                if (updateState.status !== 'available' && updateState.status !== 'downloading' && updateState.status !== 'downloaded') {
                  handleCheckUpdate(settings.updateRepo);
                }
              }}
              className={`w-full py-2 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                updateState.status === 'available' || updateState.status === 'downloaded'
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/50 text-emerald-200 animate-pulse'
                  : 'bg-indigo-500/10 hover:bg-indigo-500/20 border-indigo-500/30 text-indigo-200'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                {updateState.status === 'checking' || updateState.status === 'downloading' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : updateState.status === 'available' || updateState.status === 'downloaded' ? (
                  <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                )}
                <span className="truncate">
                  {updateState.status === 'available'
                    ? uiLang === 'km'
                      ? `Update ថ្មី v${updateState.version}`
                      : `Update v${updateState.version}`
                    : updateState.status === 'downloaded'
                    ? uiLang === 'km'
                      ? `ដំឡើង v${updateState.version}`
                      : `Install v${updateState.version}`
                    : updateState.status === 'downloading'
                    ? `${updateState.percent || 0}%`
                    : uiLang === 'km'
                    ? 'ពិនិត្យ Update'
                    : 'Check Update'}
                </span>
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/30 text-zinc-300 shrink-0">
                v{appVersion}
              </span>
            </button>

            {user ? (
              <div className="p-2 rounded-xl bg-zinc-900/70 border border-zinc-800/80 flex items-center gap-2">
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
                  title={t('sidebar.signOut')}
                  className="p-1 rounded-md hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setOfflineMode(false)}
                className="w-full py-2 px-3 rounded-xl bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/30 text-[11px] font-medium text-indigo-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" /> {t('sidebar.signIn')}
              </button>
            )}

            <button
              onClick={() => setShowContact(true)}
              className="w-full p-2 rounded-xl bg-zinc-900/70 hover:bg-zinc-800/90 border border-zinc-800/80 flex items-center gap-2.5 text-left cursor-pointer"
            >
              <img
                src={adminAvatar}
                alt="Admin"
                className="w-7 h-7 rounded-lg object-cover object-top border border-indigo-400/40 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-zinc-100 truncate">
                  {t('sidebar.contactAdmin')}
                </div>
                <div className="text-[10px] text-indigo-300 truncate flex items-center gap-1">
                  <Send className="w-2.5 h-2.5 shrink-0" /> @BongCheatz_IT
                </div>
              </div>
            </button>
          </div>
        </aside>

        {/* Active View Area (ALL tabs kept mounted via CSS hidden so switching tabs NEVER loses data or running jobs!) */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {cloudBroadcast.text && !cloudBroadcast.dismissed && (
            <div
              className={`px-4 py-2 text-xs font-medium flex items-center justify-between gap-3 shrink-0 border-b ${
                cloudBroadcast.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                  : cloudBroadcast.type === 'warning'
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                  : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Radio className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                <span className="truncate">{cloudBroadcast.text}</span>
              </span>
              <button
                onClick={() => setCloudBroadcast((p) => ({ ...p, dismissed: true }))}
                className="p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className={activeTab === 'recap' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <RecapStudioView
              settings={settings}
              onAddLog={addLog}
              uiLang={uiLang}
              onExportAdded={(entry) => {
                const localId = entry.id || `local_${Date.now()}`;
                const fullEntry = { ...entry, id: localId };
                setExportsHistory((prev) => [fullEntry, ...prev]);
                if (user) {
                  saveCloudHistory(user.id, fullEntry).catch(() => {});
                }
              }}
            />
          </div>

          <div className={activeTab === 'admin' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <AdminPanelView uiLang={uiLang} />
          </div>

          <div className={activeTab === 'editor' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <CapCutEditorView
              settings={settings}
              envInfo={envInfo}
              uiLang={uiLang}
              onAddLog={addLog}
              onExportAdded={(entry) => {
                const localId = entry.id || `local_${Date.now()}`;
                const fullEntry = { ...entry, id: localId };
                setExportsHistory((prev) => [fullEntry, ...prev]);
                if (user) {
                  saveCloudHistory(user.id, fullEntry)
                    .then((cloudId) => {
                      if (cloudId) {
                        setExportsHistory((prev) => prev.map((it) => (it.id === localId ? { ...it, id: cloudId } : it)));
                      }
                    })
                    .catch(() => {});
                }
              }}
            />
          </div>
          <div className={activeTab === 'batch' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <BatchView
              settings={settings}
              onChangeSettings={handleSaveSettings}
              envInfo={envInfo}
              bundledVoices={bundledVoices}
              donghuaVoices={donghuaVoices}
              bgmVolume={bgmVolume}
              dubVolume={dubVolume}
              burnSubtitles={burnSubtitles}
              exportSrt={exportSrt}
              progress={progress}
              onAddLog={addLog}
              externalFolder={pendingBatchFolder}
              externalAutoStart={pendingBatchAutoStart}
              onExternalFolderHandled={() => {
                setPendingBatchFolder('');
                setPendingBatchAutoStart(false);
              }}
              onOpenSeriesMemory={() => setShowSeriesMemory(true)}
              onExportAdded={(entry) => {
                const localId = entry.id || `local_${Date.now()}`;
                const fullEntry = { ...entry, id: localId };
                setExportsHistory((prev) => [fullEntry, ...prev]);
                if (user) {
                  saveCloudHistory(user.id, fullEntry)
                    .then((cloudId) => {
                      if (cloudId) {
                        setExportsHistory((prev) => prev.map((it) => (it.id === localId ? { ...it, id: cloudId } : it)));
                      }
                    })
                    .catch(() => {});
                }
              }}
            />
          </div>

          <div className={activeTab === 'tools' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <VideoToolsView
              progress={progress}
              onAddLog={addLog}
              onExportAdded={(entry) => {
                const localId = entry.id || `local_${Date.now()}`;
                const fullEntry = { ...entry, id: localId };
                setExportsHistory((prev) => [fullEntry, ...prev]);
                if (user) {
                  saveCloudHistory(user.id, fullEntry)
                    .then((cloudId) => {
                      if (cloudId) {
                        setExportsHistory((prev) => prev.map((it) => (it.id === localId ? { ...it, id: cloudId } : it)));
                      }
                    })
                    .catch(() => {});
                }
              }}
            />
          </div>

          <div className={activeTab === 'visual' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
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
          </div>

          <div className={activeTab === 'poster' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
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
          </div>

          <div className={activeTab === 'favorites' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <FavoritesView
              favorites={favorites}
              user={user}
              onAddFavorite={handleAddFavorite}
              onDeleteFavorite={handleDeleteFavorite}
              onOpenInStudio={(filePath) => {
                setActiveTab('studio');
                loadVideoFile(filePath);
              }}
              onOpenInBatch={(folderPath) => {
                setPendingBatchFolder(folderPath);
                setActiveTab('batch');
              }}
            />
          </div>

          <div className={activeTab === 'voices' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <VoicesView
              settings={settings}
              envInfo={envInfo}
              bundledVoices={bundledVoices}
              donghuaVoices={donghuaVoices}
              uiLang={uiLang}
              onChangeSettings={handleSaveSettings}
              onAddLog={addLog}
              onSelectDefaultVoice={(vId) => {
                handleSaveSettings({ ...settings, defaultVoice: vId });
                setActiveTab('studio');
              }}
              onPreviewVoice={handlePreviewVoice}
            />
          </div>

          <div className={activeTab === 'pool' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <QuotaPoolView
              settings={settings}
              onChangeSettings={handleSaveSettings}
              user={user}
              onSignInGoogle={() => setOfflineMode(false)}
              onAddLog={addLog}
            />
          </div>

          <div className={activeTab === 'queue' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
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
          </div>

          <div className={activeTab === 'settings' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <SettingsView
              settings={settings}
              onChangeSettings={handleSaveSettings}
              envInfo={envInfo}
              onRefreshEnv={checkEnvironment}
              checkingEnv={checkingEnv}
              appVersion={appVersion}
              updateState={updateState}
              onCheckUpdate={handleCheckUpdate}
              onDownloadUpdate={handleDownloadUpdate}
              onInstallUpdate={handleInstallUpdate}
            />
          </div>

          <div className={activeTab === 'about' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
            <AboutLegalView onOpenContact={() => setShowContact(true)} />
          </div>

          <div className={activeTab === 'studio' ? 'flex-1 flex flex-col min-h-0 overflow-hidden studio-tab-enter' : 'hidden'}>
              {/* Sleek Action Command Bar */}
              <div className="border-b border-zinc-800/80 bg-[#0d0d10]/90 backdrop-blur px-5 py-2.5 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                  <button
                    onClick={handlePickVideo}
                    disabled={isBusy}
                    className="px-3.5 py-1.5 rounded-xl bg-zinc-800/90 hover:bg-zinc-700/90 border border-zinc-700/60 disabled:opacity-50 text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-400" />
                    {videoMeta ? t('studio.changeVideo') : t('studio.importVideo')}
                  </button>

                  <button
                    onClick={() => setShowSeriesMemory(true)}
                    disabled={isBusy}
                    title="Series Memory — Lock character names, glossary & voices across all episodes"
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0 ${
                      settings.activeSeriesName
                        ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                        : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="truncate max-w-[140px]">
                      {settings.activeSeriesName || (uiLang === 'km' ? 'Series Memory' : 'Series Memory')}
                    </span>
                  </button>

                  <div className="h-4 w-px bg-zinc-800" />

                  <div className="flex items-center gap-1.5 bg-zinc-900/90 border border-zinc-800 rounded-xl px-2.5 py-1">
                    <Languages className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-[10px] font-semibold text-zinc-400 shrink-0">{uiLang === 'km' ? 'ភាសា' : 'Lang'}</span>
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
                      className="bg-transparent text-xs font-medium text-zinc-100 focus:outline-none cursor-pointer"
                    >
                      {TARGET_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 bg-zinc-900/90 border border-zinc-800 rounded-xl px-2.5 py-1 min-w-0">
                    <Volume2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    <span className="text-[10px] font-semibold text-zinc-400 shrink-0">{uiLang === 'km' ? 'សំឡេង' : 'Voice'}</span>
                    <select
                      value={settings.defaultVoice}
                      onChange={(e) => {
                        const nextOpt = e.target.value;
                        handleSaveSettings({ ...settings, defaultVoice: nextOpt });
                        setSegments((prev) => enforceVoiceOptionIsolation(prev, nextOpt));
                      }}
                      className="bg-transparent text-xs font-medium text-zinc-100 focus:outline-none max-w-60 truncate cursor-pointer"
                    >
                      {VOICE_MODE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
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
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={runAutoDubAll}
                    disabled={!videoMeta || isBusy}
                    className="px-4 py-1.5 rounded-xl studio-btn-primary disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    {t('studio.autoDubAll')}
                  </button>

                  <button
                    onClick={handleExportVideo}
                    disabled={!videoMeta || !hasVoicesGenerated || isBusy}
                    className="px-4 py-1.5 rounded-xl studio-btn-emerald disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('studio.exportMp4')}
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

              {/* Upper Workspace: Video Preview + Interactive Flow Stepper & Audio Mixer */}
              <div className="grid grid-cols-12 gap-4 p-4 pb-2.5 shrink-0 h-[300px]">
                {/* Video Stage (7 cols) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`col-span-7 rounded-2xl border overflow-hidden relative flex flex-col bg-zinc-950 shadow-lg transition-colors ${
                    dragOver ? 'border-indigo-500 bg-indigo-500/5 ring-2 ring-indigo-500/30' : 'border-zinc-800/80'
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
                        {dubbedPlayablePath && (
                          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-zinc-950/90 backdrop-blur border border-zinc-700/80 rounded-xl p-0.5 text-[11px] shadow-md">
                            <button
                              onClick={() => setPreviewMode('original')}
                              className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                                previewMode === 'original' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-400'
                              }`}
                            >
                              Original
                            </button>
                            <button
                              onClick={() => setPreviewMode('dubbed')}
                              className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                                previewMode === 'dubbed' ? 'bg-emerald-600 text-white font-semibold' : 'text-zinc-400'
                              }`}
                            >
                              {exportedVideoPath ? 'Dubbed (Exported)' : 'Dubbed Preview'}
                            </button>
                            {hasVoicesGenerated && !isBusy && (
                              <button
                                onClick={async () => {
                                  setBusyStage('preview');
                                  try {
                                    await buildDubbedPreview(segments);
                                  } finally {
                                    setBusyStage('');
                                  }
                                }}
                                title="Refresh dubbed preview after changing BGM/Dub volume"
                                className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="h-9 px-3.5 bg-zinc-900/90 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-400">
                        <span className="truncate font-semibold text-zinc-200 max-w-[55%]">{videoMeta.name}</span>
                        <div className="flex items-center gap-3 shrink-0 font-mono text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">{videoMeta.width}×{videoMeta.height}</span>
                          <span>{formatTime(videoMeta.duration)}</span>
                          <span>{formatBytes(videoMeta.size)}</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <button
                      onClick={handlePickVideo}
                      className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-6 hover:bg-indigo-500/5 transition-colors cursor-pointer group"
                    >
                      <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Upload className="w-6 h-6 text-indigo-400" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-zinc-100">
                          {t('studio.dropTitle')}
                        </div>
                        <div className="text-xs text-zinc-500 mt-1">
                          {t('studio.dropSub')}
                        </div>
                      </div>
                    </button>
                  )}
                </div>

                {/* Right Control Panel: Visual Flow Stepper + Audio Mixer (5 cols) */}
                <div className="col-span-5 rounded-2xl studio-glass p-4 flex flex-col justify-between overflow-y-auto gap-3">
                  {/* Visual 4-Step Flow Stepper */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-400" /> {t('studio.workflowTitle')}
                      </span>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                        {hasVoicesGenerated ? '4/4 Ready' : hasTranslations ? '3/4' : segments.length ? '2/4' : bgmPath ? '1/4' : '0/4'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { num: '1', label: t('studio.stepSeparate'), stage: 'separate', done: !!bgmPath, disabled: !videoMeta || isBusy, onClick: () => runSeparate() },
                        { num: '2', label: t('studio.stepTranscribe'), stage: 'transcribe', done: segments.length > 0, disabled: !videoMeta || isBusy, onClick: runTranscribe },
                        { num: '3', label: t('studio.stepTranslate'), stage: 'translate', done: hasTranslations, disabled: !segments.length || isBusy, onClick: () => runTranslate() },
                        { num: '4', label: t('studio.stepVoice'), stage: 'tts', done: hasVoicesGenerated, disabled: !segments.length || isBusy, onClick: () => runGenerateVoices() },
                      ].map((step) => {
                        const activeNow = busyStage === step.stage;
                        return (
                          <button
                            key={step.num}
                            onClick={step.onClick}
                            disabled={step.disabled}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer disabled:opacity-40 ${
                              activeNow
                                ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-100 ring-1 ring-indigo-500/40'
                                : step.done
                                ? 'bg-emerald-500/10 hover:bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                                : 'bg-zinc-900/80 hover:bg-zinc-800 border-zinc-800 text-zinc-200'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span
                                className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                  activeNow
                                    ? 'bg-indigo-500 text-white'
                                    : step.done
                                    ? 'bg-emerald-500/25 text-emerald-300'
                                    : 'bg-zinc-800 text-zinc-400'
                                }`}
                              >
                                {activeNow ? <Loader2 className="w-3 h-3 animate-spin" /> : step.num}
                              </span>
                              <span className="truncate">{step.label}</span>
                            </span>
                            {step.done && !activeNow && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Audio Mix & Output Controls */}
                  <div className="space-y-2.5 pt-2.5 border-t border-zinc-800/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        {t('studio.audioMix')}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setBgmVolume(0)}
                          className={`px-2 py-0.5 rounded-md text-[10px] cursor-pointer border ${
                            bgmVolume === 0
                              ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {t('studio.muteBgm')}
                        </button>
                        <button
                          onClick={() => setBgmVolume(0.35)}
                          className={`px-2 py-0.5 rounded-md text-[10px] cursor-pointer border ${
                            Math.abs(bgmVolume - 0.35) < 0.01
                              ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {t('studio.balBgm')}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-[11px] text-zinc-400 mb-1.5">
                          <span>{t('studio.bgmVol')}</span>
                          <span className="text-zinc-100 font-semibold">{Math.round(bgmVolume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={bgmVolume}
                          onChange={(e) => setBgmVolume(parseFloat(e.target.value))}
                          className="w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] text-zinc-400 mb-1.5">
                          <span>{t('studio.dubVol')}</span>
                          <span className="text-zinc-100 font-semibold">{Math.round(dubVolume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="1.5"
                          step="0.05"
                          value={dubVolume}
                          onChange={(e) => setDubVolume(parseFloat(e.target.value))}
                          className="w-full"
                        />
                      </div>
                    </div>

                    {/* Speaking Speed Slider (Hard-capped at 1.15x for natural calm Khmer speech) */}
                    <div className="pt-0.5">
                      <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                        <span>{uiLang === 'km' ? 'ល្បឿននិយាយ (Max 1.15x):' : 'Speaking Speed (Max 1.15x):'}</span>
                        <span className="text-amber-300 font-semibold font-mono">
                          {Math.min(1.15, Math.max(0.85, Number(settings.maxSpeed || 1.12))).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.85"
                        max="1.15"
                        step="0.01"
                        value={Math.min(1.15, Math.max(0.85, Number(settings.maxSpeed || 1.12)))}
                        onChange={(e) =>
                          handleSaveSettings({
                            ...settings,
                            maxSpeed: Math.min(1.15, Math.max(0.85, parseFloat(e.target.value))),
                          })
                        }
                        className="w-full"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10px] font-semibold text-zinc-400 shrink-0">
                        {uiLang === 'km' ? 'Reverb & Echo សំឡេង:' : 'Voice Reverb / Echo:'}
                      </span>
                      <select
                        value={settings.voiceReverb || 'none'}
                        onChange={(e) => handleSaveSettings({ ...settings, voiceReverb: e.target.value })}
                        className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-[10px] text-zinc-200 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="none">{uiLang === 'km' ? 'Off (សំឡេងស្អាតគ្មាន Reverb)' : 'Off (Dry Clean Studio)'}</option>
                        <option value="cinema_room">{uiLang === 'km' ? 'Cinema Room (ស្ទូឌីយោកុន ធម្មជាតិ)' : 'Cinema Room (Warm Studio)'}</option>
                        <option value="donghua_hall">{uiLang === 'km' ? 'Donghua Hall (រំញ័រវិមានបុរាណ)' : 'Donghua Hall (Epic Reverb)'}</option>
                        <option value="soft_echo">{uiLang === 'km' ? 'Soft Echo (អេកូស្រាលពិរោះ)' : 'Soft Echo (Dramatic)'}</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300 pt-0.5">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={burnSubtitles}
                          onChange={(e) => setBurnSubtitles(e.target.checked)}
                          className="accent-indigo-500 rounded"
                        />
                        {t('studio.burnSubs')}
                      </label>

                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={exportSrt}
                          onChange={(e) => setExportSrt(e.target.checked)}
                          className="accent-indigo-500 rounded"
                        />
                        {t('studio.saveSrt')}
                      </label>

                      {exportedVideoPath && (
                        <button
                          onClick={() => window.studioAPI?.showItemInFolder(exportedVideoPath)}
                          className="text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1 cursor-pointer"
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
                <div className="flex-1 min-h-0 rounded-2xl border border-zinc-800/80 bg-zinc-900/40 flex flex-col overflow-hidden shadow-md">
                  {/* Table Toolbar */}
                  <div className="px-4 py-2.5 border-b border-zinc-800/80 bg-zinc-900/75 flex items-center justify-between gap-2 flex-wrap shrink-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                      <FileText className="w-3.5 h-3.5 text-indigo-400" />
                      {t('studio.scriptTitle')}
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                        {segments.length} lines
                      </span>
                      {selectedSegIds.length > 0 && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          {uiLang === 'km' ? `បានជ្រើស ${selectedSegIds.length} ឃ្លា` : `${selectedSegIds.length} selected`}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {segments.length > 0 && (
                        <button
                          onClick={runReanalyzeGenders}
                          disabled={!!busyStage}
                          title={
                            uiLang === 'km'
                              ? 'វិភាគសំឡេងបែងចែកតួអង្គប្រុស/ស្រីឡើងវិញ (មិនលុបការកែដោយដៃទេ)'
                              : 'Re-analyze male/female speakers (preserves manual edits)'
                          }
                          className="px-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/35 disabled:opacity-40 border border-violet-500/40 text-[11px] font-semibold text-violet-200 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Users className="w-3.5 h-3.5 text-amber-300" />
                          បែងចែកតួអង្គប្រុស/ស្រី
                        </button>
                      )}
                      {segments.length > 0 && (
                        <button
                          onClick={() => setShowSyncTimeline((v) => !v)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border ${
                            showSyncTimeline
                              ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                              : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                          }`}
                        >
                          {uiLang === 'km' ? 'Timeline តម្រូវមាត់' : 'Sync Timeline'}
                        </button>
                      )}
                      {segments.length > 0 && (
                        <button
                          onClick={toggleSelectAllSegs}
                          className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                        >
                          {selectedSegIds.length === segments.length
                            ? uiLang === 'km' ? 'ដកការជ្រើសទាំងអស់' : 'Clear Selection'
                            : uiLang === 'km' ? 'ជ្រើសទាំងអស់' : 'Select All'}
                        </button>
                      )}
                      <button
                        onClick={handleImportSrt}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                      >
                        {t('studio.importSrt')}
                      </button>
                      <button
                        onClick={handleExportSrt}
                        disabled={!segments.length}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] text-zinc-200 cursor-pointer"
                      >
                        {t('studio.exportSrt')}
                      </button>
                      {segments.length > 0 && (
                        <button
                          onClick={() => setShowSrtPanel((v) => !v)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border flex items-center gap-1 ${
                            showSrtPanel
                              ? 'bg-indigo-600/25 border-indigo-400/50 text-indigo-200'
                              : 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                          }`}
                        >
                          <FileText className="w-3 h-3" />
                          {uiLang === 'km' ? 'មើល Script SRT & Copy' : 'SRT Script & Copy'}
                        </button>
                      )}
                      <button
                        onClick={addSegment}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/35 text-[11px] font-medium text-indigo-200 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> {t('studio.addLine')}
                      </button>
                    </div>
                  </div>

                  {/* Interactive SRT Script Preview Panel with 8-Archetype / Male-Female / Clean modes + Copy & Download .srt */}
                  {showSrtPanel && segments.length > 0 && (() => {
                    const srtText = serializeSrt(segments, true, srtTagMode);
                    return (
                      <div className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-950/85 space-y-2 shrink-0">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-bold text-zinc-200 mr-1">
                              {uiLang === 'km' ? 'ទម្រង់ SRT:' : 'SRT Format:'}
                            </span>
                            {[
                              { id: 'archetype', label: 'បកប្រែសម្លេងមនុស្សពិត (៨ តួអង្គ)' },
                              { id: 'gender', label: 'បកប្រែប្រុស/ស្រី' },
                              { id: 'clean', label: 'SRT ធម្មតា' },
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setSrtTagMode(opt.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                                  srtTagMode === opt.id
                                    ? 'studio-btn-primary text-white border-transparent'
                                    : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(srtText);
                                  setCopiedSrt(true);
                                  playSfx('success');
                                  setTimeout(() => setCopiedSrt(false), 1800);
                                } catch {}
                              }}
                              className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer"
                            >
                              {copiedSrt ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              {copiedSrt ? 'Copied!' : 'Copy'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const base = (videoMeta?.name || 'subtitles').replace(/\.[^.]+$/, '');
                                const suffix = srtTagMode === 'archetype' ? '_characters' : srtTagMode === 'gender' ? '_gender' : '';
                                if (window.studioAPI?.saveSrt) {
                                  await window.studioAPI.saveSrt(srtText, `${base}${suffix}.srt`);
                                } else {
                                  const blob = new Blob(['\uFEFF' + srtText], { type: 'text/plain;charset=utf-8' });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement('a');
                                  a.href = url;
                                  a.download = `${base}${suffix}.srt`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }
                                playSfx('success');
                              }}
                              className="px-3 py-1 rounded-lg studio-btn-emerald text-[11px] font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              {uiLang === 'km' ? 'ទាញយក .srt' : 'Download .srt'}
                            </button>
                          </div>
                        </div>
                        <pre className="max-h-44 overflow-y-auto rounded-xl border border-zinc-800 bg-black/50 p-3 text-[11px] font-mono text-zinc-200 whitespace-pre-wrap select-text leading-relaxed">
                          {srtText}
                        </pre>
                      </div>
                    );
                  })()}

                  {/* Interactive Visual Lip-Sync Voice Timeline (drag blocks to fix overlaps & match lip-sync!) */}
                  {showSyncTimeline && segments.length > 0 && (
                    <DubSyncTimeline
                      segments={segments}
                      duration={videoMeta?.duration || 0}
                      onUpdateSegment={updateSegment}
                      onAutoFixOverlaps={handleAutoFixOverlaps}
                      onSeek={seekVideo}
                      onRebuildPreview={hasVoicesGenerated ? () => buildDubbedPreview(segments) : null}
                      rebuilding={busyStage === 'preview'}
                      uiLang={uiLang}
                    />
                  )}

                  {/* Character Cast & Confidence Panel */}
                  {segments.length > 0 && (() => {
                    const castMap = new Map();
                    segments.forEach((s) => {
                      const spk = s.speakerId || 'S1';
                      if (!castMap.has(spk)) {
                        castMap.set(spk, {
                          speakerId: spk,
                          gender: s.gender || 'male',
                          lineCount: 0,
                          confSum: 0,
                          uncertain: false,
                          locked: false,
                        });
                      }
                      const entry = castMap.get(spk);
                      entry.lineCount += 1;
                      const c = typeof s.genderConfidence === 'number' ? s.genderConfidence : 0.8;
                      entry.confSum += c;
                      if (s.genderUncertain || c < 0.72) entry.uncertain = true;
                      if (s.manualGenderLocked) entry.locked = true;
                    });
                    const castList = Array.from(castMap.values()).map((c) => ({
                      ...c,
                      confidence: c.locked ? 1.0 : c.confSum / Math.max(1, c.lineCount),
                    }));
                    return (
                      <div className="px-4 py-2 border-b border-zinc-800/70 bg-zinc-900/55 flex items-center gap-2 flex-wrap shrink-0">
                        <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5 shrink-0">
                          <Users className="w-3.5 h-3.5 text-amber-400" />
                          {uiLang === 'km' ? 'តួអង្គក្នុងវីដេអូ:' : 'Characters:'}
                        </span>
                        {castList.map((ch) => {
                          const isFem = String(ch.gender).toLowerCase().startsWith('f');
                          const confPct = Math.round(ch.confidence * 100);
                          const isUncertain = ch.uncertain && !ch.locked;
                          return (
                            <div
                              key={ch.speakerId}
                              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] ${
                                isUncertain
                                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                                  : isFem
                                  ? 'bg-pink-500/10 border-pink-500/30 text-pink-200'
                                  : 'bg-sky-500/10 border-sky-500/30 text-sky-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => selectSpeakerSegs(ch.speakerId)}
                                className="font-mono font-bold hover:underline cursor-pointer"
                              >
                                {ch.speakerId}
                              </button>
                              <span className="text-[10px] opacity-75">({ch.lineCount})</span>
                              <button
                                type="button"
                                onClick={() => toggleCharacterGender(ch.speakerId)}
                                className={`px-1.5 py-0.5 rounded font-semibold text-[10px] cursor-pointer flex items-center gap-1 ${
                                  isFem
                                    ? 'bg-pink-500/25 hover:bg-pink-500/40 text-pink-100'
                                    : 'bg-sky-500/25 hover:bg-sky-500/40 text-sky-100'
                                }`}
                              >
                                {isFem ? <UserRound className="w-3 h-3" /> : <User className="w-3 h-3" />}
                                {isFem ? (uiLang === 'km' ? 'ស្រី' : 'F') : (uiLang === 'km' ? 'ប្រុស' : 'M')}
                              </button>
                              <span className="text-[10px] font-mono opacity-80">{confPct}%</span>
                              {ch.locked && <Lock className="w-3 h-3 text-emerald-400 shrink-0" />}
                              {isUncertain && <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* Multi-Select Character Swap & Instant Regenerate Bar */}
                  {segments.length > 0 && (
                    <div className="px-4 py-2 border-b border-zinc-800/70 bg-zinc-950/60 flex items-center justify-between gap-2 flex-wrap shrink-0">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5 shrink-0">
                          <AudioWaveform className="w-3.5 h-3.5 text-amber-400" />
                          {selectedSegIds.length > 0
                            ? uiLang === 'km'
                              ? `ដូរតួអង្គ (${selectedSegIds.length} ឃ្លាដែលបានជ្រើស):`
                              : `Change Voice (${selectedSegIds.length} selected):`
                            : uiLang === 'km'
                              ? 'ដូរតួអង្គ (ទាំងអស់ ឬធីកជ្រើសតាមឃ្លា):'
                              : 'Change Voice (All or tick rows / click S1..):'}
                        </span>
                        <select
                          value={bulkVoice || donghuaVoices[0]?.id || settings.defaultVoice}
                          onChange={(e) => setBulkVoice(e.target.value)}
                          className="bg-zinc-900 border border-zinc-700/80 rounded-lg px-2.5 py-1 text-[11px] text-zinc-100 focus:outline-none focus:border-indigo-500 max-w-64 truncate"
                        >
                          {(settings.clonedVoices || []).map((cv) => (
                            <option key={cv.id} value={cv.id}>
                              [Clone] {cv.name}
                            </option>
                          ))}
                          {donghuaVoices.length > 0 && (
                            <optgroup label={`Donghua / Anime Bank (${donghuaVoices.length})`}>
                              {donghuaVoices.map((dv) => (
                                <option key={dv.id} value={dv.id}>
                                  {dv.name} ({dv.gender === 'female' ? 'F' : 'M'})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {bundledVoices.length > 0 && (
                            <optgroup label={`Voice Clone Bank (${bundledVoices.length})`}>
                              {bundledVoices.map((vp) => (
                                <option key={vp.id} value={vp.id}>
                                  {vp.name} ({vp.gender === 'female' ? 'F' : 'M'})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <option value="auto:clone-original">Clone Original Actor</option>
                          {VOICE_CATALOG.filter((v) => !v.id.startsWith('auto:')).map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => applyVoiceToSelected()}
                          disabled={isBusy}
                          className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] font-medium text-zinc-100 cursor-pointer"
                        >
                          {uiLang === 'km' ? 'ដាក់តួអង្គនេះ' : 'Apply Voice'}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => runRegenSelected(true)}
                          disabled={isBusy}
                          title="Apply selected character voice and regenerate dubbed audio immediately"
                          className="px-3 py-1 rounded-lg studio-btn-primary disabled:opacity-40 text-[11px] font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                          {selectedSegIds.length > 0
                            ? uiLang === 'km'
                              ? `ដូរ & បង្កើតសំឡេង (${selectedSegIds.length})`
                              : `Swap & Regenerate (${selectedSegIds.length})`
                            : uiLang === 'km'
                              ? 'ដូរ & បង្កើតសំឡេងទាំងអស់'
                              : 'Swap & Regenerate All'}
                        </button>
                        {selectedSegIds.length > 0 && (
                          <button
                            onClick={() => runRegenSelected(false)}
                            disabled={isBusy}
                            title="Regenerate only the checked rows using their current assigned voices"
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 disabled:opacity-40 text-[11px] font-medium text-emerald-300 flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            {uiLang === 'km' ? `បង្កើតឡើងវិញ (${selectedSegIds.length})` : `Regen (${selectedSegIds.length})`}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Table Body */}
                  <div className="flex-1 overflow-y-auto">
                    {segments.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-6 text-zinc-500">
                        <Mic className="w-8 h-8 text-zinc-700 mb-2" />
                        <div className="text-xs font-semibold text-zinc-300">{t('studio.emptyScript')}</div>
                        <div className="text-[11px] text-zinc-500 mt-1 max-w-md">
                          {t('studio.emptyScriptSub')}
                        </div>
                      </div>
                    ) : (
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-zinc-950/95 backdrop-blur border-b border-zinc-800/80 text-[10px] uppercase tracking-wider text-zinc-500 z-10">
                          <tr>
                            <th className="py-2 pl-3 pr-1 w-8">
                              <input
                                type="checkbox"
                                checked={segments.length > 0 && selectedSegIds.length === segments.length}
                                onChange={toggleSelectAllSegs}
                                title="Select / Deselect all lines"
                                className="w-3.5 h-3.5 accent-indigo-500 cursor-pointer rounded"
                              />
                            </th>
                            <th className="py-2 px-1.5 w-9">#</th>
                            <th className="py-2 px-2 w-28">Timing</th>
                            <th className="py-2 px-2 w-[25%]">Original Text</th>
                            <th className="py-2 px-2">Dubbed / Translated Text (Editable)</th>
                            <th className="py-2 px-2 w-56">Character &amp; Voice</th>
                            <th className="py-2 pl-2 pr-3.5 w-24 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/50 text-xs">
                          {segments.map((seg) => {
                            const isChecked = selectedSegIds.includes(seg.id);
                            return (
                            <tr
                              key={seg.id}
                              className={`${isChecked ? 'bg-indigo-500/10' : 'hover:bg-zinc-900/60'} group transition-colors`}
                            >
                              <td className="py-2 pl-3 pr-1">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleSelectSeg(seg.id)}
                                  className="w-3.5 h-3.5 accent-indigo-500 cursor-pointer rounded"
                                />
                              </td>
                              <td className="py-2 px-1.5 text-zinc-500 font-mono text-[11px]">{seg.id}</td>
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
                                  {seg.speakerId && (
                                    <button
                                      type="button"
                                      onClick={() => selectSpeakerSegs(seg.speakerId)}
                                      title={`Click to select ALL lines spoken by ${seg.speakerId}${seg.speakerRole ? ` (${seg.speakerRole})` : ''}`}
                                      className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/30 border border-violet-500/25 text-violet-300 shrink-0 cursor-pointer"
                                    >
                                      {seg.speakerId}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => toggleLineGender(seg.id)}
                                    title={`Speaker: ${seg.gender || 'male'} — Click to switch Male/Female & lock`}
                                    className={`inline-flex items-center justify-center w-6 h-5 rounded-md shrink-0 cursor-pointer relative ${
                                      seg.genderUncertain && !seg.manualGenderLocked
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                                        : seg.gender === 'female'
                                        ? 'bg-pink-500/15 hover:bg-pink-500/30 text-pink-400 border border-pink-500/25'
                                        : 'bg-sky-500/15 hover:bg-sky-500/30 text-sky-400 border border-sky-500/25'
                                    }`}
                                  >
                                    {seg.gender === 'female' ? (
                                      <UserRound className="w-3 h-3" />
                                    ) : (
                                      <User className="w-3 h-3" />
                                    )}
                                    {seg.manualGenderLocked && (
                                      <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                    )}
                                  </button>
                                  <select
                                    value={seg.voice || settings.defaultVoice}
                                    onChange={(e) => updateSegment(seg.id, { voice: e.target.value })}
                                    className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-300 focus:outline-none focus:border-indigo-500"
                                  >
                                    {(settings.clonedVoices || []).map((cv) => (
                                      <option key={cv.id} value={cv.id}>
                                        [Clone] {cv.name}
                                      </option>
                                    ))}
                                    {donghuaVoices.map((dv) => (
                                      <option key={dv.id} value={dv.id}>
                                        {dv.name}
                                      </option>
                                    ))}
                                    {bundledVoices.map((vp) => (
                                      <option key={vp.id} value={vp.id}>
                                        {vp.name}
                                      </option>
                                    ))}
                                    <option value="auto:clone-original">Clone Original Actor</option>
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
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
          </div>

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
                    className="h-full bg-gradient-to-r from-indigo-500 via-violet-400 to-indigo-500 studio-progress-shimmer transition-all duration-300"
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
                {t('status.logs')}
                {showLogs ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              </button>
            </div>
          </footer>
        </main>
      </div>
      {/* Center-Screen AI Dubber Studio Delta Auto-Update Modal (100% Light & Dark Mode Adaptive) */}
      {showUpdateModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4 studio-modal-backdrop">
          <div className="w-full max-w-xl rounded-2xl p-[1.5px] bg-gradient-to-br from-cyan-400/80 via-indigo-500/60 to-violet-500/75 shadow-2xl shadow-indigo-950/35 studio-modal-panel">
            <div className="rounded-[15px] studio-update-card overflow-hidden">
              {/* Top Header Bar */}
              <div className="px-6 py-4 border-b studio-update-divider flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-bold studio-update-title">
                    {uiLang === 'km' ? 'Update កម្មវិធី' : 'Update Application'}
                  </h3>
                  <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full border studio-update-chip">
                    v{appVersion}
                  </span>
                </div>
                <button
                  onClick={() => setShowUpdateModal(false)}
                  className="w-8 h-8 rounded-lg border studio-update-chip hover:opacity-80 flex items-center justify-center cursor-pointer"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Release Details, Delta Size, API Summary & Bulleted Changelog */}
              <div className="px-6 py-5 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base font-bold studio-update-title tracking-tight">
                      AI Dubber Studio v{updateState.version || appVersion}
                    </span>
                    <span className="w-6 h-6 rounded-full bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center">
                      {updateState.status === 'checking' || updateState.status === 'downloading' ? (
                        <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                    </span>
                    {updateState.status === 'uptodate' && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                        {uiLang === 'km' ? 'Version ចុងក្រោយបំផុត' : 'Up to date'}
                      </span>
                    )}
                  </div>

                  <p className="text-xs studio-update-sub">
                    {updateState.status === 'hot-available' || updateState.status === 'available'
                      ? uiLang === 'km'
                        ? `ទាញយកតែផ្នែកដែលបានផ្លាស់ប្តូរ៖ ${updateState.sizeLabel || '2.4 MB'}`
                        : `Download changed modules only: ${updateState.sizeLabel || '2.4 MB'}`
                      : updateState.status === 'checking'
                      ? uiLang === 'km'
                        ? 'កំពុងពិនិត្យមើលបច្ចុប្បន្នភាពពី Cloud Server...'
                        : 'Checking Cloud Server for updates...'
                      : uiLang === 'km'
                      ? `ទាញយកតែផ្នែកដែលបានផ្លាស់ប្តូរ៖ ${updateState.sizeLabel || '2.4 MB'} (បានដំឡើងរួចរាល់)`
                      : `Changed modules size: ${updateState.sizeLabel || '2.4 MB'} (Already installed)`}
                  </p>
                </div>

                {/* API & Engine Info Strip */}
                <div className="rounded-xl border studio-update-api-bar px-3.5 py-2.5 flex items-center gap-2 text-[11px]">
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold">
                    API: {updateState.apiSummary || 'Gemini 3.5 Flash Lite Pool • EC2 Cloud TTS • VoxCPM2 GPU Proxy'}
                  </span>
                </div>

                {/* Bulleted Release Notes */}
                <div className="space-y-2">
                  <div className="text-xs font-bold studio-update-title">
                    AI Dubber Studio {updateState.version || appVersion}
                  </div>
                  <ul className="space-y-2 text-xs studio-update-item leading-relaxed max-h-48 overflow-y-auto pr-1">
                    {(updateState.changelog?.length ? updateState.changelog : DEFAULT_CHANGELOG).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-cyan-400 font-bold mt-0.5 shrink-0">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Live Progress Bar when Downloading / Applying */}
                {updateState.status === 'downloading' && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="studio-update-sub">{updateState.message || 'កំពុងទាញយក Update...'}</span>
                      <span className="font-mono font-bold studio-update-title">{updateState.percent || 0}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-zinc-700/40 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-500 via-indigo-500 to-violet-500 studio-progress-shimmer transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(8, updateState.percent || 0))}%` }}
                      />
                    </div>
                  </div>
                )}

                {updateState.status === 'error' && updateState.message && (
                  <div className="rounded-lg bg-amber-500/15 border border-amber-500/35 px-3 py-2 text-xs text-amber-400">
                    {updateState.message}
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="px-6 py-4 border-t studio-update-divider flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {updateState.status === 'hot-available' && (
                    <button
                      onClick={handleApplyHotUpdate}
                      className="px-5 py-2.5 rounded-xl studio-btn-primary text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {uiLang === 'km' ? 'ទាញយក Update' : 'Download Update'}
                    </button>
                  )}
                  {updateState.status === 'available' && (
                    <button
                      onClick={handleDownloadUpdate}
                      className="px-5 py-2.5 rounded-xl studio-btn-primary text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {uiLang === 'km' ? 'ទាញយក Update' : 'Download Update'}
                    </button>
                  )}
                  {updateState.status === 'downloaded' && (
                    <button
                      onClick={handleInstallUpdate}
                      className="px-5 py-2.5 rounded-xl studio-btn-emerald text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {uiLang === 'km' ? 'ដំឡើង & បើកឡើងវិញ' : 'Restart & Install'}
                    </button>
                  )}
                  {(updateState.status === 'uptodate' || updateState.status === 'error' || updateState.status === 'idle') && (
                    <button
                      onClick={() => handleCheckUpdate()}
                      className="px-5 py-2.5 rounded-xl studio-btn-primary text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {uiLang === 'km' ? 'ពិនិត្យ Update ម្តងទៀត' : 'Check Again'}
                    </button>
                  )}
                </div>

                {updateState.status !== 'downloading' && (
                  <button
                    onClick={() => setShowUpdateModal(false)}
                    className="px-4 py-2.5 rounded-xl border studio-update-chip hover:opacity-85 text-xs font-semibold cursor-pointer"
                  >
                    {uiLang === 'km' ? 'បិទផ្ទាំង' : 'Close'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <SeriesMemoryModal
        open={showSeriesMemory}
        onClose={() => setShowSeriesMemory(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
        uiLang={uiLang}
      />

      <ThemePickerModal
        isOpen={showThemePicker}
        currentTheme={activeThemeStyle}
        animationMode={settings.themeAnimationMode || 'auto'}
        bgOpacity={settings.themeBgOpacity ?? 0.42}
        customBgUrl={settings.themeCustomBg || ''}
        effectsEnabled={settings.christmasSnow !== false}
        onSelectTheme={(id) => {
          handleSaveSettings({ ...settings, themeStyle: id });
          playSfx('success');
        }}
        onChangeAnimationMode={(mode) => {
          handleSaveSettings({ ...settings, themeAnimationMode: mode, christmasSnow: mode !== 'off' });
          playSfx('click');
        }}
        onChangeBgOpacity={(val) => {
          handleSaveSettings({ ...settings, themeBgOpacity: val });
        }}
        onChangeCustomBg={(dataUrl) => {
          handleSaveSettings({ ...settings, themeCustomBg: dataUrl });
          playSfx('success');
        }}
        onToggleEffects={(enabled) => {
          handleSaveSettings({ ...settings, christmasSnow: enabled });
          playSfx('click');
        }}
        onReplayIntro={() => setShowLaunchSplash(true)}
        onClose={() => setShowThemePicker(false)}
        uiLang={uiLang}
      />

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
