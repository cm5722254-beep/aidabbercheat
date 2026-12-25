import React, { useState } from 'react';
import { Loader2, Cloud, AlertCircle, WifiOff, ShieldCheck } from 'lucide-react';
import { supabase, OAUTH_REDIRECT_URL } from '../lib/supabase';
import appLogo from '../assets/app-logo.png';

export default function AuthGateModal({ onAuthenticated, onContinueOffline }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleGoogleChromeLogin = async () => {
    setError('');
    setInfo('');
    setLoading(true);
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

      if (!window.studioAPI?.googleOAuth) {
        throw new Error('Desktop OAuth bridge is unavailable.');
      }

      setInfo('Chrome browser opened — please choose your Google Gmail account...');
      const callbackRes = await window.studioAPI.googleOAuth(data.url);

      if (callbackRes?.error) {
        throw new Error(callbackRes.error_description || callbackRes.error);
      }

      if (callbackRes?.code) {
        const { data: sessData, error: exErr } = await supabase.auth.exchangeCodeForSession(callbackRes.code);
        if (exErr) throw exErr;
        onAuthenticated(sessData.user);
      } else if (callbackRes?.access_token && callbackRes?.refresh_token) {
        const { data: sessData, error: setErr } = await supabase.auth.setSession({
          access_token: callbackRes.access_token,
          refresh_token: callbackRes.refresh_token,
        });
        if (setErr) throw setErr;
        onAuthenticated(sessData.user);
      } else {
        throw new Error('Did not receive login token from browser.');
      }
    } catch (err) {
      const msg = err?.message || String(err);
      if (msg.toLowerCase().includes('provider is not enabled')) {
        setError('Google Provider មិនទាន់បើកក្នុង Supabase Dashboard ទេ (Authentication → Providers → Google)។');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#09090b] flex items-center justify-center p-6 overflow-hidden">
      {/* Subtle ambient studio glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[320px] rounded-full bg-indigo-600/15 blur-3xl studio-float" />

      <div className="relative w-full max-w-md rounded-3xl border border-zinc-800/90 bg-[#111116]/95 backdrop-blur-xl p-8 shadow-2xl shadow-black/60 space-y-6 studio-modal-panel">
        {/* Header Logo */}
        <div className="text-center space-y-3">
          <div className="relative inline-flex studio-float">
            <div className="absolute -inset-1.5 rounded-2xl bg-gradient-to-tr from-indigo-500/40 via-violet-500/30 to-sky-400/40 blur-md" />
            <img
              src={appLogo}
              alt="AI Dubber Studio"
              className="relative w-18 h-18 rounded-2xl object-cover ring-1 ring-white/15 shadow-xl"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-zinc-100 tracking-tight">AI Dubber Studio</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Sign in with Google Gmail to sync your Settings, Favorites &amp; Export History
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/25">
            <Cloud className="w-3.5 h-3.5" /> Cloud Account Sync Enabled
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-300">
            {info}
          </div>
        )}

        {/* Primary Google Chrome Sign-In Action */}
        <div className="space-y-3.5 pt-1">
          <button
            onClick={handleGoogleChromeLogin}
            disabled={loading}
            className="w-full py-3.5 px-5 rounded-xl bg-white hover:bg-zinc-100 active:scale-[0.99] disabled:opacity-50 text-zinc-900 text-xs font-bold flex items-center justify-center gap-3 shadow-lg shadow-black/30 cursor-pointer transition-all"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
              </svg>
            )}
            <span>{loading ? 'Waiting for Chrome Sign-In...' : 'Continue with Google Gmail (Chrome)'}</span>
          </button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 text-center leading-relaxed px-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>បើក Chrome ដើម្បីចូលគណនី Google Gmail ដោយសុវត្ថិភាព រួចត្រឡប់ចូលកម្មវិធីវិញស្វ័យប្រវត្តិ។</span>
          </div>
        </div>

        <div className="pt-4 border-t border-zinc-800/80 text-center">
          <button
            onClick={onContinueOffline}
            className="text-[11px] text-zinc-500 hover:text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <WifiOff className="w-3 h-3" /> Continue Offline (No Cloud Sync)
          </button>
        </div>
      </div>
    </div>
  );
}
