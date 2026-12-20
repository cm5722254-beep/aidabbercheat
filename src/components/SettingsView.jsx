import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShieldCheck,
  Cpu,
  Globe,
  Sliders,
  Trash2,
  Sparkles,
  KeyRound,
  Plus,
  ExternalLink,
  Activity,
  RotateCcw,
} from 'lucide-react';
import { formatBytes } from '../data/voices';

function maskKey(k) {
  const s = (k || '').trim();
  if (s.length <= 10) return '••••••';
  return `${s.slice(0, 6)}••••••${s.slice(-4)}`;
}

export default function SettingsView({ settings, onChangeSettings, envInfo, onRefreshEnv, checkingEnv }) {
  const update = (patch) => onChangeSettings({ ...settings, ...patch });
  const [cacheStats, setCacheStats] = useState(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [clearedMsg, setClearedMsg] = useState('');

  // Official Gemini API Key Manager state
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyTier, setNewKeyTier] = useState('free');
  const [newKeyVal, setNewKeyVal] = useState('');
  const [testingKeyId, setTestingKeyId] = useState('');

  const geminiKeys = Array.isArray(settings.geminiKeys) ? settings.geminiKeys : [];

  const saveGeminiKeys = (nextList) => {
    const firstActive = nextList.find((k) => k.enabled && k.key)?.key || nextList[0]?.key || '';
    update({ geminiKeys: nextList, geminiApiKey: firstActive });
  };

  const handleAddKey = () => {
    const cleaned = newKeyVal.trim();
    if (!cleaned) return;
    if (geminiKeys.some((k) => k.key === cleaned)) {
      setNewKeyVal('');
      return;
    }
    const entry = {
      id: `gkey_${Date.now()}`,
      label: newKeyLabel.trim() || (newKeyTier === 'pro' ? `Gemini Pro #${geminiKeys.length + 1}` : `Gemini Free #${geminiKeys.length + 1}`),
      tier: newKeyTier,
      key: cleaned,
      enabled: true,
      status: 'untested',
      requests: 0,
      lastError: '',
    };
    saveGeminiKeys([...geminiKeys, entry]);
    setNewKeyLabel('');
    setNewKeyVal('');
  };

  const handleToggleKey = (id) => {
    saveGeminiKeys(geminiKeys.map((k) => (k.id === id ? { ...k, enabled: !k.enabled } : k)));
  };

  const handleRemoveKey = (id) => {
    saveGeminiKeys(geminiKeys.filter((k) => k.id !== id));
  };

  const handleResetCounters = () => {
    saveGeminiKeys(geminiKeys.map((k) => ({ ...k, requests: 0, status: k.status === 'cooldown' ? 'active' : k.status, lastError: '' })));
  };

  const handleTestKey = async (entry) => {
    if (!window.studioAPI?.runEngine) return;
    setTestingKeyId(entry.id);
    try {
      const res = await window.studioAPI.runEngine('test_gemini_key', { apiKey: entry.key });
      saveGeminiKeys(
        geminiKeys.map((k) =>
          k.id === entry.id
            ? {
                ...k,
                status: res?.status || (res?.ok ? 'active' : 'invalid'),
                lastError: res?.ok ? `${res.latencyMs || 0}ms OK` : res?.message || 'Verification failed',
              }
            : k
        )
      );
    } catch (err) {
      saveGeminiKeys(
        geminiKeys.map((k) => (k.id === entry.id ? { ...k, status: 'invalid', lastError: err.message } : k))
      );
    } finally {
      setTestingKeyId('');
    }
  };

  const refreshCache = async () => {
    if (!window.studioAPI?.getCacheStats) return;
    try {
      const st = await window.studioAPI.getCacheStats();
      setCacheStats(st);
    } catch {}
  };

  useEffect(() => {
    refreshCache();
  }, []);

  const handleClearCache = async () => {
    if (!window.studioAPI?.clearCache) return;
    setClearingCache(true);
    setClearedMsg('');
    try {
      const res = await window.studioAPI.clearCache();
      setClearedMsg(`Cleaned ${formatBytes(res.freedBytes || 0)} of temporary junk files!`);
      await refreshCache();
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="flex-1 h-full overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-6 pb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Studio Settings</h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              100% Open &amp; Ready to Use — No license key required
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
            <ShieldCheck className="w-3.5 h-3.5" /> Unlocked Edition
          </span>
        </div>

        {/* Engine Status Card */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Local Engine Health</h2>
            </div>
            <button
              onClick={onRefreshEnv}
              disabled={checkingEnv}
              className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingEnv ? 'animate-spin' : ''}`} />
              Re-check
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            {[
              { label: `Python ${envInfo?.python || ''}`, ok: !!envInfo?.python },
              { label: 'FFmpeg / FFprobe', ok: !!(envInfo?.ffmpeg && envInfo?.ffprobe) },
              { label: 'Edge TTS (Free)', ok: !!envInfo?.packages?.edge_tts },
              { label: 'Faster-Whisper (STT)', ok: !!envInfo?.packages?.faster_whisper },
              { label: 'Free Translator', ok: !!envInfo?.packages?.deep_translator },
              { label: 'AI Vocal Remover (UVR MDX)', ok: !!envInfo?.packages?.ai_vocal_remover },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-950/60 border border-zinc-800/70"
              >
                {item.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className={`w-4 h-4 shrink-0 ${item.optional ? 'text-amber-400' : 'text-rose-400'}`} />
                )}
                <span className="text-zinc-200 truncate">{item.label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Speech Recognition & Audio */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Speech Recognition &amp; Audio</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Whisper Model Size (STT)</label>
              <select
                value={settings.whisperModel}
                onChange={(e) => update({ whisperModel: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="tiny">Tiny (Fastest, lower accuracy)</option>
                <option value="base">Base (Recommended for CPU)</option>
                <option value="small">Small (Higher accuracy)</option>
                <option value="medium">Medium (Best accuracy, slower)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Vocal / BGM Separation Mode</label>
              <select
                value={settings.separateMode}
                onChange={(e) => update({ separateMode: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="ai">AI Vocal Remover (UVR MDX-Net HQ — Best, removes all speech)</option>
                <option value="fast">Fast FFmpeg Vocal Reducer (Basic, instant)</option>
                <option value="demucs">Demucs AI Separation (If installed)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Max Auto-Sync Speed ({settings.maxSpeed}x)</label>
              <input
                type="range"
                min="1.1"
                max="1.8"
                step="0.05"
                value={settings.maxSpeed}
                onChange={(e) => update({ maxSpeed: parseFloat(e.target.value) })}
                className="w-full accent-indigo-500"
              />
            </div>

            <div className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800/70 rounded-lg px-3 py-2">
              <div>
                <div className="text-xs font-medium text-zinc-200">Auto-Sync Voice Timing</div>
                <div className="text-[11px] text-zinc-500">Speed up long lines to fit video slot</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSync}
                onChange={(e) => update({ autoSync: e.target.checked })}
                className="w-4 h-4 accent-indigo-500 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Khmer Speaking Style (របៀបនិយាយ)</label>
              <select
                value={settings.dialogueStyle || 'drama'}
                onChange={(e) => update({ dialogueStyle: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="drama">Drama Human Natural (និយាយធម្មតាដូចតួគុន មានអារម្មណ៍)</option>
                <option value="casual">Street / Fierce Casual (អញ / ហែង — កាចស្តែង)</option>
                <option value="polite">Polite / Respectful (សុភាពរាបសារ — បាទ / ចាស)</option>
              </select>
            </div>

            <div className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800/70 rounded-lg px-3 py-2">
              <div>
                <div className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Expressive Drama Acting
                </div>
                <div className="text-[11px] text-zinc-500">Auto-adjust voice tone for angry, sad &amp; excited scenes</div>
              </div>
              <input
                type="checkbox"
                checked={settings.expressiveActing !== false}
                onChange={(e) => update({ expressiveActing: e.target.checked })}
                className="w-4 h-4 accent-indigo-500 cursor-pointer"
              />
            </div>
          </div>
        </section>

        {/* Auto-Clean & Manual Storage Cleanup */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Storage &amp; Auto-Clean Temp Junk</h2>
            </div>
            <button
              onClick={handleClearCache}
              disabled={clearingCache}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-medium transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {clearingCache ? 'Clearing...' : 'Clear Temp Junk Now'}
            </button>
          </div>

          <div className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800/70 rounded-lg px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-zinc-200">Auto-Clean Temporary Files After Every Export</div>
              <div className="text-[11px] text-zinc-500">
                Automatically deletes heavy WAV/chunk/subtitle temp files after export so your PC stays fast &amp; light
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoCleanTemp !== false}
              onChange={(e) => update({ autoCleanTemp: e.target.checked })}
              className="w-4 h-4 accent-emerald-500 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              Current Workspace Cache:{' '}
              <strong className="text-zinc-200">
                {cacheStats ? `${formatBytes(cacheStats.totalBytes)} (${cacheStats.fileCount} files)` : 'Checking...'}
              </strong>
            </span>
            {clearedMsg && <span className="text-emerald-400 font-medium">{clearedMsg}</span>}
          </div>
        </section>

        {/* Translation & Optional Official APIs */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Translation &amp; Optional Official APIs</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Translation Engine</label>
              <select
                value={settings.translationProvider}
                onChange={(e) => update({ translationProvider: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="free">Free Built-in Translator (No API Key)</option>
                <option value="gemini">Official Gemini API (Best Khmer Quality)</option>
                <option value="ollama">Local Ollama (100% Offline)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Gemini Model</label>
              <select
                value={settings.geminiModel}
                onChange={(e) => update({ geminiModel: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast &amp; Free Tier Ready)</option>
                <option value="gemini-3.5-flash">gemini-3.5-flash (Best Drama Khmer Quality)</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
              </select>
            </div>
          </div>

          {/* Official Gemini API Key Manager (Quota Counter + Auto-Failover + 1-Click Open AI Studio) */}
          <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-violet-400" />
                <div>
                  <div className="text-xs font-semibold text-zinc-100">
                    Official Gemini API Key Manager (Auto-Failover &amp; Quota Tracker)
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Add official Free or Pro keys from Google AI Studio — automatically fails over on HTTP 429 rate limit
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {geminiKeys.length > 0 && (
                  <button
                    onClick={handleResetCounters}
                    title="Reset request counters & cooldowns"
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Counters
                  </button>
                )}
                <button
                  onClick={() => window.studioAPI?.openExternal('https://aistudio.google.com/apikey')}
                  className="px-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/35 text-[11px] font-medium text-violet-200 flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" /> Open Google AI Studio
                </button>
              </div>
            </div>

            {/* Add New Key Row */}
            <div className="grid grid-cols-12 gap-2">
              <input
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder="Label (e.g. Pro Key)"
                className="col-span-3 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <select
                value={newKeyTier}
                onChange={(e) => setNewKeyTier(e.target.value)}
                className="col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                <option value="free">Free Tier</option>
                <option value="pro">Pro / Paid</option>
              </select>
              <input
                type="password"
                value={newKeyVal}
                onChange={(e) => setNewKeyVal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddKey()}
                placeholder="Paste AIzaSy... key"
                className="col-span-5 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <button
                onClick={handleAddKey}
                disabled={!newKeyVal.trim()}
                className="col-span-2 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Key
              </button>
            </div>

            {/* Configured Keys List */}
            {geminiKeys.length === 0 ? (
              <div className="text-[11px] text-zinc-500 text-center py-3 border border-dashed border-zinc-800 rounded-lg">
                No Gemini API keys added yet. Click <strong className="text-zinc-300">Open Google AI Studio</strong> to create a free or Pro key in Chrome, or leave empty to use the 100% Free Built-in Translator.
              </div>
            ) : (
              <div className="space-y-2">
                {geminiKeys.map((k) => {
                  const badgeClass =
                    k.status === 'active'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : k.status === 'cooldown'
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : k.status === 'invalid'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700';
                  return (
                    <div
                      key={k.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
                        k.enabled ? 'bg-zinc-900/70 border-zinc-800' : 'bg-zinc-950/40 border-zinc-900 opacity-55'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={!!k.enabled}
                          onChange={() => handleToggleKey(k.id)}
                          className="accent-indigo-500 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-medium text-zinc-100 truncate">{k.label}</span>
                            <span
                              className={`text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded border ${
                                k.tier === 'pro'
                                  ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                                  : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              }`}
                            >
                              {k.tier || 'free'}
                            </span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded border capitalize ${badgeClass}`}>
                              {k.status || 'untested'}
                            </span>
                            <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                              <Activity className="w-3 h-3 text-indigo-400" /> {k.requests || 0} reqs
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-500 font-mono truncate">
                            {maskKey(k.key)} {k.lastError ? `• ${k.lastError}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handleTestKey(k)}
                          disabled={testingKeyId === k.id}
                          className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                        >
                          {testingKeyId === k.id ? 'Testing...' : 'Test'}
                        </button>
                        <button
                          onClick={() => handleRemoveKey(k.id)}
                          title="Remove key"
                          className="p-1 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {settings.translationProvider === 'ollama' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Ollama Endpoint URL</label>
                <input
                  value={settings.ollamaUrl}
                  onChange={(e) => update({ ollamaUrl: e.target.value })}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Ollama Model Name</label>
                <input
                  value={settings.ollamaModel}
                  onChange={(e) => update({ ollamaModel: e.target.value })}
                  placeholder="llama3.1 / qwen2.5"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
