import React, { useState } from 'react';
import { Send, Copy, Check, X, MessageCircle, ShieldCheck, ExternalLink } from 'lucide-react';
import adminAvatar from '../assets/admin-avatar.jpg';

const TELEGRAM_URL = 'https://t.me/BongCheatz_IT';
const TELEGRAM_HANDLE = '@BongCheatz_IT';

export default function ContactAdminModal({ open, onClose }) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleOpenTelegram = () => {
    if (window.studioAPI?.openExternal) {
      window.studioAPI.openExternal(TELEGRAM_URL);
    } else {
      window.open(TELEGRAM_URL, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(TELEGRAM_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#101014] shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Banner with Admin Photo */}
        <div className="relative h-48 w-full overflow-hidden bg-zinc-950">
          <img
            src={adminAvatar}
            alt="BongCheatz IT Admin"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101014] via-[#101014]/35 to-transparent" />
          <button
            onClick={onClose}
            className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-zinc-200 cursor-pointer transition-colors"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-3 left-5 flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl overflow-hidden border-2 border-indigo-500/70 shadow-lg shrink-0 bg-zinc-900">
              <img src={adminAvatar} alt="Admin" className="w-full h-full object-cover object-top" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-bold text-white tracking-tight">BongCheatz IT</h2>
                <ShieldCheck className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-xs text-sky-300 font-medium">{TELEGRAM_HANDLE}</div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
              <MessageCircle className="w-3.5 h-3.5 text-indigo-400" />
              ទាក់ទង Admin (Contact Support)
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              ត្រូវការជំនួយបច្ចេកទេស រាយការណ៍បញ្ហា ឬស្នើសុំមុខងារថ្មីៗសម្រាប់ <strong className="text-zinc-200">AI Dubber Studio</strong>? អាចទាក់ទងផ្ទាល់តាម Telegram បានគ្រប់ពេល!
            </p>
          </div>

          {/* Telegram Link Box */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800/80">
            <span className="text-xs font-mono text-zinc-300 truncate">{TELEGRAM_URL}</span>
            <button
              onClick={handleCopy}
              className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>

          {/* Primary Action */}
          <button
            onClick={handleOpenTelegram}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-xs font-semibold text-white flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 cursor-pointer transition-all"
          >
            <Send className="w-4 h-4" />
            ឆាតតាម Telegram ({TELEGRAM_HANDLE})
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </button>
        </div>
      </div>
    </div>
  );
}
