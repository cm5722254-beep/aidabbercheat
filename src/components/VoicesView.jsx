import React, { useState, useRef } from 'react';
import { Volume2, Check, Loader2, Sparkles, Search, Play, Square } from 'lucide-react';
import { VOICE_CATALOG } from '../data/voices';

export default function VoicesView({ settings, onSelectDefaultVoice, onPreviewVoice }) {
  const [filterLang, setFilterLang] = useState('all');
  const [search, setSearch] = useState('');
  const [customText, setCustomText] = useState('');
  const [loadingId, setLoadingId] = useState('');
  const [playingId, setPlayingId] = useState('');
  const audioRef = useRef(null);

  const filtered = VOICE_CATALOG.filter((v) => {
    const matchLang = filterLang === 'all' || v.lang === filterLang;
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
      console.error(err);
    } finally {
      setLoadingId('');
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden p-6 gap-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Voice Library</h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Preview Khmer &amp; multilingual voices (Edge TTS works free out-of-the-box)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search voices..."
              className="bg-zinc-900/90 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500 w-52"
            />
          </div>
          <select
            value={filterLang}
            onChange={(e) => setFilterLang(e.target.value)}
            className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Languages</option>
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

      {/* Custom preview text input */}
      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3 flex items-center gap-3">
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
          const needsKey = v.id.startsWith('gemini:') && !settings.geminiApiKey;

          return (
            <div
              key={v.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                isDefault
                  ? 'bg-indigo-500/10 border-indigo-500/50'
                  : 'bg-zinc-900/50 border-zinc-800/80 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-zinc-100">{v.name}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                      {v.langLabel}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800/70 text-zinc-400">
                      {v.gender}
                    </span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        v.id.startsWith('gemini:')
                          ? 'bg-violet-500/15 text-violet-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {v.engine}
                    </span>
                  </div>
                </div>
                {isDefault && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
                    <Check className="w-3 h-3" /> Default
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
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
