import React, { useState } from 'react';
import {
  Sparkles,
  Upload,
  Play,
  Loader2,
  Download,
  Wand2,
  Film,
  Mic,
  Trash2,
  Plus,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { formatTime } from '../data/voices';

const RECAP_STYLES = [
  {
    id: 'donghua_epic',
    label: 'អ្នកនិទានដុងហ័រក្បាច់គុន (Epic Donghua)',
    prompt: 'Write as a dramatic Cambodian Donghua martial arts narrator with thrilling hooks, cultivation realms (កម្រិតអធិរាជ, កម្រិតអមតៈ, ថាមពលវិញ្ញាណ), and smooth cliffhangers.',
  },
  {
    id: 'drama_hook',
    label: 'សង្ខេបរឿងភាគចិនជក់ចិត្ត (Viral C-Drama)',
    prompt: 'Write as an engaging Cambodian drama storyteller with an emotional hook in the first 3 seconds, clear plot progression, and dramatic suspense.',
  },
  {
    id: 'reels_fast',
    label: 'សង្ខេបលឿន Reels / TikTok (Fast Viral)',
    prompt: 'Write punchy, high-retention Khmer narration sentences optimized for Facebook Reels, YouTube Shorts, and TikTok viewers.',
  },
];

const RECAP_VOICES = [
  { id: 'dh:dh_epic_narrator', label: 'អ្នកនិទានរឿងដុងហ័រ (Epic Narrator — ពិរោះខ្លាំង)' },
  { id: 'dh:dh_ma_m04', label: 'តួឯកប្រុសដុងហ័រ (Main Male Hero)' },
  { id: 'dh:dh_empress_lady', label: 'ព្រះនាងធំ-ទេពធីតាធំ (Female Narrator)' },
  { id: 'km-KH-PisethNeural', label: 'ពិសិដ្ឋ (Khmer Male Cloud)' },
  { id: 'km-KH-SreymomNeural', label: 'ស្រីមុំ (Khmer Female Cloud)' },
];

export default function RecapStudioView({
  settings,
  onAddLog,
  onExportAdded,
  uiLang = 'km',
}) {
  const [videoMeta, setVideoMeta] = useState(null);
  const [workDir, setWorkDir] = useState('');
  const [recapStyle, setRecapStyle] = useState('donghua_epic');
  const [targetScenes, setTargetScenes] = useState(8);
  const [narratorVoice, setNarratorVoice] = useState('dh:dh_epic_narrator');
  const [hookTitle, setHookTitle] = useState('');
  const [scenes, setScenes] = useState([]);
  const [busy, setBusy] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [exportedPath, setExportedPath] = useState('');

  const handlePickVideo = async () => {
    if (!window.studioAPI) return;
    const p = await window.studioAPI.openVideo();
    if (!p) return;
    setErrorMsg('');
    setExportedPath('');
    setScenes([]);
    setHookTitle('');
    setBusy('probe');
    setStatusMsg('កំពុងពិនិត្យវីដេអូ...');
    try {
      const dir = await window.studioAPI.createWorkDir(`recap_${Date.now()}`);
      setWorkDir(dir);
      const meta = await window.studioAPI.runEngine('probe', { inputPath: p });
      setVideoMeta({ ...meta, path: p, name: p.split(/[\\/]/).pop() });
      setStatusMsg(`បានផ្ទុកវីដេអូ៖ ${p.split(/[\\/]/).pop()} (${formatTime(meta.duration || 0)})`);
    } catch (err) {
      setErrorMsg(err?.message || String(err));
    } finally {
      setBusy('');
    }
  };

  const getActiveGeminiKey = () => {
    const pool = Array.isArray(settings.geminiKeys) ? settings.geminiKeys : [];
    const active = pool.find((k) => k.enabled && (k.key || '').trim());
    return (active?.key || settings.geminiApiKey || '').trim();
  };

  const handleGenerateRecapScript = async () => {
    if (!videoMeta || !window.studioAPI) return;
    setErrorMsg('');
    setExportedPath('');
    setBusy('script');
    setStatusMsg('ជំហាន ១/២៖ កំពុងវិភាគសាច់រឿងទាំងមូលដោយ AI...');
    try {
      // Step 1: Extract full timed transcript via existing cloud_analyze
      const analyzed = await window.studioAPI.runEngine('cloud_analyze', {
        inputPath: videoMeta.path,
        workDir,
        targetLang: settings.targetLang || 'km',
        dialogueStyle: recapStyle === 'donghua_epic' ? 'donghua' : 'drama',
        defaultVoice: narratorVoice,
        visionFaceOcr: false,
        glossary: settings.glossary || '',
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        geminiModel: settings.geminiModel || 'gemini-3.5-flash-lite',
      });
      const rawSegs = analyzed?.segments || [];
      if (!rawSegs.length) {
        throw new Error('រកមិនឃើញសន្ទនាក្នុងវីដេអូនេះទេ។');
      }

      setStatusMsg('ជំហាន ២/២៖ AI កំពុងសរសេរ Script សង្ខេបរឿងបែប Viral Khmer...');
      const apiKey = getActiveGeminiKey();
      const styleObj = RECAP_STYLES.find((s) => s.id === recapStyle) || RECAP_STYLES[0];
      const dur = Number(videoMeta.duration || 120);

      if (apiKey) {
        const compactTranscript = rawSegs
          .slice(0, 120)
          .map((s) => `[${Number(s.start || 0).toFixed(1)}s-${Number(s.end || 0).toFixed(1)}s] ${s.translated || s.text || ''}`)
          .join('\n');

        const prompt = [
          `You are a master Cambodian Viral Video Recap Scriptwriter.`,
          styleObj.prompt,
          `Video total duration: ${dur.toFixed(1)} seconds.`,
          `Create an exciting Khmer Recap broken into EXACTLY ${targetScenes} chronological scenes covering the best moments of the story.`,
          `Return STRICT JSON only (no markdown fences):`,
          `{"hookTitle":"<catchy Khmer viral title>","scenes":[{"start":0.0,"end":12.0,"narration":"<smooth natural spoken Khmer narration for this scene>"}]}`,
          `Rules:`,
          `- Pure Khmer script only, smooth flowing spoken storytelling (no robotic short fragments).`,
          `- Each scene's start < end <= ${dur.toFixed(1)}, non-overlapping and in chronological order.`,
          `Episode transcript:`,
          compactTranscript,
        ].join('\n');

        const model = settings.geminiModel || 'gemini-3.5-flash-lite';
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7, responseMimeType: 'application/json' },
            }),
          }
        );
        if (resp.ok) {
          const data = await resp.json();
          const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const parsed = JSON.parse(txt.replace(/^```json\s*|\s*```$/g, '').trim());
          if (Array.isArray(parsed?.scenes) && parsed.scenes.length > 0) {
            setHookTitle(String(parsed.hookTitle || 'សង្ខេបរឿងពិសេស'));
            setScenes(
              parsed.scenes.map((sc, idx) => ({
                id: idx + 1,
                start: Math.max(0, Number(sc.start || 0)),
                end: Math.min(dur, Math.max(Number(sc.start || 0) + 3, Number(sc.end || 8))),
                translated: String(sc.narration || '').trim(),
                voice: narratorVoice,
                speakerId: 'NARRATOR',
                speakerGender: narratorVoice.includes('empress') || narratorVoice.includes('Sreymom') ? 'female' : 'male',
              }))
            );
            setStatusMsg(`បង្កើត Script សង្ខេបរឿង ${parsed.scenes.length} ឈុតរួចរាល់! បងអាចកែអក្សរ រួចចុច Export MP4។`);
            onAddLog?.(`[Recap Studio] Generated ${parsed.scenes.length}-scene Khmer recap script.`);
            return;
          }
        }
      }

      // Clean fallback if Gemini JSON failed: group existing translated segments into targetScenes
      const step = Math.max(1, Math.ceil(rawSegs.length / targetScenes));
      const grouped = [];
      for (let i = 0; i < rawSegs.length; i += step) {
        const chunk = rawSegs.slice(i, i + step);
        const text = chunk.map((c) => c.translated || c.text || '').filter(Boolean).join(' ');
        if (!text.trim()) continue;
        grouped.push({
          id: grouped.length + 1,
          start: Number(chunk[0].start || 0),
          end: Number(chunk[chunk.length - 1].end || Number(chunk[0].start || 0) + 5),
          translated: text,
          voice: narratorVoice,
          speakerId: 'NARRATOR',
          speakerGender: narratorVoice.includes('empress') || narratorVoice.includes('Sreymom') ? 'female' : 'male',
        });
      }
      setHookTitle('សង្ខេបសាច់រឿងពិសេស');
      setScenes(grouped);
      setStatusMsg(`រៀបចំ Script សង្ខេប ${grouped.length} ឈុតរួចរាល់!`);
    } catch (err) {
      setErrorMsg(err?.message || String(err));
    } finally {
      setBusy('');
    }
  };

  const handleExportRecap = async () => {
    if (!videoMeta || !scenes.length || !window.studioAPI) return;
    const baseName = videoMeta.name.replace(/\.[^.]+$/, '');
    const outPath = await window.studioAPI.saveVideo(`${baseName}_ViralRecap_km.mp4`);
    if (!outPath) return;

    setErrorMsg('');
    setBusy('export');
    try {
      setStatusMsg('ជំហាន ១/៣៖ កំពុងកាត់សំឡេងដើមរក្សាទុកភ្លេង BGM...');
      const sep = await window.studioAPI.runEngine('separate', {
        inputPath: videoMeta.path,
        workDir,
        separateMode: 'spleeter',
      });

      setStatusMsg('ជំហាន ២/៣៖ កំពុងបង្កើតសំឡេងអ្នកនិទានខ្មែរ...');
      const voicedScenes = scenes.map((s) => ({ ...s, voice: narratorVoice }));
      const ttsRes = await window.studioAPI.runEngine('tts_generate', {
        inputPath: videoMeta.path,
        workDir,
        segments: voicedScenes,
        defaultVoice: narratorVoice,
        clonedVoices: settings.clonedVoices || [],
        voxcpm2ServerUrl: settings.voxcpm2ServerUrl || '',
        expressiveActing: true,
        autoSync: true,
        maxSpeed: 1.35,
        geminiApiKey: settings.geminiApiKey,
        geminiApiKeys: settings.geminiKeys || [],
        strictMode: true,
      });

      setStatusMsg('ជំហាន ៣/៣៖ កំពុង Render វីដេអូ Viral Recap MP4...');
      const expRes = await window.studioAPI.runEngine('export', {
        inputPath: videoMeta.path,
        outputPath: outPath,
        workDir,
        bgmPath: sep?.bgmPath || '',
        segments: ttsRes?.segments || voicedScenes,
        bgmVolume: 0.28,
        dubVolume: 1.05,
        voiceReverb: settings.voiceReverb || 'cinema_room',
        burnSubtitles: true,
        exportSrt: true,
        useGpuEncoder: settings.useGpuEncoder !== false,
        subtitleStyle: settings.subtitleStyle,
        videoEffects: settings.videoEffects,
        branding: settings.branding,
      });

      setExportedPath(expRes?.outputPath || outPath);
      setStatusMsg('រួចរាល់ 100%! វីដេអូ Viral Recap MP4 បានរក្សាទុកជោគជ័យ!');
      onExportAdded?.({
        outputPath: expRes?.outputPath || outPath,
        sourceName: `[Recap] ${videoMeta.name}`,
        targetLang: settings.targetLang || 'km',
        lines: scenes.length,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      setErrorMsg(err?.message || String(err));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-5 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            {uiLang === 'km' ? 'AI សង្ខេបរឿងស្វ័យប្រវត្តិ (Viral Movie & Donghua Recap)' : 'AI Viral Movie & Donghua Recap Studio'}
          </h2>
          <p className="text-xs text-zinc-400">
            {uiLang === 'km'
              ? 'វិភាគវីដេអូ → AI សរសេរ Script សង្ខេបបែបអ្នកនិទានខ្មែរ → បញ្ចូលសំឡេង & Export MP4 សម្រាប់ Reels / YouTube / TikTok'
              : 'Analyze full episode → AI writes gripping Khmer narration script → generate voice & export ready-to-post MP4'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handlePickVideo}
            disabled={!!busy}
            className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/70 text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-400" />
            {videoMeta ? 'ប្តូរវីដេអូ' : 'នាំចូលវីដេអូរឿង'}
          </button>
          <button
            onClick={handleGenerateRecapScript}
            disabled={!videoMeta || !!busy}
            className="px-4 py-2 rounded-xl studio-btn-primary disabled:opacity-40 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            {busy === 'script' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
            បង្កើត Script សង្ខេប AI
          </button>
          <button
            onClick={handleExportRecap}
            disabled={!scenes.length || !!busy}
            className="px-4 py-2 rounded-xl studio-btn-emerald disabled:opacity-40 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            {busy === 'export' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            បង្កើតសំឡេង & Export MP4
          </button>
        </div>
      </div>

      {/* Config Row */}
      <div className="grid grid-cols-12 gap-3 shrink-0">
        <div className="col-span-4 studio-glass rounded-xl p-3 space-y-1.5">
          <label className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-indigo-400" /> ស្ទីលសង្ខេបរឿង (Recap Style)
          </label>
          <select
            value={recapStyle}
            onChange={(e) => setRecapStyle(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            {RECAP_STYLES.map((st) => (
              <option key={st.id} value={st.id}>{st.label}</option>
            ))}
          </select>
        </div>

        <div className="col-span-5 studio-glass rounded-xl p-3 space-y-1.5">
          <label className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5 text-emerald-400" /> សំឡេងអ្នកនិទាន (Narrator Voice)
          </label>
          <select
            value={narratorVoice}
            onChange={(e) => setNarratorVoice(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            {RECAP_VOICES.map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
        </div>

        <div className="col-span-3 studio-glass rounded-xl p-3 space-y-1.5">
          <label className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400" /> ចំនួនឈុតសង្ខេប ({targetScenes} ឈុត)
          </label>
          <select
            value={targetScenes}
            onChange={(e) => setTargetScenes(Number(e.target.value))}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value={5}>5 ឈុតខ្លីៗ (Reels 60s)</option>
            <option value={8}>8 ឈុតស្តង់ដារ (2-3 នាទី)</option>
            <option value={12}>12 ឈុតលម្អិត (5 នាទី)</option>
            <option value={18}>18 ឈុតពេញ (8-10 នាទី)</option>
          </select>
        </div>
      </div>

      {/* Status / Error Banner */}
      {errorMsg && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-4 py-2.5 text-xs text-rose-300 flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusMsg && !errorMsg && (
        <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 px-4 py-2 text-xs text-indigo-300 flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-2">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
            {statusMsg}
          </span>
          {exportedPath && (
            <button
              onClick={() => window.studioAPI?.showItemInFolder(exportedPath)}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white cursor-pointer"
            >
              បើក Folder MP4
            </button>
          )}
        </div>
      )}

      {/* Hook Title + Editable Scenes List */}
      <div className="flex-1 min-h-0 studio-glass rounded-2xl p-4 flex flex-col gap-3 overflow-hidden">
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex-1 flex items-center gap-2">
            <span className="text-xs font-bold text-zinc-300 shrink-0">ចំណងជើង Viral Hook:</span>
            <input
              type="text"
              value={hookTitle}
              onChange={(e) => setHookTitle(e.target.value)}
              placeholder="ឧ. ក្មេងប្រុសធម្មតាក្លាយជាអធិរាជឋានសួគ៌ត្រឹម ១ យប់..."
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <button
            onClick={() => {
              const lastEnd = scenes.length ? scenes[scenes.length - 1].end : 0;
              setScenes((prev) => [
                ...prev,
                { id: prev.length + 1, start: lastEnd, end: lastEnd + 8, translated: '', voice: narratorVoice },
              ]);
            }}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> បន្ថែមឈុត
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {scenes.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 gap-2 py-10">
              <Play className="w-8 h-8 text-indigo-400/50" />
              <p className="text-xs font-medium text-zinc-300">មិនទាន់មាន Script សង្ខេបរឿងនៅឡើយទេ</p>
              <p className="text-[11px] text-zinc-500">ចុច «នាំចូលវីដេអូរឿង» រួចចុច «បង្កើត Script សង្ខេប AI» ដើម្បីឱ្យ AI សរសេរអត្ថបទអ្នកនិទានខ្មែរស្វ័យប្រវត្តិ។</p>
            </div>
          ) : (
            scenes.map((sc, idx) => (
              <div key={sc.id} className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex items-start gap-3">
                <div className="w-24 shrink-0 space-y-1">
                  <div className="text-[11px] font-bold text-indigo-300">ឈុត #{idx + 1}</div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    {formatTime(sc.start)} → {formatTime(sc.end)}
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={sc.translated}
                  onChange={(e) => {
                    const val = e.target.value;
                    setScenes((prev) => prev.map((x) => (x.id === sc.id ? { ...x, translated: val } : x)));
                  }}
                  className="flex-1 bg-zinc-900/90 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 leading-relaxed focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={() => setScenes((prev) => prev.filter((x) => x.id !== sc.id))}
                  className="p-1.5 rounded-lg hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                  title="លុបឈុត"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
