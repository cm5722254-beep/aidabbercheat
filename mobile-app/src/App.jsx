import React, { useState, useEffect, useRef } from 'react';
import {
  Clapperboard,
  Sparkles,
  AudioWaveform,
  ShieldCheck,
  Settings,
  Upload,
  Play,
  Download,
  RefreshCw,
  Sun,
  Moon,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Volume2,
  EyeOff,
  Shield,
  BookOpen,
  Radio,
  Lock,
  Send,
  Trash2,
  X,
  KeyRound,
  Cpu,
  Users,
  Wand2,
} from 'lucide-react';
import appLogo from './assets/app-logo.png';

const MOBILE_VERSION = '1.0.0';
const EC2_API = 'https://cheathomehomework8.duckdns.org/aidubber-api';
const MOBILE_VERSION_URL = 'https://cheathomehomework8.duckdns.org/aidubber-mobile/version.json';

const VOICE_OPTIONS = [
  { id: 'km-KH-PisethNeural', label: 'ពិសិដ្ឋ (Khmer Male Cloud)', gender: 'Male' },
  { id: 'km-KH-SreymomNeural', label: 'ស្រីមុំ (Khmer Female Cloud)', gender: 'Female' },
  { id: 'auto:gender', label: 'Auto ប្រុស / ស្រី (ពិសិដ្ឋ + ស្រីមុំ)', gender: 'Auto' },
];

const SERIES_TEMPLATES = [
  {
    id: 'donghua',
    name: 'ដុងហ័រក្បាច់គុន & អមតៈ',
    style: 'donghua',
    glossary: '筑基 = កម្រិតបង្កើតគ្រឹះ\n金丹 = កម្រិតគ្រាប់មាស\n元婴 = កម្រិតទារកព្រលឹង\n大帝 = កម្រិតអធិរាជ\n仙帝 = កម្រិតអធិរាជឋានសួគ៌\n师父 = លោកគ្រូ',
  },
  {
    id: 'drama',
    name: 'រឿងភាគចិនសម័យទំនើប',
    style: 'drama',
    glossary: '总裁 = លោកប្រធាន\n夫人 = លោកស្រី\n少爷 = អ្នកប្រុសតូច\n小姐 = អ្នកនាង',
  },
];

const DEFAULT_MOBILE_CHANGELOG = [
  'កម្មវិធី AI Dubber Studio Mobile v1.0.0 ថ្មីស្រឡាងសម្រាប់ទូរស័ព្ទ Android',
  'ប្រព័ន្ធ Cloud Auto-Update ១ វិនាទី៖ Update មុខងារថ្មីៗដោយស្វ័យប្រវត្តិ មិនបាច់ទាញយក .apk សារថ្មី',
  'Cloud API ពេញលេញ៖ Gemini 3.5 Flash Lite + EC2 Cloud Khmer TTS + លុបអក្សរចិន + Anti-Copyright Shield',
  'រួមបញ្ចូល AI សង្ខេបរឿង (Viral Recap), បណ្ណាល័យសំឡេង, Series Memory និង Admin Control Panel',
];

