import React, { useState, useMemo, useRef } from 'react';
import {
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  Upload,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Clock,
  Activity,
  Trash2,
  Search,
  ShieldCheck,
  Sparkles,
  LogIn,
  ClipboardPaste,
  X,
  Info,
  Globe,
  Chrome,
  Cookie,
} from 'lucide-react';
import { supabase, OAUTH_REDIRECT_URL } from '../lib/supabase';
import OrbitalPoolVisualizer from './OrbitalPoolVisualizer';

function maskKey(k) {
  const s = (k || '').trim();
  if (s.length <= 10) return '••••••';
  return `${s.slice(0, 6)}••••••${s.slice(-4)}`;
}

export default function QuotaPoolView({
  settings,
  onChangeSettings,
  user,
  onSignInGoogle,
  onAddLog,
}) {
  const [labelInput, setLabelInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [tierInput, setTierInput] = useState('pro');
  const [keyInput, setKeyInput] = useState('');
  const [verifyingNew, setVerifyingNew] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);

  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [showCookieImport, setShowCookieImport] = useState(false);
  const [cookieText, setCookieText] = useState('');
  const [cookieOpenWindow, setCookieOpenWindow] = useState(true);
  const [cookieBusy, setCookieBusy] = useState(false);
  const [attachKeyForId, setAttachKeyForId] = useState('');
  const [attachKeyVal, setAttachKeyVal] = useState('');

  const [testingKeyId, setTestingKeyId] = useState('');
  const [testingAll, setTestingAll] = useState(false);
  const [testProgress, setTestProgress] = useState({ done: 0, total: 0 });
  const [notice, setNotice] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');

  // Orbital Core Router real-time state
  const [inFlightMap, setInFlightMap] = useState({});
  const [streamLog, setStreamLog] = useState(null);
  const [sessionStats, setSessionStats] = useState({ served: 0, failed: 0 });
  const rrCursorRef = useRef(0);
  const testSeqRef = useRef(0);
  const addKeyInputRef = useRef(null);
  const geminiKeysRef = useRef([]);

  const geminiKeys = Array.isArray(settings.geminiKeys) ? settings.geminiKeys : [];
  geminiKeysRef.current = geminiKeys;
  const routingStrategy = settings.poolRoutingStrategy || 'round_robin';

  const setNodeInFlight = (id, delta) => {
    setInFlightMap((prev) => {
      const nextVal = Math.max(0, Number(prev[id] || 0) + delta);
      if (nextVal === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: nextVal };
    });
  };

  const handleChangeStrategy = (strategy) => {
    onChangeSettings({
      ...settings,
      poolRoutingStrategy: strategy,
    });
  };

  const handleFocusAddKey = () => {
    if (addKeyInputRef.current) {
      addKeyInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => addKeyInputRef.current?.focus(), 250);
    }
  };

  const savePool = (nextList) => {
    const firstActive = nextList.find((k) => k.enabled && k.key)?.key || '';
    onChangeSettings({
      ...settings,
      geminiKeys: nextList,
      geminiApiKey: firstActive,
    });
  };

  const hasSharedPoolKey = useMemo(
    () => geminiKeys.some((k) => k.enabled && (k.key || '').trim() && k.status !== 'invalid'),
    [geminiKeys]
  );

  const stats = useMemo(() => {
    let active = 0, cooldown = 0, invalid = 0, disabled = 0, untested = 0, webAccounts = 0, apiKeysCount = 0, totalReqs = 0;
    for (const k of geminiKeys) {
      totalReqs += Number(k.requests || 0);
      const hasKey = !!(k.key || '').trim();
      if (hasKey) apiKeysCount++;
      if (!hasKey || k.type === 'WEB' || k.type === 'WEB+API' || k.sessionId) webAccounts++;
      if (!k.enabled) {
        disabled++;
      } else if (!hasKey) {
        if (hasSharedPoolKey) active++;
        else untested++;
      } else if (k.status === 'active') {
        active++;
      } else if (k.status === 'cooldown') {
        cooldown++;
      } else if (k.status === 'invalid') {
        invalid++;
      } else {
        untested++;
      }
    }
    return {
      total: geminiKeys.length,
      enabled: geminiKeys.filter((k) => k.enabled && ((k.key || '').trim() || hasSharedPoolKey)).length,
      apiKeysCount,
      webAccounts,
      active,
      cooldown,
      invalid,
      disabled,
      untested,
      totalReqs,
    };
  }, [geminiKeys, hasSharedPoolKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return geminiKeys.filter((k) => {
      const hasApiKey = !!(k.key || '').trim();
      const effectiveStatus = !hasApiKey ? (hasSharedPoolKey ? 'active' : 'untested') : (k.status || 'untested');
      const okStatus =
        filterStatus === 'all' ||
        (filterStatus === 'disabled'
          ? !k.enabled
          : filterStatus === 'web_session'
          ? !hasApiKey || k.type === 'WEB' || k.type === 'WEB+API' || !!k.sessionId
          : k.enabled && effectiveStatus === filterStatus);
      const okSearch =
        !q ||
        String(k.label || '').toLowerCase().includes(q) ||
        String(k.email || '').toLowerCase().includes(q) ||
        String(k.key || '').toLowerCase().includes(q);
      return okStatus && okSearch;
    });
  }, [geminiKeys, filterStatus, search, hasSharedPoolKey]);

  // 1-Click Login Google Account via Chrome OAuth -> Auto-binds Gmail + Avatar to Quota Pool (Shared Pool routing like voice.zip!)
  const handleGoogleChromeOAuthAdd = async () => {
    if (oauthBusy) return;
    setOauthBusy(true);
    setNotice('Opening Google Chrome — select any Gmail account to auto-connect to Quota Pool...');
    try {
      const { data, error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: OAUTH_REDIRECT_URL,
          skipBrowserRedirect: true,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (oauthErr) throw oauthErr;
      if (!data?.url) throw new Error('Could not generate Google OAuth URL.');
      if (!window.studioAPI?.googleOAuth) throw new Error('Desktop OAuth bridge unavailable.');

      const callbackRes = await window.studioAPI.googleOAuth(data.url);
      if (callbackRes?.error) {
        throw new Error(callbackRes.error_description || callbackRes.error);
      }

      let authedUser = null;
      if (callbackRes?.code) {
        const { data: sessData, error: exErr } = await supabase.auth.exchangeCodeForSession(callbackRes.code);
        if (exErr) throw exErr;
        authedUser = sessData?.user;
      } else if (callbackRes?.access_token && callbackRes?.refresh_token) {
        const { data: sessData, error: setErr } = await supabase.auth.setSession({
          access_token: callbackRes.access_token,
          refresh_token: callbackRes.refresh_token,
        });
        if (setErr) throw setErr;
        authedUser = sessData?.user;
      }

      const email = String(authedUser?.email || '').trim().toLowerCase();
      if (!email) throw new Error('Could not read Gmail address from Google login.');
      const meta = authedUser?.user_metadata || {};
      const displayName = meta.full_name || meta.name || email.split('@')[0];
      const picture = meta.avatar_url || meta.picture || '';

      const existingIdx = geminiKeys.findIndex(
        (k) => String(k.email || '').trim().toLowerCase() === email
      );

      let nextList;
      if (existingIdx >= 0) {
        nextList = geminiKeys.map((k, idx) =>
          idx === existingIdx
            ? {
                ...k,
                label: displayName || k.label,
                email,
                picture: picture || k.picture,
                type: (k.key || '').trim() ? 'WEB+API' : 'WEB',
                enabled: true,
                status: (k.key || '').trim() || hasSharedPoolKey ? 'active' : 'untested',
                lastError: (k.key || '').trim()
                  ? k.lastError
                  : hasSharedPoolKey
                  ? 'Google Chrome Connected (Shared Pool Active)'
                  : 'Connected — add at least 1 API key to pool',
              }
            : k
        );
        setNotice(`Refreshed Google Chrome account "${email}" — Ready via Shared Pool!`);
      } else {
        const entry = {
          id: `gweb_oauth_${Date.now()}`,
          sessionId: `web_${Date.now()}`,
          type: 'WEB',
          label: displayName,
          email,
          picture,
          tier: 'pro',
          key: '',
          enabled: true,
          status: hasSharedPoolKey ? 'active' : 'untested',
          requests: 0,
          lastError: hasSharedPoolKey
            ? 'Google Chrome Connected (Shared Pool Active)'
            : 'Connected — add at least 1 API key to pool',
        };
        nextList = [entry, ...geminiKeys];
        setNotice(`Connected "${email}" via Google Chrome OAuth — Ready immediately using Shared Pool!`);
      }

      savePool(nextList);
      onAddLog?.(`Quota Pool: connected Google Chrome account ${email} [WEB Shared Pool]`);
    } catch (err) {
      setNotice(`Google Chrome login note: ${err?.message || String(err)}`);
    } finally {
      setOauthBusy(false);
    }
  };

  const handleAddWebSessionAccount = async () => {
    const now = Date.now();
    const sessionId = `web_${now}`;
    const emailVal = emailInput.trim();
    const labelVal =
      labelInput.trim() ||
      (emailVal ? emailVal.split('@')[0] : `Google Web Account #${geminiKeys.length + 1}`);

    const entry = {
      id: `gweb_${now}`,
      sessionId,
      type: 'WEB',
      label: labelVal,
      email: emailVal,
      tier: tierInput,
      key: '',
      enabled: true,
      status: hasSharedPoolKey ? 'active' : 'untested',
      requests: 0,
      lastError: hasSharedPoolKey
        ? 'Google Web Session Connected (Shared Pool Active)'
        : 'Web Session saved — add at least 1 API key to pool',
    };

    savePool([entry, ...geminiKeys]);
    setLabelInput('');
    setEmailInput('');
    setNotice(
      hasSharedPoolKey
        ? `Added & opened Google Web Session "${labelVal}" — Ready via Shared Pool (or optionally click Attach Key for dedicated quota)!`
        : `Opened Google Web Session for "${labelVal}". Sign in & attach an AI Studio API key to activate pool.`
    );
    onAddLog?.(`Quota Pool: opened isolated Google Web Session "${labelVal}" (${sessionId})`);
    try {
      await window.studioAPI?.openWebSession?.({ sessionId, label: labelVal });
    } catch (err) {
      setNotice(`Could not open Web Session window: ${err.message}`);
    }
  };

  const parseCookieAccounts = (rawText) => {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) throw new Error('Paste Google Cookie JSON first.');
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON. Paste a cookie array [...] or accounts array.');
    }

    const isCookieObj = (obj) =>
      obj && typeof obj === 'object' && typeof obj.name === 'string' && obj.value !== undefined;

    let accounts = [];
    if (Array.isArray(parsed)) {
      if (parsed.length > 0 && isCookieObj(parsed[0])) {
        accounts = [{ label: labelInput.trim(), email: emailInput.trim(), cookies: parsed }];
      } else {
        accounts = parsed
          .filter((item) => item && Array.isArray(item.cookies) && item.cookies.length > 0)
          .map((item) => ({
            label: String(item.label || item.account_id || '').trim(),
            email: String(item.email || '').trim(),
            tier: item.tier === 'free' ? 'free' : tierInput,
            cookies: item.cookies,
          }));
      }
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.accounts)) {
        accounts = parsed.accounts
          .filter((item) => item && Array.isArray(item.cookies) && item.cookies.length > 0)
          .map((item) => ({
            label: String(item.label || item.account_id || '').trim(),
            email: String(item.email || '').trim(),
            tier: item.tier === 'free' ? 'free' : tierInput,
            cookies: item.cookies,
          }));
      } else if (Array.isArray(parsed.cookies) && parsed.cookies.length > 0) {
        accounts = [
          {
            label: String(parsed.label || parsed.account_id || labelInput || '').trim(),
            email: String(parsed.email || emailInput || '').trim(),
            tier: parsed.tier === 'free' ? 'free' : tierInput,
            cookies: parsed.cookies,
          },
        ];
      }
    }

    if (accounts.length === 0) {
      throw new Error('No valid cookie arrays found in JSON.');
    }

    const AUTH_COOKIES = new Set([
      '__Secure-1PSID',
      '__Secure-3PSID',
      'SAPISID',
      '__Secure-1PAPISID',
      '__Secure-3PAPISID',
      'SSID',
      'SID',
    ]);
    for (const acc of accounts) {
      const hasAuth = acc.cookies.some((c) => AUTH_COOKIES.has(String(c?.name || '')));
      if (!hasAuth) {
        throw new Error(
          `Account "${acc.label || acc.email || 'Cookie Account'}" is missing Google auth cookies (__Secure-1PSID / SAPISID / SSID).`
        );
      }
    }

    return accounts;
  };

  const handleCookieImportSubmit = async () => {
    if (cookieBusy) return;
    setCookieBusy(true);
    try {
      const parsedAccounts = parseCookieAccounts(cookieText);
      const now = Date.now();
      const addedEntries = [];
      let totalCookiesSet = 0;

      for (let i = 0; i < parsedAccounts.length; i++) {
        const acc = parsedAccounts[i];
        const sessionId = `web_${now}_${i}`;
        const emailVal = acc.email || '';
        const labelVal =
          acc.label ||
          (emailVal
            ? emailVal.split('@')[0]
            : `Google Cookie #${geminiKeys.length + i + 1}`);

        let setCount = acc.cookies.length;
        if (window.studioAPI?.importCookieSession) {
          const shouldOpen = cookieOpenWindow && (parsedAccounts.length === 1 || i === 0);
          const res = await window.studioAPI.importCookieSession({
            sessionId,
            label: labelVal,
            cookies: acc.cookies,
            openWindow: shouldOpen,
          });
          setCount = res?.setCount ?? setCount;
        }
        totalCookiesSet += setCount;

        addedEntries.push({
          id: `gcookie_${now}_${i}`,
          sessionId,
          type: 'WEB',
          authMethod: 'cookie',
          cookieCount: setCount,
          label: labelVal,
          email: emailVal,
          tier: acc.tier || tierInput,
          key: '',
          enabled: true,
          status: hasSharedPoolKey ? 'active' : 'untested',
          requests: 0,
          lastError: hasSharedPoolKey
            ? `Cookie Session (${setCount} cookies) • Shared Pool Active`
            : `Cookie Session (${setCount} cookies) — click Web to copy API key`,
        });
      }

      savePool([...addedEntries, ...geminiKeys]);
      setCookieText('');
      setLabelInput('');
      setEmailInput('');
      setShowCookieImport(false);
      setNotice(
        `Logged in ${addedEntries.length} Google account(s) via Cookie (${totalCookiesSet} cookies injected)${
          cookieOpenWindow ? ' — AI Studio window opened!' : '.'
        }`
      );
      onAddLog?.(
        `Quota Pool: imported ${addedEntries.length} Google Cookie session(s) (${totalCookiesSet} cookies)`
      );
    } catch (err) {
      setNotice(`Cookie login error: ${err?.message || String(err)}`);
    } finally {
      setCookieBusy(false);
    }
  };

  const handleOpenExistingWebSession = async (entry) => {
    const sid = entry.sessionId || `web_${entry.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    if (!entry.sessionId) {
      savePool(geminiKeys.map((k) => (k.id === entry.id ? { ...k, sessionId: sid } : k)));
    }
    try {
      await window.studioAPI?.openWebSession?.({ sessionId: sid, label: entry.label || entry.email || sid });
    } catch (err) {
      setNotice(`Could not open Web Session window: ${err.message}`);
    }
  };

  const handleAttachKeyToAccount = async (entry) => {
    const cleanedKey = attachKeyVal.trim();
    if (!cleanedKey) return;
    if (geminiKeys.some((k) => k.id !== entry.id && (k.key || '').trim() === cleanedKey)) {
      setNotice('This API key is already attached to another account in your pool.');
      return;
    }

    setTestingKeyId(entry.id);
    let status = 'untested';
    let lastError = '';
    try {
      if (window.studioAPI?.runEngine) {
        const res = await window.studioAPI.runEngine('test_gemini_key', { apiKey: cleanedKey });
        status = res?.status || (res?.ok ? 'active' : 'invalid');
        lastError = res?.ok ? `${res.latencyMs || 0}ms OK` : res?.message || 'Verification failed';
      }
      savePool(
        geminiKeys.map((k) =>
          k.id === entry.id
            ? { ...k, key: cleanedKey, type: k.sessionId ? 'WEB+API' : 'API', status, lastError }
            : k
        )
      );
      setAttachKeyForId('');
      setAttachKeyVal('');
      setNotice(`Attached & verified API key for "${entry.label}" (${status})!`);
    } catch (err) {
      setNotice(`Verification failed: ${err.message}`);
    } finally {
      setTestingKeyId('');
    }
  };

  const handleAddAccountKey = async (verifyLive = true) => {
    const cleanedKey = keyInput.trim();
    if (!cleanedKey) return;
    if (geminiKeys.some((k) => (k.key || '').trim() === cleanedKey)) {
      setNotice('This API key is already in your Quota Pool.');
      setKeyInput('');
      return;
    }

    const emailVal = emailInput.trim() || (user?.email || '');
    const labelVal =
      labelInput.trim() ||
      (emailVal ? emailVal.split('@')[0] : `${tierInput === 'pro' ? 'Gemini Pro' : 'Gemini Free'} #${geminiKeys.length + 1}`);

    let status = 'untested';
    let lastError = '';

    if (verifyLive && window.studioAPI?.runEngine) {
      setVerifyingNew(true);
      setNotice('Verifying key live with Google AI Studio...');
      try {
        const res = await window.studioAPI.runEngine('test_gemini_key', { apiKey: cleanedKey });
        status = res?.status || (res?.ok ? 'active' : 'invalid');
        lastError = res?.ok ? `${res.latencyMs || 0}ms OK` : res?.message || 'Verification failed';
      } catch (err) {
        status = 'invalid';
        lastError = err.message || 'Verification failed';
      } finally {
        setVerifyingNew(false);
      }
    }

    const entry = {
      id: `gkey_${Date.now()}`,
      label: labelVal,
      email: emailVal,
      tier: tierInput,
      key: cleanedKey,
      enabled: true,
      status,
      requests: 0,
      lastError,
    };

    savePool([...geminiKeys, entry]);
    setLabelInput('');
    setEmailInput('');
    setKeyInput('');
    setNotice(
      status === 'active'
        ? `Added & verified "${labelVal}" (${lastError})!`
        : `Added "${labelVal}" (status: ${status}${lastError ? ` — ${lastError}` : ''}).`
    );
    onAddLog?.(`Quota Pool: added "${labelVal}" (${status})`);
  };

  const handleImportPoolFile = async () => {
    if (!window.studioAPI?.openKeyPoolFile) return;
    setNotice('');
    try {
      const file = await window.studioAPI.openKeyPoolFile();
      if (!file?.content) return;
      const existingSet = new Set(geminiKeys.map((k) => (k.key || '').trim()));
      const candidates = [];

      const raw = file.content.trim();
      let parsedJson = null;
      if (raw.startsWith('{') || raw.startsWith('[')) {
        try {
          parsedJson = JSON.parse(raw);
        } catch {}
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
            if (k) candidates.push({ key: k, label: '', email: '', tier: 'pro' });
          } else if (item && typeof item === 'object') {
            const k = String(item.apiKey || item.key || '').trim();
            if (k) {
              candidates.push({
                key: k,
                label: String(item.label || item.name || item.email || '').trim(),
                email: String(item.email || '').trim(),
                tier: item.tier === 'free' ? 'free' : 'pro',
                enabled: item.enabled !== false,
              });
            }
          }
        }
      } else {
        for (const line of raw.split(/\r?\n/)) {
          const k = line.trim();
          if (k && (k.startsWith('AIza') || k.startsWith('AQ.'))) {
            candidates.push({ key: k, label: '', email: '', tier: 'pro', enabled: true });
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
          label: c.label || `Pool Key #${geminiKeys.length + added.length + 1}`,
          email: c.email || '',
          tier: c.tier || 'pro',
          key: c.key,
          enabled: c.enabled !== false,
          status: 'untested',
          requests: 0,
          lastError: '',
        });
      }

      if (added.length > 0) {
        savePool([...geminiKeys, ...added]);
        setNotice(`Imported ${added.length} new API key(s)${skippedDup ? ` (${skippedDup} duplicates skipped)` : ''}! Click "Test All" to verify live.`);
        onAddLog?.(`Quota Pool: imported ${added.length} key(s) from ${file.path}`);
      } else if (skippedDup > 0) {
        setNotice(`All ${skippedDup} API key(s) in this file are already in your pool.`);
      } else {
        setNotice('No official Gemini API keys (apiKey / AIza... / AQ....) found in this file.');
      }
    } catch (err) {
      setNotice(`Import failed: ${err.message}`);
    }
  };

  const handleBulkPasteSubmit = () => {
    const existingSet = new Set(geminiKeys.map((k) => (k.key || '').trim()));
    const lines = bulkText.split(/\r?\n/);
    const added = [];
    let skipped = 0;
    const now = Date.now();

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      // Support "label,AIza..." or "email | AQ...." or plain "AIza..." / "AQ...."
      const parts = line.split(/[,\t|]+/).map((s) => s.trim()).filter(Boolean);
      const keyPart = parts.find((p) => p.startsWith('AIza') || p.startsWith('AQ.')) || parts[parts.length - 1];
      if (!keyPart || keyPart.length < 20) continue;
      if (existingSet.has(keyPart)) {
        skipped++;
        continue;
      }
      existingSet.add(keyPart);
      const metaPart = parts.length > 1 ? parts.find((p) => p !== keyPart) || '' : '';
      added.push({
        id: `gkey_bulk_${now}_${added.length}`,
        label: metaPart || `Bulk Key #${geminiKeys.length + added.length + 1}`,
        email: metaPart.includes('@') ? metaPart : '',
        tier: 'pro',
        key: keyPart,
        enabled: true,
        status: 'untested',
        requests: 0,
        lastError: '',
      });
    }

    if (added.length > 0) {
      savePool([...geminiKeys, ...added]);
      setNotice(`Added ${added.length} key(s) via bulk paste${skipped ? ` (${skipped} duplicates skipped)` : ''}.`);
      setBulkText('');
      setShowBulkPaste(false);
    } else {
      setNotice(skipped ? `All ${skipped} pasted key(s) are already in your pool.` : 'No valid Gemini API keys found.');
    }
  };

  const executeLiveGeminiPing = async (entry) => {
    const apiKey = (entry.key || '').trim();
    const t0 = performance.now();
    const seq = ++testSeqRef.current;
    const nodeName = entry.label || entry.email || maskKey(apiKey);

    setNodeInFlight(entry.id, 1);
    setStreamLog({
      state: 'streaming',
      seq,
      text: `Routing to ${nodeName} via gemini-2.5-flash...`,
    });

    try {
      // If entry has a direct AIza... Gemini API key, call official Google Gemini REST endpoint directly
      if (apiKey && apiKey.startsWith('AIza')) {
        const modelsToTry = ['gemini-2.5-flash', 'gemini-2.0-flash'];
        let lastStatus = 0;
        let lastErrText = '';

        for (const model of modelsToTry) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: 'Reply with only: OK' }] }],
              generationConfig: { maxOutputTokens: 8, temperature: 0 },
            }),
          });
          lastStatus = resp.status;
          const elapsed = ((performance.now() - t0) / 1000).toFixed(1);

          if (resp.ok) {
            const data = await resp.json();
            const replyText = (
              data?.candidates?.[0]?.content?.parts?.[0]?.text || 'OK'
            )
              .trim()
              .replace(/\s+/g, ' ')
              .slice(0, 24);

            const nextList = geminiKeysRef.current.map((k) =>
              k.id === entry.id
                ? {
                    ...k,
                    status: 'active',
                    requests: Number(k.requests || 0) + 1,
                    lastError: `${elapsed}s OK`,
                  }
                : k
            );
            savePool(nextList);
            setSessionStats((s) => ({ ...s, served: s.served + 1 }));
            setStreamLog({
              state: 'ok',
              seq,
              text: `${model} answered in ${elapsed}s ("${replyText}")`,
            });
            onAddLog?.(`[Pool Router] ${nodeName} (${model}) answered in ${elapsed}s ("${replyText}")`);
            return { ok: true, status: 'active' };
          }

          if (resp.status === 404 && model !== modelsToTry[modelsToTry.length - 1]) {
            continue;
          }

          let errMsg = `HTTP ${resp.status}`;
          try {
            const errJson = await resp.json();
            if (errJson?.error?.message) errMsg = errJson.error.message;
          } catch {}
          lastErrText = `[${resp.status}]: ${errMsg}`;
          break;
        }

        const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
        const mappedStatus = lastStatus === 429 ? 'cooldown' : 'invalid';
        const nextList = geminiKeysRef.current.map((k) =>
          k.id === entry.id
            ? {
                ...k,
                status: mappedStatus,
                lastError: lastErrText || `[${lastStatus}]: HTTP ${lastStatus}`,
              }
            : k
        );
        savePool(nextList);
        setSessionStats((s) => ({ ...s, failed: s.failed + 1 }));
        setStreamLog({
          state: 'error',
          seq,
          text: `${nodeName} failed in ${elapsed}s — ${lastErrText || `HTTP ${lastStatus}`}`,
        });
        return { ok: false, status: mappedStatus };
      }

      // Fallback for AQ. keys or Shared Pool via Electron Engine
      if (window.studioAPI?.runEngine) {
        const res = await window.studioAPI.runEngine('test_gemini_key', {
          apiKey,
          geminiApiKeys: geminiKeysRef.current,
        });
        const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
        const ok = !!res?.ok;
        const status = res?.status || (ok ? 'active' : 'invalid');
        const nextList = geminiKeysRef.current.map((k) =>
          k.id === entry.id
            ? {
                ...k,
                status,
                requests: ok ? Number(k.requests || 0) + 1 : Number(k.requests || 0),
                lastError: ok
                  ? res.viaSharedPool
                    ? `Shared Pool ${elapsed}s OK`
                    : `${elapsed}s OK`
                  : res?.message || 'Verification failed',
              }
            : k
        );
        savePool(nextList);
        setSessionStats((s) => ({
          served: s.served + (ok ? 1 : 0),
          failed: s.failed + (ok ? 0 : 1),
        }));
        setStreamLog({
          state: ok ? 'ok' : 'error',
          seq,
          text: ok
            ? `gemini-2.5-flash answered in ${elapsed}s ("OK") via ${nodeName}`
            : `${nodeName} failed in ${elapsed}s — ${res?.message || 'Verification failed'}`,
        });
        return { ok, status };
      }

      setStreamLog({
        state: 'error',
        seq,
        text: `${nodeName} has no API key attached yet.`,
      });
      return { ok: false, status: 'untested' };
    } catch (err) {
      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
      setSessionStats((s) => ({ ...s, failed: s.failed + 1 }));
      setStreamLog({
        state: 'error',
        seq,
        text: `${nodeName} network error in ${elapsed}s (${err.message})`,
      });
      return { ok: false, status: 'invalid' };
    } finally {
      setNodeInFlight(entry.id, -1);
    }
  };

  const handleSendTest = async () => {
    const current = geminiKeysRef.current;
    const enabledKeys = current.filter((k) => k.enabled && ((k.key || '').trim() || hasSharedPoolKey));
    if (!enabledKeys.length) {
      setNotice('Add and enable at least one Gemini API key before sending a live test.');
      handleFocusAddKey();
      return;
    }

    // Prefer healthy keys (not invalid/cooldown), fallback to any enabled key
    const healthy = enabledKeys.filter((k) => k.status !== 'invalid' && k.status !== 'cooldown');
    const candidates = healthy.length > 0 ? healthy : enabledKeys;

    let chosen = candidates[0];
    if (routingStrategy === 'least_used') {
      chosen = [...candidates].sort((a, b) => Number(a.requests || 0) - Number(b.requests || 0))[0];
    } else if (routingStrategy === 'random') {
      chosen = candidates[Math.floor(Math.random() * candidates.length)];
    } else {
      const idx = rrCursorRef.current % candidates.length;
      rrCursorRef.current += 1;
      chosen = candidates[idx];
    }

    await executeLiveGeminiPing(chosen);
  };

  const handleTestOne = async (entry) => {
    setTestingKeyId(entry.id);
    try {
      await executeLiveGeminiPing(entry);
    } finally {
      setTestingKeyId('');
    }
  };

  const handleTestAll = async () => {
    if (testingAll) return;
    const targets = geminiKeys.filter((k) => k.enabled && ((k.key || '').trim() || hasSharedPoolKey));
    if (!targets.length) return;

    setTestingAll(true);
    setTestProgress({ done: 0, total: targets.length });
    setNotice(`Testing ${targets.length} enabled account(s) in batches of 5...`);

    const BATCH = 5;
    let done = 0;
    let ok = 0, cd = 0, bad = 0;

    try {
      for (let i = 0; i < targets.length; i += BATCH) {
        const chunk = targets.slice(i, i + BATCH);
        await Promise.all(
          chunk.map(async (entry) => {
            try {
              const r = await executeLiveGeminiPing(entry);
              if (r.status === 'active') ok++;
              else if (r.status === 'cooldown') cd++;
              else bad++;
            } finally {
              done++;
              setTestProgress({ done, total: targets.length });
            }
          })
        );
      }
      setNotice(`Live verification complete: ${ok} Active, ${cd} Cooldown (429), ${bad} Invalid.`);
    } finally {
      setTestingAll(false);
    }
  };

  const handleResetAll = () => {
    savePool(
      geminiKeys.map((k) => ({
        ...k,
        requests: 0,
        status: k.status === 'cooldown' ? 'active' : k.status,
        lastError: k.status === 'cooldown' ? '' : k.lastError,
      }))
    );
    setNotice('Reset all request counters and temporary cooldowns.');
  };

  const handleToggle = (id) => {
    savePool(geminiKeys.map((k) => (k.id === id ? { ...k, enabled: !k.enabled } : k)));
  };

  const handleRemove = (id) => {
    savePool(geminiKeys.filter((k) => k.id !== id));
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-5 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-zinc-100 tracking-tight flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-400" /> Gemini Quota Pool &amp; Google Accounts
            </h1>
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="w-3 h-3" /> Auto-Failover &amp; Parallel Load Balance
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Connect multiple Google AI Studio accounts &amp; API keys for unlimited high-speed batch drama translation
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleImportPoolFile}
            className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/35 text-xs font-medium text-indigo-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Import Pool JSON
          </button>
          <button
            onClick={() => setShowBulkPaste((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-violet-400" /> Bulk Paste
          </button>
          <button
            onClick={handleTestAll}
            disabled={testingAll || stats.enabled === 0}
            className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 disabled:opacity-40 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testingAll ? 'animate-spin' : ''}`} />
            {testingAll ? `Testing ${testProgress.done}/${testProgress.total}...` : `Test All (${stats.enabled})`}
          </button>
          <button
            onClick={handleResetAll}
            disabled={stats.total === 0}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs text-zinc-300 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Gemini Pool PRO — Real Live Orbital Core Router Visualizer */}
      <OrbitalPoolVisualizer
        geminiKeys={geminiKeys}
        routingStrategy={routingStrategy}
        onChangeStrategy={handleChangeStrategy}
        inFlightMap={inFlightMap}
        onSendTest={handleSendTest}
        onVerifyAll={handleTestAll}
        onTestNode={handleTestOne}
        onFocusAddKey={handleFocusAddKey}
        testingAll={testingAll}
        testProgress={testProgress}
        streamLog={streamLog}
        sessionStats={sessionStats}
        hasSharedPoolKey={hasSharedPoolKey}
      />

      {/* Live Pool Telemetry Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 shrink-0">
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Total Pool Keys</div>
          <div className="text-xl font-bold text-zinc-100 mt-0.5">{stats.total}</div>
          <div className="text-[10px] text-zinc-400">{stats.enabled} enabled</div>
        </div>
        <div className="bg-emerald-500/5 border border-emerald-500/25 rounded-xl p-3">
          <div className="text-[10px] uppercase tracking-wider text-emerald-400/80">Active Ready</div>
          <div className="text-xl font-bold text-emerald-300 mt-0.5">{stats.active}</div>
          <div className="text-[10px] text-emerald-400/70">Live verified</div>
        </div>
        <div className="bg-amber-500/5 border border-amber-500/25 rounded-xl p-3">
          <div className="text-[10px] uppercase tracking-wider text-amber-400/80">Cooldown (429)</div>
          <div className="text-xl font-bold text-amber-300 mt-0.5">{stats.cooldown}</div>
          <div className="text-[10px] text-amber-400/70">Auto-recover 60s</div>
        </div>
        <div className="bg-rose-500/5 border border-rose-500/25 rounded-xl p-3">
          <div className="text-[10px] uppercase tracking-wider text-rose-400/80">Invalid / Error</div>
          <div className="text-xl font-bold text-rose-300 mt-0.5">{stats.invalid}</div>
          <div className="text-[10px] text-rose-400/70">Auto-skipped</div>
        </div>
        <div className="bg-violet-500/5 border border-violet-500/25 rounded-xl p-3">
          <div className="text-[10px] uppercase tracking-wider text-violet-300/80">Requests Served</div>
          <div className="text-xl font-bold text-violet-200 mt-0.5">{stats.totalReqs}</div>
          <div className="text-[10px] text-violet-300/70">Round-robin active</div>
        </div>
      </div>

      {/* Connect Google Account + Attach Official AI Studio Key */}
      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            {user?.user_metadata?.avatar_url ? (
              <img
                src={user.user_metadata.avatar_url}
                alt="Google Account"
                className="w-8 h-8 rounded-full border border-emerald-500/40 object-cover"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-violet-500/15 border border-violet-500/30 flex items-center justify-center">
                <KeyRound className="w-4 h-4 text-violet-400" />
              </div>
            )}
            <div>
              <div className="text-xs font-semibold text-zinc-100 flex items-center gap-2">
                Add Google Account to Gemini Quota Pool
                {user?.email && (
                  <span className="text-[10px] font-normal px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                    Signed in: {user.email}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5">
                <Info className="w-3 h-3 text-sky-400 shrink-0" />
                Step 1: Open Google AI Studio with your Gmail → Step 2: Click &ldquo;Create API Key&rdquo; → Step 3: Paste &amp; Verify below.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleGoogleChromeOAuthAdd}
              disabled={oauthBusy}
              title="Sign in with any Google Gmail in Chrome — auto-adds to Quota Pool & routes via Shared Pool!"
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm shadow-emerald-500/20 cursor-pointer"
            >
              <Chrome className={`w-3.5 h-3.5 ${oauthBusy ? 'animate-spin' : ''}`} />
              {oauthBusy ? 'Waiting for Chrome...' : 'Login Google Account (Chrome)'}
            </button>
            <button
              onClick={handleAddWebSessionAccount}
              title="Open an isolated persistent Google AI Studio Web Session window"
              className="px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-xs font-medium text-sky-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-sky-400" /> AI Studio Window
            </button>
            <button
              onClick={() => setShowCookieImport((v) => !v)}
              title="Login 1 or multiple Google accounts using exported browser Cookie JSON"
              className="px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-xs font-medium text-amber-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Cookie className="w-3.5 h-3.5 text-amber-400" /> Login with Cookie
            </button>
            <button
              onClick={() => window.studioAPI?.openExternal('https://aistudio.google.com/apikey')}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-violet-400" /> Get API Key
            </button>
          </div>
        </div>

        {/* Add single Google Account + Key row */}
        <div className="grid grid-cols-12 gap-2">
          <input
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="Gmail (optional, e.g. mymail@gmail.com)"
            className="col-span-3 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
          />
          <input
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            placeholder="Account Label"
            className="col-span-2 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
          />
          <select
            value={tierInput}
            onChange={(e) => setTierInput(e.target.value)}
            className="col-span-2 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-violet-500"
          >
            <option value="pro">Pro / Paid</option>
            <option value="free">Free Tier</option>
          </select>
          <input
            ref={addKeyInputRef}
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAddAccountKey(true)}
            placeholder="Paste Google AI Studio key (AIzaSy... or AQ.Ab...)"
            className="col-span-3 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
          />
          <button
            onClick={() => handleAddAccountKey(true)}
            disabled={!keyInput.trim() || verifyingNew}
            className="col-span-2 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-1 cursor-pointer"
          >
            {verifyingNew ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            {verifyingNew ? 'Verifying...' : 'Add & Verify'}
          </button>
        </div>

        {/* Optional Cookie Login Drawer */}
        {showCookieImport && (
          <div className="bg-zinc-950 border border-amber-500/30 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-amber-200 font-medium">
              <span className="flex items-center gap-1.5">
                <Cookie className="w-3.5 h-3.5 text-amber-400" />
                Login Google Account(s) with Cookie JSON (supports single cookie array [...] or multi-account array)
              </span>
              <button onClick={() => setShowCookieImport(false)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              rows={5}
              value={cookieText}
              onChange={(e) => setCookieText(e.target.value)}
              placeholder={'Paste exported Google Cookie JSON here:\n[\n  { "domain": ".google.com", "name": "SAPISID", "value": "..." },\n  { "domain": ".google.com", "name": "__Secure-1PSID", "value": "..." }\n]\n\nOr multiple accounts:\n[{ "label": "Acc 1", "email": "a@gmail.com", "cookies": [...] }, ...]'}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cookieOpenWindow}
                  onChange={(e) => setCookieOpenWindow(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-0"
                />
                Open AI Studio window after injecting cookies
              </label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowCookieImport(false)}
                  className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCookieImportSubmit}
                  disabled={!cookieText.trim() || cookieBusy}
                  className="px-3.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {cookieBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
                  {cookieBusy ? 'Injecting Cookies...' : 'Login & Save Session'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Optional Bulk Paste Drawer */}
        {showBulkPaste && (
          <div className="bg-zinc-950 border border-violet-500/30 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-violet-200 font-medium">
              <span>Bulk Paste Multiple API Keys (1 per line — supports &ldquo;email,AIza...&rdquo; or plain keys)</span>
              <button onClick={() => setShowBulkPaste(false)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"account1@gmail.com,AQ.Ab...\naccount2@gmail.com,AIzaSy...\nAQ.Ab..."}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowBulkPaste(false)}
                className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleBulkPasteSubmit}
                disabled={!bulkText.trim()}
                className="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
              >
                Add All Keys
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div className="text-[11px] px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-indigo-200 flex items-center justify-between">
            <span>{notice}</span>
            <button onClick={() => setNotice('')} className="hover:text-white cursor-pointer ml-2">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Accounts / Keys Table */}
      <div className="flex-1 min-h-0 rounded-xl border border-zinc-800/80 bg-zinc-900/30 flex flex-col overflow-hidden">
        <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/70 flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px]">
            {[
              { id: 'all', label: `All (${stats.total})` },
              { id: 'active', label: `Active (${stats.active})` },
              { id: 'web_session', label: `WEB Accounts (${stats.webAccounts})` },
              { id: 'cooldown', label: `Cooldown (${stats.cooldown})` },
              { id: 'invalid', label: `Invalid (${stats.invalid})` },
              { id: 'disabled', label: `Disabled (${stats.disabled})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilterStatus(tab.id)}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  filterStatus === tab.id
                    ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                    : 'text-zinc-400 hover:bg-zinc-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search accounts..."
              className="bg-zinc-950 border border-zinc-800 rounded-md pl-7 pr-2.5 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 w-48"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {filtered.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 p-8">
              <KeyRound className="w-8 h-8 text-zinc-700 mb-2" />
              <div className="text-xs font-medium text-zinc-400">
                {geminiKeys.length === 0 ? 'No accounts in Quota Pool yet' : 'No accounts match this filter'}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Click <strong className="text-zinc-300">Open Google AI Studio</strong> or <strong className="text-zinc-300">Import Pool JSON</strong> above.
              </div>
            </div>
          ) : (
            filtered.map((k, idx) => {
              const hasApiKey = !!(k.key || '').trim();
              const sharedReady = !hasApiKey && hasSharedPoolKey;
              const effectiveStatus = !hasApiKey ? (sharedReady ? 'active' : 'untested') : (k.status || 'untested');
              const badgeClass =
                !k.enabled
                  ? 'bg-zinc-800 text-zinc-500 border-zinc-700'
                  : effectiveStatus === 'active'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : effectiveStatus === 'cooldown'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : effectiveStatus === 'invalid'
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-zinc-800 text-zinc-400 border-zinc-700';

              return (
                <div
                  key={k.id}
                  className={`px-3.5 py-2.5 rounded-xl border transition-colors space-y-2 ${
                    k.enabled ? 'bg-zinc-900/70 border-zinc-800/80' : 'bg-zinc-950/40 border-zinc-900 opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={!!k.enabled}
                        onChange={() => handleToggle(k.id)}
                        className="accent-violet-500 cursor-pointer shrink-0"
                      />
                      <span className="font-mono text-[10px] text-zinc-500 w-6 shrink-0">#{idx + 1}</span>
                      {k.picture && (
                        <img
                          src={k.picture}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full border border-emerald-500/40 object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-zinc-100 truncate">{k.label}</span>
                          {k.email && (
                            <span className="text-[10px] text-zinc-400 truncate max-w-44">{k.email}</span>
                          )}
                          {(!hasApiKey || k.type === 'WEB' || k.type === 'WEB+API' || k.sessionId) && (
                            <span className="text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded border bg-sky-500/15 text-sky-300 border-sky-500/30">
                              {hasApiKey ? 'WEB+API' : 'WEB · SHARED POOL'}
                            </span>
                          )}
                          <span
                            className={`text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded border ${
                              k.tier === 'pro'
                                ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                                : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            }`}
                          >
                            {k.tier || 'free'}
                          </span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border capitalize inline-flex items-center gap-1 ${badgeClass}`}>
                            {effectiveStatus === 'active' && k.enabled && <CheckCircle2 className="w-2.5 h-2.5" />}
                            {effectiveStatus === 'cooldown' && k.enabled && <Clock className="w-2.5 h-2.5" />}
                            {effectiveStatus === 'invalid' && k.enabled && <XCircle className="w-2.5 h-2.5" />}
                            {!k.enabled ? 'disabled' : sharedReady ? 'ready (shared pool)' : effectiveStatus}
                          </span>
                          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                            <Activity className="w-3 h-3 text-indigo-400" /> {k.requests || 0} reqs
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono truncate mt-0.5">
                          {hasApiKey ? maskKey(k.key) : 'Using Active Shared Pool Key'} {k.lastError ? `• ${k.lastError}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleOpenExistingWebSession(k)}
                        title="Open this account's isolated Google AI Studio Web Session window"
                        className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-[11px] text-sky-200 flex items-center gap-1 cursor-pointer"
                      >
                        <Globe className="w-3 h-3" /> Web
                      </button>
                      {!hasApiKey && (
                        <button
                          onClick={() => {
                            setAttachKeyForId(attachKeyForId === k.id ? '' : k.id);
                            setAttachKeyVal('');
                          }}
                          title="Optional: attach a dedicated API key for this Gmail"
                          className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 cursor-pointer"
                        >
                          + Key
                        </button>
                      )}
                      <button
                        onClick={() => handleTestOne(k)}
                        disabled={testingKeyId === k.id || testingAll}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] text-zinc-200 cursor-pointer"
                      >
                        {testingKeyId === k.id ? 'Testing...' : 'Verify'}
                      </button>
                      <button
                        onClick={() => handleRemove(k.id)}
                        title="Remove account from pool"
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {attachKeyForId === k.id && (
                    <div className="flex items-center gap-2 pt-1.5 border-t border-zinc-800/70">
                      <input
                        type="password"
                        value={attachKeyVal}
                        onChange={(e) => setAttachKeyVal(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAttachKeyToAccount(k)}
                        placeholder="Paste official Google AI Studio key (AIzaSy... or AQ.Ab...) from the Web Session window..."
                        className="flex-1 bg-zinc-950 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-400"
                      />
                      <button
                        onClick={() => handleAttachKeyToAccount(k)}
                        disabled={!attachKeyVal.trim() || testingKeyId === k.id}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                      >
                        {testingKeyId === k.id ? 'Verifying...' : 'Save & Activate'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
