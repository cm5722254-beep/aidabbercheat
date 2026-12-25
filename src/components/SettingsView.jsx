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
  Upload,
  ScanFace,
  Volume2,
  Play,
  Download,
  Cloud,
} from 'lucide-react';
import { formatBytes } from '../data/voices';
import { getUiText } from '../data/i18n';
import { SFX_THEMES, playSfx } from '../lib/sfx';

function maskKey(k) {
  const s = (k || '').trim();
  if (s.length <= 10) return '••••••';
  return `${s.slice(0, 6)}••••••${s.slice(-4)}`;
}

export default function SettingsView({
  settings,
  onChangeSettings,
  envInfo,
  onRefreshEnv,
  checkingEnv,
  appVersion = '1.1.2',
  updateState = { status: 'idle', version: '', percent: 0, message: '' },
  onCheckUpdate,
  onDownloadUpdate,
  onInstallUpdate,
}) {
  const update = (patch) => onChangeSettings({ ...settings, ...patch });
  const uiLang = settings.uiLang === 'km' ? 'km' : 'en';
  const t = (key) => getUiText(uiLang, key);
  const [cacheStats, setCacheStats] = useState(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [clearedMsg, setClearedMsg] = useState('');
  const [ec2UpstreamUrl, setEc2UpstreamUrl] = useState('');
  const [ec2AdminToken, setEc2AdminToken] = useState('aidubber-admin-2026');
  const [ec2UpstreamMsg, setEc2UpstreamMsg] = useState('');
  const [linkingUpstream, setLinkingUpstream] = useState(false);

  const handleLinkEc2Upstream = async () => {
    const base = (settings.voxcpm2ServerUrl || 'https://cheathomehomework8.duckdns.org/aidubber-api').replace(/\/+$/, '');
    setLinkingUpstream(true);
    setEc2UpstreamMsg('');
    try {
      const resp = await fetch(`${base}/api/set_upstream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': ec2AdminToken.trim(),
        },
        body: JSON.stringify({ voxcpm2Url: ec2UpstreamUrl.trim() }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      setEc2UpstreamMsg(
        ec2UpstreamUrl.trim()
          ? `Linked GPU upstream (${ec2UpstreamUrl.trim()}) to EC2 for ALL users!`
          : 'Cleared GPU upstream on EC2 (using 24/7 Cloud Piseth/Sreymom).'
      );
    } catch (err) {
      setEc2UpstreamMsg(`Error: ${err.message}`);
    } finally {
      setLinkingUpstream(false);
    }
  };

  // Official Gemini API Key Manager state
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyTier, setNewKeyTier] = useState('free');
  const [newKeyVal, setNewKeyVal] = useState('');
  const [testingKeyId, setTestingKeyId] = useState('');
  const [testingAll, setTestingAll] = useState(false);
  const [importMsg, setImportMsg] = useState('');

  const geminiKeys = Array.isArray(settings.geminiKeys) ? settings.geminiKeys : [];
  const activeKeyCount = geminiKeys.filter((k) => k.enabled && k.key).length;
  const ollamaModels = Array.isArray(envInfo?.ollama?.models) ? envInfo.ollama.models : [];

  const saveGeminiKeys = (nextList) => {
    const firstActive = nextList.find((k) => k.enabled && k.key)?.key || '';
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

  const handleImportPoolFile = async () => {
    if (!window.studioAPI?.openKeyPoolFile) return;
    setImportMsg('');
    try {
      const file = await window.studioAPI.openKeyPoolFile();
      if (!file?.content) return;
      const existingSet = new Set(geminiKeys.map((k) => (k.key || '').trim()));
      const candidates = [];

      const raw = file.content.trim();
      let parsedJson = null;
      if (raw.startsWith('{') || raw.startsWith('[')) {
        try { parsedJson = JSON.parse(raw); } catch {}
      }

      if (parsedJson) {
        const list = Array.isArray(parsedJson)
          ? parsedJson
          : Array.isArray(parsedJson.accounts)
          ? parsedJson.accounts
          : Array.isArray(parsedJson.geminiKeys)
          ? parsedJson.geminiKeys
          : Array.isArray(parsedJson.keys)
          ? parsedJson.keys
          : [];
        for (const item of list) {
          if (typeof item === 'string') {
            const k = item.trim();
            if (k) candidates.push({ key: k, label: '', tier: 'pro' });
          } else if (item && typeof item === 'object') {
            const k = String(item.apiKey || item.key || '').trim();
            if (k) {
              candidates.push({
                key: k,
                label: String(item.label || item.name || item.email || '').trim(),
                tier: item.tier === 'free' ? 'free' : 'pro',
                enabled: item.enabled !== false,
              });
            }
          }
        }
      } else {
        // Plain text: one API key per line (AIza... or AQ....)
        for (const line of raw.split(/\r?\n/)) {
          const k = line.trim();
          if (k && (k.startsWith('AIza') || k.startsWith('AQ.'))) {
            candidates.push({ key: k, label: '', tier: 'pro', enabled: true });
          }
        }
      }

      const added = [];
      let skippedDup = 0;
      const now = Date.now();
      for (const c of candidates) {
        if (existingSet.has(c.key)) {
          skippedDup++;
          continue;
        }
        existingSet.add(c.key);
        added.push({
          id: `gkey_${now}_${added.length}`,
          label: c.label || `Imported Key #${geminiKeys.length + added.length + 1}`,
          tier: c.tier || 'pro',
          key: c.key,
          enabled: c.enabled !== false,
          status: 'untested',
          requests: 0,
          lastError: '',
        });
      }

      if (added.length > 0) {
        saveGeminiKeys([...geminiKeys, ...added]);
        setImportMsg(`Imported ${added.length} new API key(s)${skippedDup ? ` (${skippedDup} duplicates skipped)` : ''}.`);
      } else if (skippedDup > 0) {
        setImportMsg(`All ${skippedDup} API key(s) in this file are already in your pool.`);
      } else {
        setImportMsg('No official Gemini API keys (apiKey / key / AIza... / AQ....) found in this file.');
      }
    } catch (err) {
      setImportMsg(`Import failed: ${err.message}`);
    }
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

  const handleTestAllKeys = async () => {
    if (!window.studioAPI?.runEngine || testingAll || geminiKeys.length === 0) return;
    const targets = geminiKeys.filter((k) => k.enabled && k.key);
    if (!targets.length) return;
    setTestingAll(true);
    try {
      const byId = new Map();
      const BATCH = 5;
      for (let i = 0; i < targets.length; i += BATCH) {
        const chunk = targets.slice(i, i + BATCH);
        await Promise.all(
          chunk.map(async (entry) => {
            try {
              const res = await window.studioAPI.runEngine('test_gemini_key', { apiKey: entry.key });
              byId.set(entry.id, {
                status: res?.status || (res?.ok ? 'active' : 'invalid'),
                lastError: res?.ok ? `${res.latencyMs || 0}ms OK` : res?.message || 'Verification failed',
              });
            } catch (err) {
              byId.set(entry.id, { status: 'invalid', lastError: err.message });
            }
          })
        );
      }
      saveGeminiKeys(
        geminiKeys.map((k) => (byId.has(k.id) ? { ...k, ...byId.get(k.id) } : k))
      );
    } finally {
      setTestingAll(false);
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

        {/* App Interface Language (EN / KH) */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Globe className="w-4 h-4 text-rose-400 shrink-0" />
            <div>
              <div className="text-sm font-medium text-zinc-100">{t('settings.uiLanguage')}</div>
              <div className="text-xs text-zinc-400">{t('settings.uiLanguageDesc')}</div>
            </div>
          </div>
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-semibold">
            <button
              onClick={() => update({ uiLang: 'en' })}
              className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                uiLang === 'en' ? 'bg-rose-500 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              English (EN)
            </button>
            <button
              onClick={() => update({ uiLang: 'km' })}
              className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                uiLang === 'km' ? 'bg-rose-500 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              ភាសាខ្មែរ (KH)
            </button>
          </div>
        </div>

        {/* Studio UI Sound Effects (Button Clicks, Tab Switch, Voice/Export Completion Chimes) */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="text-sm font-medium text-zinc-100">
                  {uiLang === 'km' ? 'សំឡេង Sound Effect ក្នុងកម្មវិធី (UI SFX)' : 'Studio UI Sound Effects'}
                </div>
                <div className="text-xs text-zinc-400">
                  {uiLang === 'km'
                    ? 'សំឡេងពិរោះៗពេលចុចប៊ូតុង ប្ដូរផ្ទាំង និងពេលបង្កើតសំឡេង/Export រួចរាល់'
                    : 'Crisp studio chimes on button clicks, tab switches, and completed dubbing/exports'}
                </div>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.uiSoundEnabled !== false}
                onChange={(e) => {
                  update({ uiSoundEnabled: e.target.checked });
                  if (e.target.checked) playSfx('success', settings.uiSoundTheme || 'crystal');
                }}
                className="w-4 h-4 accent-emerald-500"
              />
              <span className="text-xs font-semibold text-zinc-200">
                {settings.uiSoundEnabled !== false ? 'ON' : 'OFF'}
              </span>
            </label>
          </div>

          {settings.uiSoundEnabled !== false && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div>
                <div className="text-[11px] font-medium text-zinc-400 mb-1.5">
                  {uiLang === 'km' ? 'ជ្រើសរើសម៉ូតសំឡេង (4 ជម្រើស)' : 'Sound Pack Theme (4 Options)'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SFX_THEMES.map((th) => {
                    const active = (settings.uiSoundTheme || 'crystal') === th.id;
                    return (
                      <button
                        key={th.id}
                        onClick={() => {
                          update({ uiSoundTheme: th.id });
                          playSfx('success', th.id);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                            : 'bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {th.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>{uiLang === 'km' ? 'កម្រិតសំឡេង SFX' : 'SFX Volume'}</span>
                    <span className="font-mono text-emerald-300">
                      {Math.round(Number(settings.uiSoundVolume ?? 0.45) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round(Number(settings.uiSoundVolume ?? 0.45) * 100)}
                    onChange={(e) => update({ uiSoundVolume: Number(e.target.value) / 100 })}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => playSfx('click', settings.uiSoundTheme || 'crystal')}
                    className="flex-1 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 text-indigo-400" /> Click
                  </button>
                  <button
                    onClick={() => playSfx('stepDone', settings.uiSoundTheme || 'crystal')}
                    className="flex-1 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 text-amber-400" /> Step
                  </button>
                  <button
                    onClick={() => playSfx('success', settings.uiSoundTheme || 'crystal')}
                    className="flex-1 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-emerald-300 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 text-emerald-400" /> Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Online Auto-Update (GitHub Releases / OTA Server) */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
              <div>
                <div className="text-sm font-medium text-zinc-100 flex items-center gap-2">
                  <span>{uiLang === 'km' ? 'Update កម្មវិធីតាម Online (Auto-Update)' : 'Online Auto-Update (GitHub Releases)'}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    v{appVersion}
                  </span>
                </div>
                <div className="text-xs text-zinc-400">
                  {uiLang === 'km'
                    ? 'ទាញយក និងដំឡើង Version ថ្មីស្វ័យប្រវត្តិតាមអ៊ីនធឺណិត មិនបាច់ផ្ញើហ្វាល់ .exe ម្ដងទៀតទេ'
                    : 'Automatically check, download & install new .exe releases from GitHub Releases'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => onCheckUpdate?.(settings.updateRepo)}
                disabled={updateState.status === 'checking' || updateState.status === 'downloading'}
                className="px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${updateState.status === 'checking' ? 'animate-spin' : ''}`} />
                {uiLang === 'km' ? 'ឆែកកំណែថ្មី' : 'Check Updates'}
              </button>
              {updateState.status === 'available' && (
                <button
                  onClick={() => onDownloadUpdate?.()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {uiLang === 'km' ? `ទាញយក v${updateState.version}` : `Download v${updateState.version}`}
                </button>
              )}
              {updateState.status === 'downloaded' && (
                <button
                  onClick={() => onInstallUpdate?.()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-zinc-950 flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {uiLang === 'km' ? `ដំឡើង & បើកថ្មី (v${updateState.version})` : `Restart & Install v${updateState.version}`}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
            <label className="md:col-span-4 text-[11px] text-zinc-400">
              {uiLang === 'km' ? 'GitHub Repo (owner/repo ឬ HTTPS URL):' : 'GitHub Repo (owner/repo or URL):'}
            </label>
            <input
              type="text"
              value={settings.updateRepo || ''}
              onChange={(e) => update({ updateRepo: e.target.value })}
              placeholder="cm5722254-beep/ai-dubber-studio"
              className="md:col-span-8 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          {updateState.status === 'downloading' && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-sky-300 font-mono">
                <span>{updateState.message || 'Downloading update...'}</span>
                <span>{updateState.percent || 0}%</span>
              </div>
              <div className="h-2 rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
                  style={{ width: `${Math.min(100, updateState.percent || 0)}%` }}
                />
              </div>
            </div>
          )}

          {updateState.message && updateState.status !== 'downloading' && (
            <div
              className={`text-[11px] px-3 py-1.5 rounded-lg border ${
                updateState.status === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : updateState.status === 'available' || updateState.status === 'downloaded'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-zinc-950/70 border-zinc-800 text-zinc-300'
              }`}
            >
              {updateState.message}
            </div>
          )}
        </section>

        {/* EC2 Cloud Proxy — Link Kaggle Dual-T4 / Colab / GPU VPS centrally for ALL users */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="text-sm font-medium text-zinc-100">
                  {uiLang === 'km' ? 'EC2 VPS VoxCPM2 GPU Proxy (ភ្ជាប់ Kaggle / Colab ឱ្យគ្រប់គ្នាប្រើ)' : 'EC2 VPS VoxCPM2 GPU Proxy (Centralized for All Users)'}
                </div>
                <div className="text-xs text-zinc-400">
                  {uiLang === 'km'
                    ? 'បិទភ្ជាប់ Link Kaggle Dual-T4 / Colab / GPU VPS នៅទីនេះ → គ្រប់ម៉ាស៊ីនអ្នកប្រើនឹង Clone សំឡេងតាម EC2 អូតូ!'
                    : 'Paste your active Kaggle Dual-T4 / Colab / GPU VPS URL once here — all users automatically clone via your EC2!'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <input
              type="text"
              value={ec2UpstreamUrl}
              onChange={(e) => setEc2UpstreamUrl(e.target.value)}
              placeholder="https://xxxx.trycloudflare.com (Kaggle Dual-T4 / Colab / GPU VPS)"
              className="md:col-span-7 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="password"
              value={ec2AdminToken}
              onChange={(e) => setEc2AdminToken(e.target.value)}
              placeholder="Admin Token"
              className="md:col-span-2 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-300 focus:outline-none focus:border-emerald-500"
            />
            <button
              onClick={handleLinkEc2Upstream}
              disabled={linkingUpstream}
              className="md:col-span-3 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-40"
            >
              {linkingUpstream
                ? (uiLang === 'km' ? 'កំពុងភ្ជាប់...' : 'Linking...')
                : (uiLang === 'km' ? 'ភ្ជាប់ GPU ទៅ EC2' : 'Link GPU to EC2')}
            </button>
          </div>

          {ec2UpstreamMsg && (
            <div className={`text-[11px] px-3 py-1.5 rounded-lg border ${
              ec2UpstreamMsg.startsWith('Error:')
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}>
              {ec2UpstreamMsg}
            </div>
          )}
        </section>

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
              {
                label: envInfo?.gpuEncoder?.isGpu
                  ? `GPU: ${envInfo.gpuEncoder.label}`
                  : 'Encoder: CPU Fast (No GPU)',
                ok: !!envInfo?.gpuEncoder?.isGpu,
                optional: true,
              },
              { label: 'Edge TTS (Online Free)', ok: !!envInfo?.packages?.edge_tts },
              { label: 'Faster-Whisper (Offline)', ok: !!envInfo?.packages?.faster_whisper },
              { label: 'Free Translator', ok: !!envInfo?.packages?.deep_translator },
              { label: 'Fast AI BGM (Spleeter ONNX)', ok: !!envInfo?.packages?.spleeter_ai },
              { label: 'Ultra HQ BGM (UVR MDX)', ok: !!envInfo?.packages?.ai_vocal_remover },
              {
                label: ollamaModels.length > 0 ? `Ollama (${ollamaModels.length} model)` : 'Ollama Local AI (No model)',
                ok: ollamaModels.length > 0,
                optional: true,
              },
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
              <label className="block text-xs text-zinc-400 mb-1.5">Execution Speed Mode (Online Cloud vs Offline)</label>
              <select
                value={settings.executionMode || 'cloud_turbo'}
                onChange={(e) => {
                  const m = e.target.value;
                  update({
                    executionMode: m,
                    separateMode: m === 'cloud_turbo' ? 'spleeter' : m === 'cloud_hq' ? 'ai' : settings.separateMode,
                  });
                }}
                className="w-full bg-zinc-950 border border-amber-500/40 rounded-lg px-3 py-2 text-xs text-amber-200 focus:outline-none focus:border-amber-400"
              >
                <option value="cloud_turbo">Cloud Turbo Online (Recommended — 10× Fast, Zero PC Overheat)</option>
                <option value="cloud_hq">Cloud Studio HQ (Online AI + UVR Vocal Remover, Thermal-Locked)</option>
                <option value="local">Offline Local CPU (Whisper + Local Separation)</option>
              </select>
            </div>

            <div className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800/70 rounded-lg px-3 py-2">
              <div className="flex items-start gap-2.5">
                <span className="studio-icon-badge w-7 h-7 bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 shrink-0 mt-0.5">
                  <ScanFace className="w-3.5 h-3.5" />
                </span>
                <div>
                  <div className="text-xs font-medium text-zinc-200">Vision Face &amp; Subtitle OCR Scan</div>
                  <div className="text-[11px] text-zinc-500">
                    Scans speaking character faces &amp; reads burned-in subtitles for 100% accurate gender, character lock, and exact words
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.visionFaceOcr !== false}
                onChange={(e) => update({ visionFaceOcr: e.target.checked })}
                className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
              />
            </div>

            <div className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800/70 rounded-lg px-3 py-2">
              <div>
                <div className="text-xs font-medium text-zinc-200">Hardware GPU Video Acceleration</div>
                <div className="text-[11px] text-zinc-500">
                  {envInfo?.gpuEncoder?.isGpu
                    ? `Detected: ${envInfo.gpuEncoder.label} (keeps CPU cool)`
                    : 'Auto-uses NVENC / AMD AMF / Intel QSV when available'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.useGpuEncoder !== false}
                onChange={(e) => update({ useGpuEncoder: e.target.checked })}
                className="w-4 h-4 accent-emerald-500 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Whisper Model Size (Offline Fallback STT)</label>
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
                <option value="fast">Fast FFmpeg Vocal Cut (&lt;0.4s, 5% CPU — Fastest for 1,000+ eps)</option>
                <option value="spleeter">Spleeter Fast AI ONNX (MIT — Real AI, 5× faster than UVR)</option>
                <option value="ai">UVR MDX-Net Ultra HQ (Best separation, slower CPU)</option>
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
                <option value="donghua">Donghua / Xianxia Cultivation (ដុងហ័របុរាណ — ហ្វឹកហាត់ កម្រិតអមតៈ អធិរាជ រលូនធម្មជាតិ)</option>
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

            <div className="sm:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1.5">
                Drama Character Glossary / Name Dictionary (សទ្ទានុក្រមឈ្មោះតួអង្គ — 1 per line: Source = Khmer)
              </label>
              <textarea
                rows={3}
                value={settings.glossary || ''}
                onChange={(e) => update({ glossary: e.target.value })}
                placeholder={"总裁 = លោកប្រធាន\n小姐 = អ្នកនាង\n皇上 = ព្រះអង្គ\n师父 = លោកគ្រូ"}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 font-mono"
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
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={handleImportPoolFile}
                  title="Import keys from gemini-pool.json or .txt file"
                  className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/35 text-[11px] font-medium text-indigo-200 flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" /> Import Pool JSON
                </button>
                {geminiKeys.length > 0 && (
                  <>
                    <button
                      onClick={handleTestAllKeys}
                      disabled={testingAll || activeKeyCount === 0}
                      title="Verify all enabled Gemini API keys simultaneously"
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 disabled:opacity-40 text-[11px] font-medium text-emerald-300 flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${testingAll ? 'animate-spin' : ''}`} />
                      {testingAll ? 'Testing...' : `Test All (${activeKeyCount})`}
                    </button>
                    <button
                      onClick={handleResetCounters}
                      title="Reset request counters & cooldowns"
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset Counters
                    </button>
                  </>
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
            {importMsg && (
              <div className="text-[11px] px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-indigo-200">
                {importMsg}
              </div>
            )}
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
            <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Ollama Endpoint URL</label>
                  <input
                    value={settings.ollamaUrl}
                    onChange={(e) => update({ ollamaUrl: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Ollama Model Name</label>
                  {ollamaModels.length > 0 ? (
                    <select
                      value={settings.ollamaModel}
                      onChange={(e) => update({ ollamaModel: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                    >
                      {ollamaModels.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={settings.ollamaModel}
                      onChange={(e) => update({ ollamaModel: e.target.value })}
                      placeholder="qwen2.5:3b / llama3.2"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                    />
                  )}
                </div>
              </div>
              <div className="text-[11px] text-zinc-400 flex items-center justify-between gap-2 flex-wrap">
                {ollamaModels.length > 0 ? (
                  <span className="text-emerald-400">
                    Local AI Ready — {ollamaModels.length} model(s) installed ({ollamaModels.join(', ')})
                  </span>
                ) : (
                  <span className="text-amber-300">
                    No Ollama model downloaded yet (auto-fallback to Free Built-in Translator is active). To run offline AI, open Terminal and run: <code className="bg-zinc-900 px-1.5 py-0.5 rounded text-zinc-200">ollama pull qwen2.5:3b</code>
                  </span>
                )}
                <button
                  onClick={onRefreshEnv}
                  className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                >
                  Refresh
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
