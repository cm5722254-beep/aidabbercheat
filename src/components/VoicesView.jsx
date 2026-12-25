import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Volume2,
  Check,
  Loader2,
  Sparkles,
  Search,
  Play,
  Square,
  Mic,
  Upload,
  Wand2,
  Trash2,
  AudioWaveform,
  Cpu,
  Download,
  Power,
  Crown,
  Headphones,
  Mic2,
} from 'lucide-react';
import { VOICE_CATALOG } from '../data/voices';
import { getUiText } from '../data/i18n';

const GEMINI_PROMPT_PRESETS = [
  {
    label: 'Drama Lead Male',
    prompt: 'Warm, expressive Khmer male drama lead actor, natural human emotion, clear articulation, realistic conversational pacing',
  },
  {
    label: 'Drama Lead Female',
    prompt: 'Soft, emotional Khmer female drama actress, natural human warmth, gentle dramatic tone, lifelike pacing',
  },
  {
    label: 'Cinema Narrator',
    prompt: 'Deep, calm cinematic storyteller voice, authoritative yet warm, clear studio presence',
  },
  {
    label: 'Action / Intense',
    prompt: 'Energetic, urgent, intense dramatic voice with strong emotional projection and crisp consonants',
  },
];

export default function VoicesView({
  settings,
  envInfo,
  bundledVoices = [],
  donghuaVoices = [],
  uiLang = 'en',
  onChangeSettings,
  onSelectDefaultVoice,
  onPreviewVoice,
  onAddLog,
}) {
  const t = (key) => getUiText(uiLang, key);
  const [filterLang, setFilterLang] = useState('all');
  const [search, setSearch] = useState('');
  const [customText, setCustomText] = useState('');
  const [loadingId, setLoadingId] = useState('');
  const [playingId, setPlayingId] = useState('');
  const audioRef = useRef(null);

  // VoxCPM2 & Gemini Prompt Studio state
  const [studioTab, setStudioTab] = useState('clone'); // 'clone' | 'prompt'
  const [cloneName, setCloneName] = useState('');
  const [cloneRefPath, setCloneRefPath] = useState('');
  const [cloneEngine, setCloneEngine] = useState('edge');
  const [cloningBusy, setCloningBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecRef = useRef(null);
  const recTimerRef = useRef(null);
  const recChunksRef = useRef([]);

  const [promptName, setPromptName] = useState('');
  const [promptText, setPromptText] = useState('');
  const [promptBaseVoice, setPromptBaseVoice] = useState('auto');
  const [studioNotice, setStudioNotice] = useState('');
  const [voxStatus, setVoxStatus] = useState({ checking: false, online: false, msg: '' });
  const [localVox, setLocalVox] = useState({ installed: false, running: false, installing: false, url: '' });
  const [localVoxBusy, setLocalVoxBusy] = useState(false);

  const refreshLocalVoxStatus = async () => {
    try {
      const st = await window.studioAPI?.voxcpm2Status?.();
      if (st) setLocalVox(st);
    } catch {}
  };

  useEffect(() => {
    refreshLocalVoxStatus();
  }, []);

  const handleInstallLocalVox = async () => {
    if (localVoxBusy || !window.studioAPI?.voxcpm2Install) return;
    const hasNvidia = Boolean(envInfo?.nvidiaGpu?.available);
    setLocalVoxBusy(true);
    setStudioNotice(
      hasNvidia
        ? `Installing VoxCPM2 + PyTorch CUDA for ${envInfo.nvidiaGpu.name}... (watch Logs at bottom)`
        : 'Installing VoxCPM2 (CPU runtime)... Note: NVIDIA GPU is recommended for fast neural cloning.'
    );
    try {
      await window.studioAPI.voxcpm2Install({ useCuda: hasNvidia });
      await refreshLocalVoxStatus();
      setStudioNotice('VoxCPM2 installed successfully! Click "Start Server" to activate neural voice cloning.');
    } catch (err) {
      setStudioNotice(`VoxCPM2 install note: ${err?.message || String(err)}`);
    } finally {
      setLocalVoxBusy(false);
    }
  };

  const handleToggleLocalVox = async () => {
    if (localVoxBusy) return;
    setLocalVoxBusy(true);
    try {
      if (localVox.running) {
        await window.studioAPI?.voxcpm2Stop?.();
        await refreshLocalVoxStatus();
        setVoxStatus({ checking: false, online: false, msg: 'Local VoxCPM2 server stopped' });
      } else {
        const res = await window.studioAPI?.voxcpm2Start?.({ port: 7860 });
        await refreshLocalVoxStatus();
        if (res?.url) {
          onChangeSettings?.({ ...settings, voxcpm2ServerUrl: res.url });
          setVoxStatus({ checking: false, online: true, msg: `Local VoxCPM2 running at ${res.url}` });
        }
      }
    } catch (err) {
      setStudioNotice(`VoxCPM2 server note: ${err?.message || String(err)}`);
    } finally {
      setLocalVoxBusy(false);
    }
  };

  const handleTestVoxServer = async () => {
    const url = (settings.voxcpm2ServerUrl || '').trim();
    if (!url || !window.studioAPI?.runEngine) {
      setVoxStatus({ checking: false, online: false, msg: 'Leave blank to use Built-in Fast Online Acoustic Clone (0% CPU)' });
      return;
    }
    setVoxStatus({ checking: true, online: false, msg: 'Testing VoxCPM2 server...' });
    try {
      const res = await window.studioAPI.runEngine('check_voxcpm2', { voxcpm2ServerUrl: url });
      setVoxStatus({ checking: false, online: !!res?.online, msg: res?.message || '' });
    } catch (err) {
      setVoxStatus({ checking: false, online: false, msg: err?.message || 'Unreachable' });
    }
  };

  const handlePlayOriginalRef = (voice) => {
    const refPath = voice.meta?.refAudioPath;
    if (!refPath || !window.studioAPI) return;
    const key = `ref:${voice.id}`;
    if (playingId === key && audioRef.current) {
      audioRef.current.pause();
      setPlayingId('');
      return;
    }
    if (audioRef.current) audioRef.current.pause();
    const audio = new Audio(window.studioAPI.mediaUrl(refPath));
    audioRef.current = audio;
    setPlayingId(key);
    audio.onended = () => setPlayingId('');
    audio.onerror = () => setPlayingId('');
    audio.play().catch(() => setPlayingId(''));
  };

  const clonedVoices = Array.isArray(settings.clonedVoices) ? settings.clonedVoices : [];

  const allVoices = useMemo(() => {
    const mappedClones = clonedVoices.map((cv) => ({
      id: cv.id,
      name: cv.name,
      lang: 'km',
      langLabel: cv.id.startsWith('gemini_prompt:') ? 'Gemini Prompt' : 'My VoxCPM2',
      gender: cv.gender === 'female' ? 'Female' : cv.gender === 'male' ? 'Male' : 'Custom AI',
      engine: cv.id.startsWith('gemini_prompt:')
        ? 'Gemini Prompt AI'
        : `VoxCPM2 (${cv.f0Hz ? `${cv.f0Hz}Hz` : 'Cloned'})`,
      sample: 'សួស្តី! នេះគឺជាសំឡេង Clone បែបធម្មជាតិដូចមនុស្សនិយាយពិតប្រាកដពី AI Dubber។',
      isCustom: true,
      meta: cv,
    }));
    const mappedDonghua = donghuaVoices.map((dv) => ({
      id: dv.id,
      name: dv.name,
      lang: 'km',
      langLabel: 'Donghua / Anime',
      gender: dv.gender === 'female' ? 'Female' : 'Male',
      engine: `Donghua VoxCPM2 (${dv.f0Hz ? `${dv.f0Hz}Hz` : 'Ready'})`,
      sample: 'សួស្តី! នេះគឺជាសំឡេងតួអង្គដុងហ័រសម្រាប់បញ្ចូលសំឡេងរឿងគំនូរជីវចល 3D ចិន។',
      isDonghuaProfile: true,
      meta: dv,
    }));
    const mappedBundled = bundledVoices.map((vp) => ({
      id: vp.id,
      name: vp.name,
      lang: 'km',
      langLabel: 'VoxCPM2 Bank',
      gender: vp.gender === 'female' ? 'Female' : 'Male',
      engine: `VoxCPM2 Profile (${vp.f0Hz ? `${vp.f0Hz}Hz` : 'Ready'})`,
      sample: 'សួស្តី! នេះគឺជាសំឡេងតួអង្គ VoxCPM2 សម្រាប់បញ្ចូលសំឡេងរឿងភាគខ្មែរ។',
      isBundledProfile: true,
      meta: vp,
    }));
    return [...mappedClones, ...mappedDonghua, ...mappedBundled, ...VOICE_CATALOG];
  }, [clonedVoices, donghuaVoices, bundledVoices]);

  const filtered = allVoices.filter((v) => {
    const matchLang =
      filterLang === 'all' ||
      (filterLang === 'donghua'
        ? v.isDonghuaProfile || v.id === 'auto:donghua-cast'
        : filterLang === 'cloned'
        ? v.isCustom
        : filterLang === 'bundled'
        ? v.isBundledProfile
        : v.lang === filterLang);
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      v.name.toLowerCase().includes(q) ||
      v.langLabel.toLowerCase().includes(q) ||
      v.engine.toLowerCase().includes(q);
    return matchLang && matchSearch;
  });

  const handlePlay = async (voice) => {
    if (playingId === voice.id && audioRef.current) {
      audioRef.current.pause();
      setPlayingId('');
      return;
    }
    setLoadingId(voice.id);
    try {
      const audioPath = await onPreviewVoice(voice.id, customText.trim() || voice.sample);
      if (audioPath && window.studioAPI) {
        if (audioRef.current) audioRef.current.pause();
        const audio = new Audio(window.studioAPI.mediaUrl(audioPath));
        audioRef.current = audio;
        setPlayingId(voice.id);
        audio.onended = () => setPlayingId('');
        audio.onerror = () => setPlayingId('');
        await audio.play();
      }
    } catch (err) {
      setStudioNotice(`Preview error: ${err?.message || String(err)}`);
    } finally {
      setLoadingId('');
    }
  };

  const handlePickReferenceAudio = async () => {
    if (!window.studioAPI?.openAudio) return;
    const picked = await window.studioAPI.openAudio();
    if (picked) {
      setCloneRefPath(picked);
      setStudioNotice(`Selected reference audio: ${picked.split(/[/\\]/).pop()}`);
    }
  };

  const handleToggleRecord = async () => {
    if (recording) {
      try {
        mediaRecRef.current?.stop();
      } catch {
        // ignore
      }
      clearInterval(recTimerRef.current);
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      recChunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recChunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: 'audio/webm' });
        const buf = new Uint8Array(await blob.arrayBuffer());
        if (window.studioAPI?.saveVoiceRecording) {
          const savedPath = await window.studioAPI.saveVoiceRecording({
            bytes: Array.from(buf),
            fileName: `mic_clone_${Date.now()}.webm`,
          });
          setCloneRefPath(savedPath);
          setStudioNotice(`Recorded ${recSeconds}s voice sample — ready to clone!`);
        }
      };
      mediaRecRef.current = mr;
      mr.start();
      setRecSeconds(0);
      setRecording(true);
      recTimerRef.current = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch (err) {
      setStudioNotice(`Microphone error: ${err?.message || String(err)}`);
    }
  };

  const handleCreateVoxClone = async () => {
    if (!cloneRefPath || cloningBusy || !window.studioAPI?.runEngine) return;
    setCloningBusy(true);
    setStudioNotice('Extracting VoxCPM2 acoustic voice profile (F0, timbre, warmth)...');
    try {
      const res = await window.studioAPI.runEngine('analyze_voice_clone', {
        refAudioPath: cloneRefPath,
        baseEngine: cloneEngine,
      });
      const prof = res?.profile;
      if (!prof) throw new Error('Could not extract voice profile.');

      const label =
        cloneName.trim() || `VoxCPM2 ${prof.gender === 'female' ? 'Female' : 'Male'} #${clonedVoices.length + 1}`;
      const newVoice = {
        id: `voxcpm2:${Date.now()}`,
        name: label,
        refAudioPath: cloneRefPath,
        ...prof,
      };
      const nextClones = [newVoice, ...clonedVoices];
      onChangeSettings?.({ ...settings, clonedVoices: nextClones, defaultVoice: newVoice.id });
      setCloneName('');
      setCloneRefPath('');
      setStudioNotice(
        `Cloned "${label}" (${prof.f0Hz}Hz ${prof.gender}, pitch ${prof.pitchShiftHz >= 0 ? '+' : ''}${prof.pitchShiftHz}Hz) & set as Default!`
      );
      onAddLog?.(`Voice Clone: Created VoxCPM2 profile "${label}" (${prof.f0Hz}Hz ${prof.gender})`);
    } catch (err) {
      setStudioNotice(`Clone failed: ${err?.message || String(err)}`);
    } finally {
      setCloningBusy(false);
    }
  };

  const handleCreatePromptVoice = () => {
    const pText = promptText.trim();
    if (!pText) return;
    const label = promptName.trim() || `Gemini Actor #${clonedVoices.length + 1}`;
    const newVoice = {
      id: `gemini_prompt:${Date.now()}`,
      name: label,
      prompt: pText,
      baseVoice: promptBaseVoice === 'auto' ? '' : `gemini:${promptBaseVoice}`,
      gender: /female|woman|girl|actress|ស្រី|កញ្ញា/i.test(pText) ? 'female' : 'male',
    };
    const nextClones = [newVoice, ...clonedVoices];
    onChangeSettings?.({ ...settings, clonedVoices: nextClones, defaultVoice: newVoice.id });
    setPromptName('');
    setPromptText('');
    setStudioNotice(`Created Gemini Prompt Voice "${label}" & set as Default!`);
    onAddLog?.(`Voice Studio: Created Gemini Prompt Voice "${label}"`);
  };

  const handleDeleteClone = (id) => {
    const nextClones = clonedVoices.filter((c) => c.id !== id);
    const nextDefault = settings.defaultVoice === id ? 'auto:km-KH' : settings.defaultVoice;
    onChangeSettings?.({ ...settings, clonedVoices: nextClones, defaultVoice: nextDefault });
  };

  const hasActiveGeminiKey =
    (Array.isArray(settings.geminiKeys) && settings.geminiKeys.some((k) => k.enabled && k.key)) ||
    !!(settings.geminiApiKey || '').trim();

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden p-6 gap-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">
            {t('voices.title')}
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            {t('voices.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search voices..."
              className="bg-zinc-900/90 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500 w-48"
            />
          </div>
          <select
            value={filterLang}
            onChange={(e) => setFilterLang(e.target.value)}
            className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Voices ({allVoices.length})</option>
            <option value="donghua">Donghua / Anime Bank ({donghuaVoices.length})</option>
            <option value="bundled">Voice Clone Bank ({bundledVoices.length})</option>
            <option value="cloned">My Cloned &amp; Prompt Voices ({clonedVoices.length})</option>
            <option value="km">Khmer (ខ្មែរ)</option>
            <option value="en">English</option>
            <option value="vi">Vietnamese</option>
            <option value="zh-CN">Chinese</option>
            <option value="ja">Japanese</option>
            <option value="ko">Korean</option>
            <option value="multi">Gemini Multilingual</option>
          </select>
        </div>
      </div>

      {/* VoxCPM2 Voice Clone & Gemini Prompt Studio */}
      <div className="studio-glass rounded-2xl p-4 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <AudioWaveform className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-semibold text-zinc-100">
              {t('voices.studioTitle')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setStudioTab('clone')}
              className={`px-3 py-1 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                studioTab === 'clone'
                  ? 'bg-indigo-500/20 border border-indigo-500/40 text-indigo-200'
                  : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Mic className="w-3.5 h-3.5" /> {t('voices.tabClone')}
            </button>
            <button
              onClick={() => setStudioTab('prompt')}
              className={`px-3 py-1 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                studioTab === 'prompt'
                  ? 'bg-violet-500/20 border border-violet-500/40 text-violet-200'
                  : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" /> {t('voices.tabPrompt')}
            </button>
          </div>
        </div>

        {studioTab === 'clone' ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-12 gap-2.5 items-center">
              <input
                value={cloneName}
                onChange={(e) => setCloneName(e.target.value)}
                placeholder="Voice Name (e.g. My Voice / Actor Male)"
                className="col-span-3 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500"
              />
              <button
                onClick={handleToggleRecord}
                className={`col-span-2 px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer border ${
                  recording
                    ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                    : 'bg-zinc-950 hover:bg-zinc-800 border-zinc-800 text-zinc-200'
                }`}
              >
                <Mic className="w-3.5 h-3.5 text-rose-400" />
                {recording ? `Stop (${recSeconds}s)` : 'Record Mic'}
              </button>
              <button
                onClick={handlePickReferenceAudio}
                className="col-span-3 px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-200 flex items-center justify-center gap-1.5 truncate cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">
                  {cloneRefPath ? cloneRefPath.split(/[/\\]/).pop() : 'Upload Audio / Video'}
                </span>
              </button>
              <select
                value={cloneEngine}
                onChange={(e) => setCloneEngine(e.target.value)}
                className="col-span-2 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
              >
                <option value="edge">Free Khmer Natural</option>
                <option value="gemini">Gemini 3.1 Actor</option>
              </select>
              <button
                onClick={handleCreateVoxClone}
                disabled={!cloneRefPath || cloningBusy}
                className="col-span-2 px-3 py-1.5 rounded-xl studio-btn-primary disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {cloningBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {cloningBusy ? 'Cloning...' : 'Clone Voice'}
              </button>
            </div>

            {/* Universal Open-Source VoxCPM2 Engine Bar (Auto-Detects NVIDIA GPU on ANY PC + Cloud URL + Fast Fallback) */}
            <div className="pt-2 border-t border-zinc-800/70 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Cpu className={`w-3.5 h-3.5 ${envInfo?.nvidiaGpu?.available ? 'text-emerald-400' : 'text-amber-400'}`} />
                  {envInfo?.nvidiaGpu?.available ? (
                    <span className="text-emerald-300 font-medium">
                      NVIDIA GPU Ready: {envInfo.nvidiaGpu.name} ({envInfo.nvidiaGpu.vramGb} GB VRAM)
                    </span>
                  ) : (
                    <span className="text-zinc-400">
                      No NVIDIA GPU on this PC — Fast Online Mode active (0% CPU) • NVIDIA GPU PCs unlock local VoxCPM2 automatically
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {!localVox.installed ? (
                    <button
                      onClick={handleInstallLocalVox}
                      disabled={localVoxBusy}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-[11px] font-medium text-emerald-300 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      {localVoxBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                      {localVoxBusy ? 'Installing...' : envInfo?.nvidiaGpu?.available ? 'Install VoxCPM2 (NVIDIA GPU)' : 'Install Local VoxCPM2'}
                    </button>
                  ) : (
                    <button
                      onClick={handleToggleLocalVox}
                      disabled={localVoxBusy}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                        localVox.running
                          ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/35 text-rose-300'
                          : 'bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-500/35 text-emerald-300'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      {localVox.running ? 'Stop Local VoxCPM2' : 'Start Local VoxCPM2'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-zinc-400 shrink-0">VoxCPM2 Server URL:</span>
                <input
                  value={settings.voxcpm2ServerUrl || ''}
                  onChange={(e) => onChangeSettings?.({ ...settings, voxcpm2ServerUrl: e.target.value })}
                  placeholder="http://127.0.0.1:7860 or Cloud GPU URL (leave blank for Instant Online Acoustic Clone)"
                  className="flex-1 min-w-48 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handleTestVoxServer}
                  disabled={voxStatus.checking}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer shrink-0"
                >
                  {voxStatus.checking ? 'Testing...' : 'Test Server'}
                </button>
                <button
                  onClick={() => window.studioAPI?.openExternal('https://colab.research.google.com/')}
                  title="Open Google Colab (upload colab/VoxCPM2_Colab_Server.ipynb for FREE T4 GPU)"
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[11px] font-medium text-amber-300 cursor-pointer shrink-0"
                >
                  Open Colab Free GPU
                </button>
                {voxStatus.msg && (
                  <span className={`text-[10px] ${voxStatus.online ? 'text-emerald-400' : 'text-zinc-400'}`}>
                    {voxStatus.msg}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2">
              <input
                value={promptName}
                onChange={(e) => setPromptName(e.target.value)}
                placeholder="AI Voice Name (e.g. Emotional Drama Lead)"
                className="col-span-4 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <select
                value={promptBaseVoice}
                onChange={(e) => setPromptBaseVoice(e.target.value)}
                className="col-span-3 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
              >
                <option value="auto">Auto-Pick Base Voice</option>
                <option value="Puck">Gemini Puck (Male)</option>
                <option value="Kore">Gemini Kore (Female)</option>
                <option value="Fenrir">Gemini Fenrir (Deep Male)</option>
                <option value="Aoede">Gemini Aoede (Warm Female)</option>
                <option value="Charon">Gemini Charon (Narrator)</option>
                <option value="Zephyr">Gemini Zephyr (Bright Female)</option>
              </select>
              <div className="col-span-5 flex items-center gap-1 overflow-x-auto">
                {GEMINI_PROMPT_PRESETS.map((pr) => (
                  <button
                    key={pr.label}
                    onClick={() => {
                      if (!promptName) setPromptName(pr.label);
                      setPromptText(pr.prompt);
                    }}
                    className="px-2 py-1 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[10px] text-zinc-300 whitespace-nowrap cursor-pointer"
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <input
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="Describe the voice style, emotion, age, and tone (e.g. Warm realistic Khmer actor, emotional and natural)..."
                className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <button
                onClick={handleCreatePromptVoice}
                disabled={!promptText.trim()}
                className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" /> Create AI Voice
              </button>
            </div>
          </div>
        )}

        {studioNotice && (
          <div className="text-[11px] px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-emerald-300">
            {studioNotice}
          </div>
        )}
      </div>

      {/* Custom preview text input */}
      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3 flex items-center gap-3 shrink-0">
        <Volume2 className="w-4 h-4 text-indigo-400 shrink-0" />
        <input
          value={customText}
          onChange={(e) => setCustomText(e.target.value)}
          placeholder="Type custom Khmer or English text to test any voice (leave blank for default sample)..."
          className="bg-transparent text-xs text-zinc-200 placeholder:text-zinc-500 flex-1 focus:outline-none"
        />
      </div>

      {/* Voice grid */}
      <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pr-1 pb-4">
        {filtered.map((v) => {
          const isDefault = settings.defaultVoice === v.id;
          const isLoading = loadingId === v.id;
          const isPlaying = playingId === v.id;
          const needsKey =
            (v.id.startsWith('gemini:') ||
              v.id.startsWith('gemini_prompt:') ||
              (v.meta?.baseEngine === 'gemini')) &&
            !hasActiveGeminiKey;

          return (
            <div
              key={v.id}
              className={`studio-card-interactive rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                isDefault
                  ? 'bg-indigo-500/10 border-indigo-500/50 shadow-sm shadow-indigo-500/15'
                  : v.isDonghuaProfile || v.id === 'auto:donghua-cast'
                  ? 'bg-amber-500/5 border-amber-500/25 hover:border-amber-500/50'
                  : v.isCustom
                  ? 'bg-rose-500/5 border-rose-500/25 hover:border-rose-500/45'
                  : 'bg-zinc-900/50 border-zinc-800/80 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`studio-icon-badge w-8 h-8 shrink-0 mt-0.5 border ${
                      v.isDonghuaProfile || v.id === 'auto:donghua-cast'
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        : v.isCustom
                        ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                        : v.id.startsWith('gemini')
                        ? 'bg-violet-500/15 border-violet-500/30 text-violet-400'
                        : v.id.startsWith('vp:') || v.id.startsWith('auto:')
                        ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-400'
                        : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    }`}
                  >
                    {v.isDonghuaProfile || v.id === 'auto:donghua-cast' ? (
                      <Crown className="w-4 h-4" />
                    ) : v.isCustom ? (
                      <Mic2 className="w-4 h-4" />
                    ) : v.id.startsWith('gemini') ? (
                      <Sparkles className="w-4 h-4" />
                    ) : v.id.startsWith('vp:') || v.id.startsWith('auto:') ? (
                      <AudioWaveform className="w-4 h-4" />
                    ) : (
                      <Headphones className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-medium text-zinc-100 truncate">{v.name}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                        {v.langLabel}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800/70 text-zinc-400">
                        {v.gender}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded ${
                          v.isDonghuaProfile || v.id === 'auto:donghua-cast'
                            ? 'bg-amber-500/15 text-amber-300'
                            : v.id.startsWith('gemini')
                            ? 'bg-violet-500/15 text-violet-300'
                            : v.id.startsWith('voxcpm2:')
                            ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {v.engine}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {isDefault && (
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Default
                    </span>
                  )}
                  {v.isCustom && (
                    <button
                      onClick={() => handleDeleteClone(v.id)}
                      title="Delete cloned voice"
                      className="p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {v.meta?.refAudioPath && (
                  <button
                    onClick={() => handlePlayOriginalRef(v)}
                    title="Play original reference voice clip"
                    className="py-1.5 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-medium text-amber-300 transition-colors cursor-pointer flex items-center gap-1"
                  >
                    {playingId === `ref:${v.id}` ? (
                      <Square className="w-3 h-3 fill-current" />
                    ) : (
                      <Volume2 className="w-3 h-3" />
                    )}
                    Ref
                  </button>
                )}
                <button
                  onClick={() => handlePlay(v)}
                  disabled={isLoading || needsKey}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
                >
                  {isLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isPlaying ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                  {isLoading ? 'Generating...' : isPlaying ? 'Stop' : needsKey ? 'Needs API Key' : 'Preview'}
                </button>
                {!isDefault && (
                  <button
                    onClick={() => onSelectDefaultVoice(v.id)}
                    className="py-1.5 px-3 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-xs font-medium text-indigo-300 transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" /> Use
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