export default function App() {
  const [tab, setTab] = useState('dub');
  const [theme, setTheme] = useState(() => localStorage.getItem('m_theme') || 'dark');
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('m_gemini_key') || '');
  const [userEmail, setUserEmail] = useState(() => localStorage.getItem('m_email') || '');

  // Dubbing state
  const [dubFile, setDubFile] = useState(null);
  const [dubVoice, setDubVoice] = useState('auto:gender');
  const [dubStyle, setDubStyle] = useState('donghua');
  const [dubGlossary, setDubGlossary] = useState(SERIES_TEMPLATES[0].glossary);
  const [hardsubBlur, setHardsubBlur] = useState(false);
  const [antiCopyright, setAntiCopyright] = useState(false);
  const [bgmVolume, setBgmVolume] = useState(0.25);
  const [dubBusy, setDubBusy] = useState(false);
  const [dubStatus, setDubStatus] = useState('');
  const [dubError, setDubError] = useState('');
  const [dubResultUrl, setDubResultUrl] = useState('');
  const [dubLines, setDubLines] = useState([]);

  // Recap AI state
  const [recapFile, setRecapFile] = useState(null);
  const [recapStyle, setRecapStyle] = useState('donghua_epic');
  const [recapVoice, setRecapVoice] = useState('km-KH-PisethNeural');
  const [recapBusy, setRecapBusy] = useState(false);
  const [recapStatus, setRecapStatus] = useState('');
  const [recapError, setRecapError] = useState('');
  const [recapHook, setRecapHook] = useState('');
  const [recapScript, setRecapScript] = useState('');
  const [recapResultUrl, setRecapResultUrl] = useState('');

  // Voice preview state
  const [previewText, setPreviewText] = useState('សួស្តី! នេះជាសំឡេងបញ្ចូលរឿងខ្មែរដ៏ពិរោះរបស់ AI Dubber Studio Mobile។');
  const [previewBusy, setPreviewBusy] = useState('');
  const audioRef = useRef(null);

  // Admin state
  const [adminToken, setAdminToken] = useState(() => localStorage.getItem('m_admin_token') || '');
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminData, setAdminData] = useState(null);
  const [adminBroadcastInput, setAdminBroadcastInput] = useState('');
  const [adminVoxUrl, setAdminVoxUrl] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminMsg, setAdminMsg] = useState('');

  // Global broadcast & Online Auto-Update state
  const [broadcast, setBroadcast] = useState({ text: '', type: 'info', dismissed: false });
  const [showUpdate, setShowUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState({
    status: 'idle',
    version: MOBILE_VERSION,
    sizeLabel: '1.2 MB',
    apiSummary: 'Gemini 3.5 Flash Lite • EC2 Cloud Edge TTS • FFmpeg Cloud Muxer',
    changelog: DEFAULT_MOBILE_CHANGELOG,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    document.documentElement.classList.toggle('dark', theme !== 'light');
    localStorage.setItem('m_theme', theme);
  }, [theme]);

  // Check Online Auto-Update & EC2 Heartbeat
  const checkMobileUpdate = async (silent = false) => {
    if (!silent) setUpdateInfo((p) => ({ ...p, status: 'checking' }));
    try {
      const resp = await fetch(`${MOBILE_VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const remoteVer = String(data?.version || MOBILE_VERSION).trim();
      const next = {
        version: remoteVer,
        sizeLabel: String(data?.sizeLabel || '1.2 MB'),
        apiSummary: String(data?.apiSummary || 'Gemini 3.5 Flash Lite • EC2 Cloud Edge TTS • FFmpeg Cloud Muxer'),
        changelog: Array.isArray(data?.changelog) && data.changelog.length ? data.changelog : DEFAULT_MOBILE_CHANGELOG,
      };
      if (remoteVer && remoteVer !== MOBILE_VERSION) {
        setUpdateInfo({ ...next, status: 'available' });
        setShowUpdate(true);
      } else if (!silent) {
        setUpdateInfo({ ...next, status: 'uptodate' });
      }
    } catch {
      if (!silent) setUpdateInfo((p) => ({ ...p, status: 'uptodate' }));
    }
  };

  useEffect(() => {
    const ping = async () => {
      try {
        const resp = await fetch(`${EC2_API}/api/ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: userEmail || 'android-user@mobile',
            name: (userEmail || 'Android User').split('@')[0],
            version: `Mobile ${MOBILE_VERSION}`,
          }),
        });
        if (!resp.ok) return;
        const d = await resp.json();
        const ann = String(d?.announcement || '').trim();
        setBroadcast((prev) => ({
          text: ann,
          type: String(d?.announcementType || 'info'),
          dismissed: ann === prev.text ? prev.dismissed : false,
        }));
      } catch {}
    };
    const t1 = setTimeout(() => { checkMobileUpdate(true); ping(); }, 2000);
    const iv = setInterval(() => { checkMobileUpdate(true); ping(); }, 90000);
    return () => { clearTimeout(t1); clearInterval(iv); };
  }, [userEmail]);

  const applyHotUpdate = () => {
    const base = window.location.href.split('?')[0];
    window.location.replace(`${base}?v=${encodeURIComponent(updateInfo.version)}&t=${Date.now()}`);
  };

  // Real Mobile Cloud Dubbing
  const handleRunMobileDub = async () => {
    if (!dubFile) { setDubError('សូមជ្រើសរើសវីដេអូពីទូរស័ព្ទជាមុនសិន។'); return; }
    if (!geminiKey.trim()) { setDubError('សូមបញ្ចូល Gemini API Key ក្នុងផ្ទាំង ការកំណត់ (Settings) ជាមុនសិន។'); return; }
    setDubError('');
    setDubResultUrl('');
    setDubLines([]);
    setDubBusy(true);
    setDubStatus('កំពុងផ្ទុកវីដេអូឡើង Cloud Server & បកប្រែបញ្ចូលសំឡេងខ្មែរ...');
    try {
      const fd = new FormData();
      fd.append('file', dubFile);
      fd.append('geminiApiKey', geminiKey.trim());
      fd.append('voice', dubVoice);
      fd.append('dialogueStyle', dubStyle);
      fd.append('glossary', dubGlossary);
      fd.append('bgmVolume', String(bgmVolume));
      fd.append('hardsubBlur', hardsubBlur ? '1' : '0');
      fd.append('antiCopyright', antiCopyright ? '1' : '0');

      const resp = await fetch(`${EC2_API}/api/mobile/dub`, { method: 'POST', body: fd });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      setDubResultUrl(`${EC2_API}${data.downloadUrl}`);
      setDubLines(data.lines || []);
      setDubStatus(`រួចរាល់ 100%! (${(data.lines || []).length} ឃ្លា) — ចុចមើល Preview ឬ ទាញយក MP4!`);
    } catch (err) {
      setDubError(err?.message || String(err));
    } finally {
      setDubBusy(false);
    }
  };

  // Real Mobile Cloud Viral Recap
  const handleRunMobileRecap = async () => {
    if (!recapFile) { setRecapError('សូមជ្រើសរើសវីដេអូរឿងពីទូរស័ព្ទជាមុនសិន។'); return; }
    if (!geminiKey.trim()) { setRecapError('សូមបញ្ចូល Gemini API Key ក្នុងផ្ទាំង ការកំណត់ (Settings) ជាមុនសិន។'); return; }
    setRecapError('');
    setRecapResultUrl('');
    setRecapBusy(true);
    setRecapStatus('AI កំពុងវិភាគរឿង, សរសេរ Script សង្ខេបខ្មែរ និង Render MP4...');
    try {
      const fd = new FormData();
      fd.append('file', recapFile);
      fd.append('geminiApiKey', geminiKey.trim());
      fd.append('voice', recapVoice);
      fd.append('style', recapStyle);
      const resp = await fetch(`${EC2_API}/api/mobile/recap`, { method: 'POST', body: fd });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      setRecapHook(data.hookTitle || '');
      setRecapScript(data.narration || '');
      setRecapResultUrl(`${EC2_API}${data.downloadUrl}`);
      setRecapStatus('រួចរាល់ 100%! វីដេអូ Viral Recap MP4 ត្រៀមទាញយកហើយ!');
    } catch (err) {
      setRecapError(err?.message || String(err));
    } finally {
      setRecapBusy(false);
    }
  };

  // Live Khmer Cloud Voice Preview
  const handlePreviewVoice = async (voiceId) => {
    setPreviewBusy(voiceId);
    try {
      const realVoice = voiceId === 'auto:gender' ? 'km-KH-PisethNeural' : voiceId;
      const resp = await fetch(`${EC2_API}/api/edge_tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: previewText, voice: realVoice }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.play().catch(() => {});
      }
    } catch {} finally {
      setPreviewBusy('');
    }
  };

  // Admin Panel Fetch
  const loadAdmin = async (tok = adminToken) => {
    if (!tok) return;
    setAdminBusy(true);
    setAdminMsg('');
    try {
      const resp = await fetch(`${EC2_API}/api/admin/overview`, { headers: { 'x-admin-token': tok } });
      if (!resp.ok) throw new Error('Admin Token មិនត្រឹមត្រូវទេ។');
      const d = await resp.json();
      setAdminData(d);
      setAdminBroadcastInput(d.announcement || '');
      setAdminVoxUrl(d.voxcpm2Upstream || '');
      setAdminUnlocked(true);
      localStorage.setItem('m_admin_token', tok);
    } catch (err) {
      setAdminMsg(err?.message || String(err));
      setAdminUnlocked(false);
    } finally {
      setAdminBusy(false);
    }
  };

  const navItems = [
    { id: 'dub', label: 'បញ្ចូលសំឡេង', icon: Clapperboard },
    { id: 'recap', label: 'សង្ខេប AI', icon: Sparkles },
    { id: 'voices', label: 'សំឡេង', icon: AudioWaveform },
    { id: 'admin', label: 'Admin', icon: ShieldCheck },
    { id: 'settings', label: 'ការកំណត់', icon: Settings },
  ];

  return (
    <div className="h-full w-full flex flex-col overflow-hidden select-none">
      <audio ref={audioRef} className="hidden" />

      {/* Clean Mobile Top Header */}
      <header className="mobile-bar border-b px-4 py-2.5 flex items-center justify-between shrink-0 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <img src={appLogo} alt="AI Dubber Studio" className="w-8 h-8 rounded-xl object-cover ring-1 ring-indigo-500/40" />
          <div>
            <div className="text-sm font-bold mobile-title leading-tight">AI Dubber Studio</div>
            <div className="text-[10px] mobile-muted">Mobile Cloud v{MOBILE_VERSION}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => { setShowUpdate(true); checkMobileUpdate(false); }}
            className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-[11px] font-semibold text-indigo-400 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Update
          </button>
          <button
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="p-2 rounded-xl mobile-card cursor-pointer"
            title="Switch Theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
          </button>
        </div>
      </header>

      {/* Global Admin Broadcast Banner */}
      {broadcast.text && !broadcast.dismissed && (
        <div className="px-4 py-2 bg-cyan-500/15 border-b border-cyan-500/30 text-xs text-cyan-300 flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-2 min-w-0">
            <Radio className="w-3.5 h-3.5 shrink-0 animate-pulse" />
            <span className="truncate">{broadcast.text}</span>
          </span>
          <button onClick={() => setBroadcast((p) => ({ ...p, dismissed: true }))} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scrollable Main Content */}
      <main className="flex-1 overflow-y-auto p-4 pb-24 space-y-4">
        {/* TAB 1: MOBILE CLOUD DUBBING */}
        {tab === 'dub' && (
          <div className="space-y-4 mobile-tab-in">
            <div className="mobile-card rounded-2xl p-4 space-y-3">
              <div className="text-sm font-bold mobile-title flex items-center gap-2">
                <Clapperboard className="w-4 h-4 text-indigo-400" />
                បញ្ចូលសំឡេងរឿងខ្មែរ (Cloud AI)
              </div>

              <label className="block w-full p-5 rounded-xl border-2 border-dashed border-indigo-500/35 text-center cursor-pointer hover:bg-indigo-500/5 transition-colors">
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => setDubFile(e.target.files?.[0] || null)}
                />
                <Upload className="w-7 h-7 text-indigo-400 mx-auto mb-1.5" />
                <div className="text-xs font-bold mobile-title">
                  {dubFile ? dubFile.name : 'ចុចជ្រើសរើសវីដេអូពីទូរស័ព្ទ'}
                </div>
                <div className="text-[11px] mobile-muted mt-0.5">
                  {dubFile ? `${(dubFile.size / (1024 * 1024)).toFixed(1)} MB` : 'គាំទ្រ MP4, MOV, MKV (ដំណើរការលើ Cloud មិនក្តៅទូរស័ព្ទ)'}
                </div>
              </label>

              <div className="grid grid-cols-1 gap-2.5">
                <div>
                  <label className="text-[11px] font-semibold mobile-muted block mb-1">សំឡេងខ្មែរ (Voice)</label>
                  <select
                    value={dubVoice}
                    onChange={(e) => setDubVoice(e.target.value)}
                    className="w-full mobile-input border rounded-xl px-3 py-2.5 text-xs"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>{v.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold mobile-muted block mb-1">រចនាបថបកប្រែ (Style)</label>
                  <select
                    value={dubStyle}
                    onChange={(e) => setDubStyle(e.target.value)}
                    className="w-full mobile-input border rounded-xl px-3 py-2.5 text-xs"
                  >
                    <option value="donghua">ដុងហ័រក្បាច់គុន & អមតៈ (Donghua)</option>
                    <option value="drama">រឿងភាគមនោសញ្ចេតនា (Drama)</option>
                    <option value="natural">សាមញ្ញធម្មជាតិ (Natural)</option>
                  </select>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="mobile-muted">កម្រិតភ្លេងដើម (BGM): {Math.round(bgmVolume * 100)}%</span>
                  <input
                    type="range"
                    min="0"
                    max="0.7"
                    step="0.05"
                    value={bgmVolume}
                    onChange={(e) => setBgmVolume(Number(e.target.value))}
                    className="w-36 accent-indigo-500"
                  />
                </div>
              </div>

              {/* Pro Shield Toggles */}
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={() => setHardsubBlur((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                    hardsubBlur ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300' : 'mobile-input'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5 text-cyan-400" />
                  {hardsubBlur ? 'លុបអក្សរចិន: ON' : 'លុបអក្សរចិន'}
                </button>
                <button
                  type="button"
                  onClick={() => setAntiCopyright((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                    antiCopyright ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'mobile-input'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                  {antiCopyright ? 'Anti-Copyright: ON' : 'Anti-Copyright'}
                </button>
              </div>

              <button
                onClick={handleRunMobileDub}
                disabled={dubBusy}
                className="w-full py-3 rounded-xl mobile-btn-primary disabled:opacity-50 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {dubBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                {dubBusy ? 'កំពុងបញ្ចូលសំឡេងលើ Cloud...' : 'បញ្ចូលសំឡេងខ្មែរស្វ័យប្រវត្តិ'}
              </button>

              {dubError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-400 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{dubError}</span>
                </div>
              )}
              {dubStatus && !dubError && (
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-400 flex items-center gap-2">
                  {dubBusy ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                  <span>{dubStatus}</span>
                </div>
              )}
            </div>

            {/* Video Preview + Download MP4 */}
            {dubResultUrl && (
              <div className="mobile-card rounded-2xl p-4 space-y-3">
                <div className="text-xs font-bold mobile-title">វីដេអូនិយាយខ្មែររួចរាល់ (Preview)</div>
                <video src={dubResultUrl} controls playsInline className="w-full rounded-xl bg-black max-h-64" />
                <a
                  href={dubResultUrl}
                  download="AI_Dubber_Khmer.mp4"
                  className="w-full py-3 rounded-xl mobile-btn-emerald text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> ទាញយកវីដេអូ MP4 ចូលទូរស័ព្ទ
                </a>
                {dubLines.length > 0 && (
                  <div className="space-y-1.5 pt-2 max-h-48 overflow-y-auto">
                    {dubLines.map((l, i) => (
                      <div key={i} className="p-2 rounded-lg mobile-input border text-[11px]">
                        <span className="font-mono text-indigo-400 mr-1.5">#{i + 1}</span>
                        <span>{l.translated || l.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: AI VIRAL RECAP */}
        {tab === 'recap' && (
          <div className="space-y-4 mobile-tab-in">
            <div className="mobile-card rounded-2xl p-4 space-y-3">
              <div className="text-sm font-bold mobile-title flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                AI សង្ខេបរឿងស្វ័យប្រវត្តិ (Viral Recap)
              </div>

              <label className="block w-full p-5 rounded-xl border-2 border-dashed border-cyan-500/35 text-center cursor-pointer">
                <input type="file" accept="video/*" className="hidden" onChange={(e) => setRecapFile(e.target.files?.[0] || null)} />
                <Upload className="w-7 h-7 text-cyan-400 mx-auto mb-1.5" />
                <div className="text-xs font-bold mobile-title">{recapFile ? recapFile.name : 'ជ្រើសវីដេអូរឿងសម្រាប់សង្ខេប'}</div>
                <div className="text-[11px] mobile-muted mt-0.5">AI សរសេរអត្ថបទអ្នកនិទានខ្មែរ + បញ្ចូលសំឡេងសម្រាប់ Reels / TikTok</div>
              </label>

              <select
                value={recapStyle}
                onChange={(e) => setRecapStyle(e.target.value)}
                className="w-full mobile-input border rounded-xl px-3 py-2.5 text-xs"
              >
                <option value="donghua_epic">អ្នកនិទានដុងហ័រក្បាច់គុន (Epic Donghua)</option>
                <option value="drama_hook">សង្ខេបរឿងភាគចិនជក់ចិត្ត (Viral Drama)</option>
                <option value="reels_fast">សង្ខេបលឿន Reels / TikTok</option>
              </select>

              <select
                value={recapVoice}
                onChange={(e) => setRecapVoice(e.target.value)}
                className="w-full mobile-input border rounded-xl px-3 py-2.5 text-xs"
              >
                <option value="km-KH-PisethNeural">ពិសិដ្ឋ (Khmer Male Narrator)</option>
                <option value="km-KH-SreymomNeural">ស្រីមុំ (Khmer Female Narrator)</option>
              </select>

              <button
                onClick={handleRunMobileRecap}
                disabled={recapBusy}
                className="w-full py-3 rounded-xl mobile-btn-primary disabled:opacity-50 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {recapBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {recapBusy ? 'AI កំពុងសង្ខេបរឿង...' : 'បង្កើតវីដេអូ Viral Recap ឥឡូវ'}
              </button>

              {recapError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-400">{recapError}</div>
              )}
              {recapStatus && !recapError && (
                <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-400">{recapStatus}</div>
              )}
            </div>

            {recapResultUrl && (
              <div className="mobile-card rounded-2xl p-4 space-y-3">
                {recapHook && <div className="text-xs font-bold text-cyan-400">{recapHook}</div>}
                <video src={recapResultUrl} controls playsInline className="w-full rounded-xl bg-black max-h-64" />
                {recapScript && (
                  <div className="p-3 rounded-xl mobile-input border text-xs leading-relaxed">{recapScript}</div>
                )}
                <a
                  href={recapResultUrl}
                  download="AI_Dubber_Recap.mp4"
                  className="w-full py-3 rounded-xl mobile-btn-emerald text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> ទាញយក Recap MP4
                </a>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: VOICES & SERIES MEMORY */}
        {tab === 'voices' && (
          <div className="space-y-4 mobile-tab-in">
            <div className="mobile-card rounded-2xl p-4 space-y-3">
              <div className="text-sm font-bold mobile-title flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-indigo-400" />
                សាកស្ដាប់សំឡេងខ្មែរ (Cloud Voice Preview)
              </div>
              <textarea
                rows={2}
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                className="w-full mobile-input border rounded-xl px-3 py-2 text-xs"
              />
              <div className="space-y-2">
                {VOICE_OPTIONS.filter((v) => v.id !== 'auto:gender').map((v) => (
                  <div key={v.id} className="p-3 rounded-xl mobile-input border flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold mobile-title">{v.label}</div>
                      <div className="text-[10px] mobile-muted">{v.gender} • Cloud AWS EC2</div>
                    </div>
                    <button
                      onClick={() => handlePreviewVoice(v.id)}
                      disabled={!!previewBusy}
                      className="px-3.5 py-1.5 rounded-lg mobile-btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {previewBusy === v.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                      ស្ដាប់
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="mobile-card rounded-2xl p-4 space-y-3">
              <div className="text-sm font-bold mobile-title flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-400" />
                Series Memory & វចនានុក្រមរឿង
              </div>
              <div className="flex gap-2">
                {SERIES_TEMPLATES.map((st) => (
                  <button
                    key={st.id}
                    onClick={() => { setDubStyle(st.style); setDubGlossary(st.glossary); }}
                    className="flex-1 py-2 px-2.5 rounded-xl mobile-input border text-[11px] font-semibold cursor-pointer"
                  >
                    {st.name}
                  </button>
                ))}
              </div>
              <textarea
                rows={5}
                value={dubGlossary}
                onChange={(e) => setDubGlossary(e.target.value)}
                className="w-full mobile-input border rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>
        )}

        {/* TAB 4: ADMIN CONTROL PANEL */}
        {tab === 'admin' && (
          <div className="space-y-4 mobile-tab-in">
            {!adminUnlocked ? (
              <div className="mobile-card rounded-2xl p-5 space-y-3">
                <div className="text-sm font-bold mobile-title flex items-center gap-2">
                  <Lock className="w-4 h-4 text-indigo-400" />
                  Admin Control Panel (AWS EC2)
                </div>
                <input
                  type="password"
                  value={adminToken}
                  onChange={(e) => setAdminToken(e.target.value)}
                  placeholder="Admin Token (ឧ. aidubber-admin-2026)"
                  className="w-full mobile-input border rounded-xl px-3 py-2.5 text-xs"
                />
                {adminMsg && <div className="text-xs text-rose-400">{adminMsg}</div>}
                <button
                  onClick={() => loadAdmin(adminToken)}
                  disabled={adminBusy}
                  className="w-full py-2.5 rounded-xl mobile-btn-primary text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {adminBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  ចូលផ្ទាំងគ្រប់គ្រង Admin
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="mobile-card rounded-xl p-3">
                    <div className="text-[11px] mobile-muted flex items-center gap-1"><Users className="w-3.5 h-3.5 text-emerald-400" /> Online</div>
                    <div className="text-xl font-bold text-emerald-400 mt-1">{adminData?.onlineCount ?? 0}</div>
                  </div>
                  <div className="mobile-card rounded-xl p-3">
                    <div className="text-[11px] mobile-muted flex items-center gap-1"><Cpu className="w-3.5 h-3.5 text-cyan-400" /> Cloud Requests</div>
                    <div className="text-xl font-bold text-cyan-400 mt-1">{adminData?.requests ?? 0}</div>
                  </div>
                </div>

                <div className="mobile-card rounded-2xl p-4 space-y-2.5">
                  <div className="text-xs font-bold mobile-title flex items-center gap-1.5">
                    <Radio className="w-4 h-4 text-cyan-400" /> ផ្សាយសារជូនដំណឹងចូល App គ្រប់គ្នា
                  </div>
                  <textarea
                    rows={2}
                    value={adminBroadcastInput}
                    onChange={(e) => setAdminBroadcastInput(e.target.value)}
                    placeholder="សរសេរសារជូនដំណឹង..."
                    className="w-full mobile-input border rounded-xl px-3 py-2 text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        await fetch(`${EC2_API}/api/admin/broadcast`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
                          body: JSON.stringify({ announcement: adminBroadcastInput.trim(), announcementType: 'info' }),
                        });
                        setAdminMsg('បានផ្សាយដំណឹងរួចរាល់!');
                        loadAdmin(adminToken);
                      }}
                      className="flex-1 py-2 rounded-xl mobile-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> ផ្សាយ
                    </button>
                    <button
                      onClick={async () => {
                        await fetch(`${EC2_API}/api/admin/broadcast`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
                          body: JSON.stringify({ announcement: '', announcementType: 'info' }),
                        });
                        setAdminBroadcastInput('');
                        setAdminMsg('បានលុបដំណឹង!');
                        loadAdmin(adminToken);
                      }}
                      className="px-3.5 py-2 rounded-xl mobile-input border text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> លុប
                    </button>
                  </div>
                </div>

                <div className="mobile-card rounded-2xl p-4 space-y-2.5">
                  <div className="text-xs font-bold mobile-title">Link VoxCPM2 GPU (Kaggle / Colab)</div>
                  <input
                    type="url"
                    value={adminVoxUrl}
                    onChange={(e) => setAdminVoxUrl(e.target.value)}
                    placeholder="https://xxxx.trycloudflare.com"
                    className="w-full mobile-input border rounded-xl px-3 py-2 text-xs"
                  />
                  <button
                    onClick={async () => {
                      await fetch(`${EC2_API}/api/set_upstream`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
                        body: JSON.stringify({ voxcpm2Url: adminVoxUrl.trim() }),
                      });
                      setAdminMsg('បានអាប់ដេត GPU URL រួចរាល់!');
                      loadAdmin(adminToken);
                    }}
                    className="w-full py-2 rounded-xl mobile-btn-emerald text-xs font-bold cursor-pointer"
                  >
                    Update GPU URL លើ EC2
                  </button>
                  {adminMsg && <div className="text-xs text-emerald-400">{adminMsg}</div>}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 5: SETTINGS & AUTO-UPDATE */}
        {tab === 'settings' && (
          <div className="space-y-4 mobile-tab-in">
            <div className="mobile-card rounded-2xl p-4 space-y-3">
              <div className="text-sm font-bold mobile-title flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-400" />
                ការកំណត់ API & គណនី
              </div>
              <div>
                <label className="text-[11px] font-semibold mobile-muted block mb-1">Gemini API Key (សម្រាប់បកប្រែ & សង្ខេបរឿង)</label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => { setGeminiKey(e.target.value); localStorage.setItem('m_gemini_key', e.target.value); }}
                  placeholder="AIzaSy..."
                  className="w-full mobile-input border rounded-xl px-3 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold mobile-muted block mb-1">អ៊ីមែលអ្នកប្រើ (Optional)</label>
                <input
                  type="email"
                  value={userEmail}
                  onChange={(e) => { setUserEmail(e.target.value); localStorage.setItem('m_email', e.target.value); }}
                  placeholder="yourname@gmail.com"
                  className="w-full mobile-input border rounded-xl px-3 py-2.5 text-xs"
                />
              </div>
            </div>

            <div className="mobile-card rounded-2xl p-4 space-y-3">
              <div className="text-sm font-bold mobile-title flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-cyan-400" />
                Online Auto-Update (Cloud OTA)
              </div>
              <p className="text-xs mobile-muted">
                Version បច្ចុប្បន្ន៖ v{MOBILE_VERSION} — ទាញយកតែផ្នែកផ្លាស់ប្តូរក្នុង ១ វិនាទី មិនបាច់ Install .apk សារថ្មី។
              </p>
              <button
                onClick={() => { setShowUpdate(true); checkMobileUpdate(false); }}
                className="w-full py-2.5 rounded-xl mobile-btn-primary text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" /> ពិនិត្យ Update ឥឡូវនេះ
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Clean Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 mobile-bar border-t px-2 py-2 flex items-center justify-around backdrop-blur-lg z-30">
        {navItems.map((it) => {
          const Icon = it.icon;
          const active = tab === it.id;
          return (
            <button
              key={it.id}
              onClick={() => setTab(it.id)}
              className={`flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl cursor-pointer transition-colors ${
                active ? 'text-indigo-400 font-bold' : 'mobile-muted'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'scale-110 transition-transform' : ''}`} />
              <span className="text-[10px] leading-none">{it.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Online Auto-Update Modal (100% Light & Dark Adaptive, Zero Emojis) */}
      {showUpdate && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl p-[1.5px] bg-gradient-to-br from-cyan-400/80 via-indigo-500/60 to-violet-500/75 shadow-2xl">
            <div className="rounded-[15px] mobile-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold mobile-title">Update កម្មវិធី</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full mobile-input border">v{MOBILE_VERSION}</span>
                </div>
                <button onClick={() => setShowUpdate(false)} className="p-1.5 rounded-lg mobile-input border cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <div className="text-sm font-bold mobile-title">AI Dubber Studio Mobile v{updateInfo.version}</div>
                <div className="text-xs mobile-muted">
                  ទាញយកតែផ្នែកដែលបានផ្លាស់ប្តូរ៖ {updateInfo.sizeLabel}
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-[11px] text-indigo-400 font-semibold">
                  API: {updateInfo.apiSummary}
                </div>
                <ul className="space-y-1.5 text-xs mobile-title leading-relaxed">
                  {updateInfo.changelog.map((c, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-cyan-400 font-bold">•</span>
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-2">
                {updateInfo.status === 'available' ? (
                  <button onClick={applyHotUpdate} className="px-4 py-2 rounded-xl mobile-btn-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> ទាញយក Update
                  </button>
                ) : (
                  <button onClick={() => checkMobileUpdate(false)} className="px-4 py-2 rounded-xl mobile-btn-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <RefreshCw className="w-3.5 h-3.5" /> ពិនិត្យម្តងទៀត
                  </button>
                )}
                <button onClick={() => setShowUpdate(false)} className="px-4 py-2 rounded-xl mobile-input border text-xs font-semibold cursor-pointer">
                  បិទផ្ទាំង
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
