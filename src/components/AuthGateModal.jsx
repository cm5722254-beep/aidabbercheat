import React, { useState } from 'react';
import { Loader2, Mail, Lock, Chrome, Cloud, AlertCircle, WifiOff } from 'lucide-react';
import { supabase, OAUTH_REDIRECT_URL } from '../lib/supabase';
import appLogo from '../assets/app-logo.png';

export default function AuthGateModal({ onAuthenticated, onContinueOffline }) {
  const [mode, setMode] = useState('google'); // 'google' | 'email'
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
        setError('Google Provider មិនទាន់បើកក្នុង Supabase Dashboard ទេ (Authentication → Providers → Google)។ អ្នកអាចប្រើ Email/Password សិន ឬបើក Google Provider ក្នុង Supabase។');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim() || !password) return;
    setLoading(true);
    try {
      if (isSignUp) {
        const { data, error: signUpErr } = await supabase.auth.signUp({ email: email.trim(), password });
        if (signUpErr) throw signUpErr;
        if (data?.user && data?.session) {
          onAuthenticated(data.user);
        } else {
          setInfo('គណនីបានបង្កើត! សូមពិនិត្យ Gmail ដើម្បី Confirm ឬ Sign In ឥឡូវនេះ។');
          setIsSignUp(false);
        }
      } else {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        onAuthenticated(data.user);
      }
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#09090b] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#101014] p-7 shadow-2xl space-y-6">
        {/* Header Logo */}
        <div className="text-center space-y-2.5">
          <img
            src={appLogo}
            alt="AI Dubber Studio"
            className="w-16 h-16 rounded-2xl mx-auto shadow-lg shadow-indigo-500/20"
          />
          <div>
            <h1 className="text-xl font-bold text-zinc-100 tracking-tight">AI Dubber Studio</h1>
            <p className="text-xs text-zinc-400 mt-1">
              Sign in with Google Gmail to sync your Settings, Favorites &amp; Export History
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/25">
            <Cloud className="w-3 h-3" /> Cloud Account Sync Enabled
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800/80 text-xs">
          <button
            onClick={() => { setMode('google'); setError(''); }}
            className={`py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
              mode === 'google' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Google Gmail (Chrome)
          </button>
          <button
            onClick={() => { setMode('email'); setError(''); }}
            className={`py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
              mode === 'email' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Email &amp; Password
          </button>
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

        {mode === 'google' ? (
          <div className="space-y-3">
            <button
              onClick={handleGoogleChromeLogin}
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-900 text-xs font-semibold flex items-center justify-center gap-2.5 shadow-md cursor-pointer transition-all"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              ) : (
                <Chrome className="w-4 h-4 text-indigo-600" />
              )}
              {loading ? 'Waiting for Chrome Sign-In...' : 'Continue with Google Gmail (Chrome)'}
            </button>
            <p className="text-[11px] text-center text-zinc-500">
              បើក Chrome ដើម្បីចូលគណនី Google Gmail របស់អ្នកដោយសុវត្ថិភាព រួចត្រឡប់ចូលកម្មវិធីវិញស្វ័យប្រវត្តិ។
            </p>
          </div>
        ) : (
          <form onSubmit={handleEmailAuth} className="space-y-3">
            <div className="relative">
              <Mail className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 characters)"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isSignUp ? 'Create Account' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setIsSignUp((v) => !v)}
              className="w-full text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              {isSignUp ? 'Already have an account? Sign In' : "Don't have an account? Create one"}
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-zinc-800/80 text-center">
          <button
            onClick={onContinueOffline}
            className="text-[11px] text-zinc-500 hover:text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <WifiOff className="w-3 h-3" /> Continue Offline (No Cloud Sync)
          </button>
        </div>
      </div>
    </div>
  );
}
