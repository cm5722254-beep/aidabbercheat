import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Users,
  Radio,
  Cpu,
  Lock,
  RefreshCw,
  Send,
  Trash2,
  Ban,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Crown,
} from 'lucide-react';

const EC2_API_BASE = 'https://cheathomehomework8.duckdns.org/aidubber-api';
const TOKEN_STORAGE_KEY = 'aidubber_admin_token_v1';

export default function AdminPanelView({ uiLang = 'km' }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY) || '');
  const [tokenInput, setTokenInput] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [overview, setOverview] = useState(null);

  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastType, setBroadcastType] = useState('info');
  const [voxUrlInput, setVoxUrlInput] = useState('');

  const fetchOverview = async (tok = token) => {
    if (!tok) return;
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(`${EC2_API_BASE}/api/admin/overview`, {
        headers: { 'x-admin-token': tok },
      });
      if (!resp.ok) {
        if (resp.status === 401) {
          setUnlocked(false);
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          throw new Error('លេខសម្ងាត់ Admin មិនត្រឹមត្រូវទេ។');
        }
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = await resp.json();
      setOverview(data);
      setBroadcastText(data.announcement || '');
      setBroadcastType(data.announcementType || 'info');
      setVoxUrlInput(data.voxcpm2Upstream || '');
      setUnlocked(true);
      localStorage.setItem(TOKEN_STORAGE_KEY, tok);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchOverview(token);
  }, []);

  const handleUnlock = (e) => {
    e.preventDefault();
    const clean = tokenInput.trim();
    if (!clean) return;
    setToken(clean);
    fetchOverview(clean);
  };

  const handleSaveBroadcast = async (clear = false) => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const resp = await fetch(`${EC2_API_BASE}/api/admin/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({
          announcement: clear ? '' : broadcastText.trim(),
          announcementType: broadcastType,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      if (clear) setBroadcastText('');
      setNotice(clear ? 'បានលុបសារជូនដំណឹងរួចរាល់!' : 'បានផ្សាយសារជូនដំណឹងទៅគ្រប់ App ទាំងអស់រួចរាល់!');
      await fetchOverview(token);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateVoxUrl = async () => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const resp = await fetch(`${EC2_API_BASE}/api/set_upstream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ voxcpm2Url: voxUrlInput.trim() }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      setNotice('បានអាប់ដេត Link VoxCPM2 GPU លើ AWS EC2 សម្រាប់អ្នកប្រើទាំងអស់រួចរាល់!');
      await fetchOverview(token);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleToggleUser = async (email, patch) => {
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(`${EC2_API_BASE}/api/admin/user_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ email, ...patch }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await fetchOverview(token);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <form onSubmit={handleUnlock} className="w-full max-w-md studio-glass rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center">
              <Lock className="w-5 h-5 text-indigo-400" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                {uiLang === 'km' ? 'ផ្ទាំងគ្រប់គ្រង Admin Control Panel (AWS EC2)' : 'AWS EC2 Admin Control Panel'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {uiLang === 'km' ? 'បញ្ចូល Admin Token ដើម្បីគ្រប់គ្រងអ្នកប្រើ, ផ្សាយដំណឹង និង VoxCPM2 GPU' : 'Enter Admin Token to manage users, live broadcasts & GPU proxy'}
              </p>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Admin Token (ឧ. aidubber-admin-2026)"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl studio-btn-primary text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            បើកផ្ទាំងគ្រប់គ្រង Admin
          </button>
        </form>
      </div>
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const users = overview?.users || [];

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-5 gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Admin Control Panel — AWS EC2 Live
          </h2>
          <p className="text-xs text-zinc-400">គ្រប់គ្រងអ្នកប្រើ Online, VIP/Block, ផ្សាយសារជូនដំណឹង និង VoxCPM2 GPU Proxy ពីចម្ងាយ</p>
        </div>
        <button
          onClick={() => fetchOverview(token)}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Stats Cards */}
      <div className="grid grid-cols-4 gap-3">
        <div className="studio-glass rounded-xl p-3.5">
          <div className="text-[11px] text-zinc-400">កំពុង Online (3 នាទីចុងក្រោយ)</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">{overview?.onlineCount ?? 0}</div>
        </div>
        <div className="studio-glass rounded-xl p-3.5">
          <div className="text-[11px] text-zinc-400">អ្នកប្រើប្រាស់សរុប</div>
          <div className="text-2xl font-bold text-indigo-400 mt-1">{overview?.totalUsers ?? 0}</div>
        </div>
        <div className="studio-glass rounded-xl p-3.5">
          <div className="text-[11px] text-zinc-400">EC2 Cloud API Requests</div>
          <div className="text-2xl font-bold text-cyan-400 mt-1">{overview?.requests ?? 0}</div>
        </div>
        <div className="studio-glass rounded-xl p-3.5">
          <div className="text-[11px] text-zinc-400">VoxCPM2 GPU Upstream</div>
          <div className={`text-sm font-bold mt-2 ${overview?.voxcpm2Upstream ? 'text-emerald-400' : 'text-amber-400'}`}>
            {overview?.voxcpm2Upstream ? 'Connected (Active)' : 'Not Linked Yet'}
          </div>
        </div>
      </div>

      {/* Global Broadcast & Remote VoxCPM2 GPU */}
      <div className="grid grid-cols-2 gap-4">
        <div className="studio-glass rounded-2xl p-4 space-y-3">
          <div className="text-xs font-bold text-zinc-100 flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-400" /> ផ្សាយសារជូនដំណឹងចូល App គ្រប់គ្នា (Live Broadcast)
          </div>
          <textarea
            rows={2}
            value={broadcastText}
            onChange={(e) => setBroadcastText(e.target.value)}
            placeholder="ឧ. ស្វាគមន៍មកកាន់ v1.2.6! VoxCPM2 GPU កំពុងបើកដំណើរការលឿន 24/7..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
          />
          <div className="flex items-center justify-between gap-2">
            <select
              value={broadcastType}
              onChange={(e) => setBroadcastType(e.target.value)}
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="info">ពណ៌ខៀវ (Info)</option>
              <option value="success">ពណ៌បៃតង (Success)</option>
              <option value="warning">ពណ៌លឿង (Warning)</option>
            </select>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleSaveBroadcast(true)}
                disabled={loading}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-300 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> លុប
              </button>
              <button
                onClick={() => handleSaveBroadcast(false)}
                disabled={loading}
                className="px-4 py-1.5 rounded-lg studio-btn-primary text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> ផ្សាយដំណឹង
              </button>
            </div>
          </div>
        </div>

        <div className="studio-glass rounded-2xl p-4 space-y-3">
          <div className="text-xs font-bold text-zinc-100 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-400" /> ប្តូរ Link VoxCPM2 GPU (Kaggle / Colab) ពីចម្ងាយ
          </div>
          <input
            type="url"
            value={voxUrlInput}
            onChange={(e) => setVoxUrlInput(e.target.value)}
            placeholder="https://xxxx.trycloudflare.com"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400">ប្តូរតែម្តង → App មិត្តភក្តិទាំងអស់ប្រើ GPU ថ្មីស្វ័យប្រវត្តិ</span>
            <button
              onClick={handleUpdateVoxUrl}
              disabled={loading}
              className="px-4 py-1.5 rounded-lg studio-btn-emerald text-xs font-bold text-white cursor-pointer"
            >
              Update GPU URL
            </button>
          </div>
        </div>
      </div>

      {/* Live Users Table */}
      <div className="studio-glass rounded-2xl p-4 space-y-3">
        <div className="text-xs font-bold text-zinc-100 flex items-center gap-2">
          <Users className="w-4 h-4 text-indigo-400" /> បញ្ជីអ្នកប្រើប្រាស់ ({users.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] text-zinc-400">
                <th className="py-2 px-2">អ្នកប្រើ (Gmail)</th>
                <th className="py-2 px-2">Version</th>
                <th className="py-2 px-2">ស្ថានភាព</th>
                <th className="py-2 px-2">សិទ្ធិ</th>
                <th className="py-2 px-2 text-right">គ្រប់គ្រង</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-zinc-500">
                    មិនទាន់មានអ្នកប្រើ Ping ចូលនៅឡើយទេ — ពេលបើក App វានឹងបង្ហាញនៅទីនេះដោយស្វ័យប្រវត្តិ។
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isOnline = nowSec - Number(u.lastSeen || 0) <= 180;
                  return (
                    <tr key={u.email} className="hover:bg-zinc-900/40">
                      <td className="py-2 px-2">
                        <div className="font-semibold text-zinc-100">{u.name}</div>
                        <div className="text-[10px] text-zinc-400">{u.email}</div>
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-indigo-300">v{u.version}</td>
                      <td className="py-2 px-2">
                        {u.blocked ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-semibold">Blocked</span>
                        ) : isOnline ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">Online</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-zinc-700/40 text-zinc-400 text-[10px]">Offline</span>
                        )}
                      </td>
                      <td className="py-2 px-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-semibold uppercase">
                          <Crown className="w-3 h-3" /> {u.tier || 'vip'}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right space-x-1.5">
                        <button
                          onClick={() => handleToggleUser(u.email, { tier: u.tier === 'vip' ? 'free' : 'vip' })}
                          className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-semibold text-zinc-200 cursor-pointer"
                        >
                          {u.tier === 'vip' ? 'Set Free' : 'Set VIP'}
                        </button>
                        <button
                          onClick={() => handleToggleUser(u.email, { blocked: !u.blocked })}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
                            u.blocked
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-rose-600/80 hover:bg-rose-500 text-white'
                          }`}
                        >
                          <Ban className="w-3 h-3" /> {u.blocked ? 'Unblock' : 'Block'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
